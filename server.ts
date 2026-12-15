import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import dotenv from "dotenv";
import express from "express";
import type { Request, Response } from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_ID = "gemini-3.5-flash-lite";
const FALLBACK_MODEL_ID = "gemini-3.1-flash-lite";

function getRequestApiKey(req?: Request): string {
  const headerKey = req?.header("x-gemini-api-key")?.trim();
  return headerKey || process.env.GEMINI_API_KEY || "";
}

function getRequestGeminiModel(req?: Request): string {
  const headerModel = req?.header("x-gemini-model")?.trim();
  return headerModel || MODEL_ID;
}

interface ExternalAiConfig {
  provider: "openai_compatible" | "anthropic";
  baseUrl: string;
  model: string;
  apiKey: string;
  safetyIdentifier?: string;
}

function getExternalAiConfig(req?: Request): ExternalAiConfig | null {
  const provider = req?.header("x-ai-provider")?.trim();
  const apiKey = req?.header("x-ai-api-key")?.trim();
  const baseUrl = req?.header("x-ai-base-url")?.trim().replace(/\/+$/, "");
  const model = req?.header("x-ai-model")?.trim();
  const safetyIdentifier = req?.header("x-ai-safety-id")?.trim().slice(0, 128) || "";
  if (
    (provider === "openai_compatible" || provider === "anthropic") &&
    apiKey &&
    baseUrl &&
    model
  ) {
    return { provider, baseUrl, model, apiKey, safetyIdentifier };
  }
  return null;
}

type AiPartInput =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

async function callExternalAiForJson<T>(
  ext: ExternalAiConfig,
  opts: {
    systemInstruction: string;
    parts: AiPartInput[];
    schemaExample: string;
  }
): Promise<T> {
  const jsonRules = `${opts.systemInstruction}\n你必须仅返回纯 JSON 对象（不要 markdown 代码块、不要多余说明），严格包含以下字段结构：\n${opts.schemaExample}`;

  if (ext.provider === "openai_compatible") {
    const contentBlocks: Array<
      | { type: "text"; text: string }
      | { type: "image_url"; image_url: { url: string } }
    > = opts.parts.map((p) => {
      if ("text" in p) {
        return { type: "text", text: p.text };
      }
      return {
        type: "image_url",
        image_url: {
          url: `data:${p.inlineData.mimeType || "image/jpeg"};base64,${p.inlineData.data}`,
        },
      };
    });

    const endpoint = `${ext.baseUrl.replace(/\/chat\/completions$/i, "")}/chat/completions`;
    const isKadoEndpoint = /kado\.so/i.test(ext.baseUrl);
    const makeRequest = async (useResponseFormat: boolean) => {
      const payload: Record<string, unknown> = {
        model: ext.model,
        messages: [
          { role: "system", content: jsonRules },
          { role: "user", content: contentBlocks },
        ],
        temperature: 0.3,
      };
      if (isKadoEndpoint) {
        payload.safety_identifier = ext.safetyIdentifier || "usr_groovelog_stable_default";
      }
      if (useResponseFormat) {
        payload.response_format = { type: "json_object" };
      }
      return fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ext.apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(45000),
      });
    };

    let res = await makeRequest(true);
    if (res.status === 400) {
      const errTxt = await res.text();
      if (/response_format|json_object|structured_outputs/i.test(errTxt)) {
        res = await makeRequest(false);
      } else {
        throw new Error(`外部接口错误（HTTP ${res.status}）：${errTxt.slice(0, 260)}`);
      }
    }
    if (!res.ok) {
      const errTxt = await res.text();
      throw new Error(`外部接口请求失败（HTTP ${res.status}）：${errTxt.slice(0, 260)}`);
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
    };
    const rawContent = data.choices?.[0]?.message?.content;
    const text =
      typeof rawContent === "string"
        ? rawContent
        : Array.isArray(rawContent)
          ? rawContent.map((c) => c.text || "").join("")
          : "{}";
    return parseModelJson<T>(text);
  }

  // Anthropic Messages API
  const anthropicBlocks: Array<
    | { type: "text"; text: string }
    | {
        type: "image";
        source: { type: "base64"; media_type: string; data: string };
      }
  > = opts.parts.map((p) => {
    if ("text" in p) {
      return { type: "text", text: p.text };
    }
    return {
      type: "image",
      source: {
        type: "base64",
        media_type: p.inlineData.mimeType || "image/jpeg",
        data: p.inlineData.data,
      },
    };
  });

  const endpoint = `${ext.baseUrl.replace(/\/messages$/i, "")}/messages`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": ext.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: ext.model,
      max_tokens: 4096,
      system: jsonRules,
      messages: [{ role: "user", content: anthropicBlocks }],
    }),
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) {
    const errTxt = await res.text();
    throw new Error(`Claude 接口请求失败（HTTP ${res.status}）：${errTxt.slice(0, 260)}`);
  }
  const data = (await res.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const text = (data.content || [])
    .filter((b) => b.type === "text" && b.text)
    .map((b) => b.text)
    .join("");
  return parseModelJson<T>(text);
}

function getGeminiClient(reqOrKey?: Request | string): GoogleGenAI {
  const apiKey =
    typeof reqOrKey === "string"
      ? reqOrKey.trim() || process.env.GEMINI_API_KEY || ""
      : getRequestApiKey(reqOrKey);
  if (!apiKey) {
    throw new Error(
      "未配置 GEMINI_API_KEY：请点击设置页面「API 接口」填入自己的密钥，或切换国内/国外主流 API 接口。"
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function isQuotaOrRateLimitError(msg: string): boolean {
  return msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED");
}

function isTransientNetworkOrLoadError(msg: string): boolean {
  return (
    msg.includes("503") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("high demand") ||
    msg.includes("ECONNRESET") ||
    msg.includes("fetch failed")
  );
}

function isModelUnavailableError(msg: string): boolean {
  return (
    msg.includes("404") ||
    msg.includes("NOT_FOUND") ||
    msg.includes("is not found") ||
    msg.includes("not supported") ||
    msg.includes("INVALID_ARGUMENT")
  );
}

async function generateContentWithRetry(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI["models"]["generateContent"]>[0],
  maxAttempts = 3
) {
  let lastError: unknown;
  const candidateModels = Array.from(new Set([params.model, FALLBACK_MODEL_ID]));
  let modelIdx = 0;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const activeModel = candidateModels[Math.min(modelIdx, candidateModels.length - 1)];
    const isFallbackModel = activeModel === FALLBACK_MODEL_ID;
    const activeParams =
      activeModel !== params.model
        ? {
            ...params,
            model: activeModel,
            config:
              isFallbackModel && params.config
                ? (({ thinkingConfig: _tc, ...rest }) => rest)(params.config)
                : params.config,
          }
        : params;

    try {
      return await ai.models.generateContent(activeParams);
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isQuota = isQuotaOrRateLimitError(msg);
      const isTransient = isTransientNetworkOrLoadError(msg);
      const isUnavailable = isModelUnavailableError(msg);

      if ((isQuota || isUnavailable || isTransient) && modelIdx < candidateModels.length - 1) {
        modelIdx++;
        await new Promise((resolve) => setTimeout(resolve, isUnavailable ? 200 : 900));
        continue;
      }

      const retryable = isTransient || isQuota;
      if (!retryable || attempt === maxAttempts) {
        throw err;
      }

      const delayMs = isQuota ? 2000 * attempt : 900 * attempt;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

function stripThinkingBlocks(raw: string): string {
  let text = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  if (/<think>/i.test(text)) {
    const braceIdx = text.indexOf("{");
    if (braceIdx !== -1) {
      text = text.slice(braceIdx);
    } else {
      text = text.replace(/<think>[\s\S]*/gi, "").trim();
    }
  }
  return text;
}

function parseModelJson<T>(rawText: string | undefined): T {
  const withoutThink = stripThinkingBlocks(rawText ?? "{}");
  const cleaned = withoutThink
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as T;
    }
    throw new Error("AI 返回格式解析失败，请点击重试。");
  }
}

function hasCorruptedText(value: unknown): boolean {
  if (typeof value !== "string") return false;
  return /WAIT!|Do NOT include|```/i.test(value);
}

function extractApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("GEMINI_API_KEY")) {
    return { status: 500, message: raw };
  }
  if (raw.includes("403") || raw.includes("PERMISSION_DENIED") || raw.includes("API_KEY_INVALID")) {
    return {
      status: 403,
      message: "API 密钥无效或权限不足，请检查你的 Gemini API Key（可在顶部「API 接口」重新配置）。",
    };
  }
  if (raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message:
        "请求过于频繁或已达当前 API 配额上限（429）。请等待约 30 秒后点击「重试识图」，或在 Settings > Secrets 中使用绑定计费的 API Key 提高配额；也可先手动填写专辑名并点击「匹配官方封面」。",
    };
  }
  if (raw.includes("503") || raw.includes("UNAVAILABLE") || raw.includes("high demand")) {
    return {
      status: 503,
      message: "AI 模型当前处于临时访问高峰（503 服务繁忙），通常几秒后即可恢复，请点击重试。",
    };
  }
  return {
    status: 500,
    message: raw || "AI 服务暂时不可用，请稍后重试。",
  };
}

type DatabaseTier = "top1" | "top2" | "top3";

const DATABASE_TIER_LABELS: Record<DatabaseTier, string> = {
  top1: "Top 1 · Apple Music / iTunes",
  top2: "Top 2 · Deezer 全球专辑库",
  top3: "Top 3 · MusicBrainz 实体档案库",
};

function normalizeDatabaseTier(raw: unknown): DatabaseTier {
  if (raw === "top2" || raw === "top3") return raw;
  return "top1";
}

interface CoverSearchInput {
  title: string;
  artist?: string;
  year?: string;
  isCompilation?: boolean;
  seriesName?: string;
  databaseTier?: DatabaseTier;
  referenceImage?: {
    data: string;
    mimeType: string;
  };
}

interface CoverCandidate {
  previewUrl: string;
  hdUrl: string;
  score: number;
  source: string;
  title: string;
  artist: string;
}

interface OfficialCoverResult {
  coverImage: string;
  coverUrl: string;
  source: string;
  visualVerified: boolean;
  rejectedReason?: string;
  matchedDatabase: DatabaseTier;
  matchedDatabaseLabel: string;
}

function cleanSearchTerm(value: string | undefined): string {
  if (!value) return "";
  return value
    .replace(/\([^)]*[\u4e00-\u9fff]+[^)]*\)/g, " ")
    .replace(/（[^）]*）/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\b(deluxe|remastered|anniversary edition|reissue|lp|vinyl|mono|stereo)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeForMatch(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenizeForMatch(value: string): string[] {
  const norm = normalizeForMatch(value);
  if (!norm) return [];
  return norm.split(" ").filter((t) => t.length > 0);
}

function computeTextOverlapScore(query: string, candidate: string): number {
  const qNorm = normalizeForMatch(query);
  const cNorm = normalizeForMatch(candidate);
  if (!qNorm || !cNorm) return 0;
  if (qNorm === cNorm) return 100;
  if (cNorm.includes(qNorm) || qNorm.includes(cNorm)) return 75;

  const qTokens = tokenizeForMatch(query);
  const cTokens = new Set(tokenizeForMatch(candidate));
  if (qTokens.length === 0 || cTokens.size === 0) return 0;

  let hits = 0;
  for (const token of qTokens) {
    if (cTokens.has(token)) hits++;
  }
  const ratio = hits / qTokens.length;
  return Math.round(ratio * 65);
}

function isVariousArtistsQuery(artist?: string): boolean {
  if (!artist) return false;
  const lower = artist.toLowerCase();
  return (
    lower.includes("various") ||
    lower === "va" ||
    lower === "v.a." ||
    lower.includes("群星") ||
    lower.includes("合辑")
  );
}

function scoreAlbumCandidate(
  query: CoverSearchInput,
  candTitle: string,
  candArtist: string,
  candYear?: string,
  allowCrossArtistForVisualCheck = false
): number {
  const cleanTitle = cleanSearchTerm(query.title) || query.title;
  const cleanArtist = cleanSearchTerm(query.artist);
  const titleScore = computeTextOverlapScore(cleanTitle, candTitle);
  if (titleScore < 30) {
    return 0;
  }

  let total = titleScore * 1.4;

  const compilation = Boolean(query.isCompilation) || isVariousArtistsQuery(cleanArtist);
  if (compilation) {
    if (isVariousArtistsQuery(candArtist)) {
      total += 35;
    } else if (query.seriesName) {
      total += Math.round(computeTextOverlapScore(query.seriesName, candTitle) * 0.4);
    }
  } else if (cleanArtist) {
    const artistScore = computeTextOverlapScore(cleanArtist, candArtist);
    if (artistScore < 25) {
      // Never allow mismatched artist unless visual verification will verify exact artwork
      if (!allowCrossArtistForVisualCheck || titleScore < 85) {
        return 0;
      }
      total -= 40;
    } else {
      total += artistScore;
    }
  }

  const candLower = `${candTitle} ${candArtist}`.toLowerCase();
  const queryLower = `${cleanTitle} ${cleanArtist}`.toLowerCase();
  if (
    (candLower.includes("karaoke") || candLower.includes("tribute to")) &&
    !queryLower.includes("karaoke") &&
    !queryLower.includes("tribute")
  ) {
    total -= 80;
  }

  if (query.year && candYear && candYear.startsWith(query.year.slice(0, 4))) {
    total += 12;
  }

  return total;
}

async function fetchImageBuffer(
  imageUrl: string,
  maxBytes = 2 * 1024 * 1024
): Promise<{ mimeType: string; buffer: Buffer } | null> {
  try {
    const res = await fetch(imageUrl, {
      signal: AbortSignal.timeout(6500),
      headers: {
        Accept: "image/jpeg,image/png,image/webp,image/*,*/*;q=0.8",
        "User-Agent": "GrooveLog/1.0",
      },
    });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") || "image/jpeg";
    if (!contentType.startsWith("image/")) return null;
    const arrayBuffer = await res.arrayBuffer();
    if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > maxBytes) {
      return null;
    }
    return {
      mimeType: contentType.split(";")[0],
      buffer: Buffer.from(arrayBuffer),
    };
  } catch {
    return null;
  }
}

async function fetchImageAsDataUrl(imageUrl: string): Promise<string> {
  const fetched = await fetchImageBuffer(imageUrl, 2 * 1024 * 1024);
  if (!fetched) return "";
  return `data:${fetched.mimeType};base64,${fetched.buffer.toString("base64")}`;
}

async function searchItunesCovers(
  input: CoverSearchInput,
  country?: string
): Promise<CoverCandidate[]> {
  const cleanTitle = cleanSearchTerm(input.title) || input.title;
  const cleanArtist = isVariousArtistsQuery(input.artist)
    ? ""
    : cleanSearchTerm(input.artist);
  const term = [cleanTitle, cleanArtist].filter(Boolean).join(" ").trim();
  if (!term) return [];

  try {
    const params = new URLSearchParams({
      term,
      entity: "album",
      limit: "8",
    });
    if (country) params.set("country", country);

    const res = await fetch(`https://itunes.apple.com/search?${params.toString()}`, {
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      results?: Array<{
        collectionName?: string;
        artistName?: string;
        artworkUrl100?: string;
        releaseDate?: string;
      }>;
    };

    const allowCross = Boolean(input.referenceImage);
    const out: CoverCandidate[] = [];
    for (const item of data.results || []) {
      if (!item.artworkUrl100 || !item.collectionName) continue;
      const score = scoreAlbumCandidate(
        input,
        item.collectionName,
        item.artistName || "",
        item.releaseDate,
        allowCross
      );
      if (score <= 0) continue;
      out.push({
        previewUrl: item.artworkUrl100.replace(/\/\d+x\d+bb\./, "/250x250bb."),
        hdUrl: item.artworkUrl100.replace(/\/\d+x\d+bb\./, "/1000x1000bb."),
        score,
        source: "Apple Music / iTunes",
        title: item.collectionName,
        artist: item.artistName || "",
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function searchDeezerCovers(
  input: CoverSearchInput
): Promise<CoverCandidate[]> {
  const cleanTitle = cleanSearchTerm(input.title) || input.title;
  const cleanArtist = isVariousArtistsQuery(input.artist)
    ? ""
    : cleanSearchTerm(input.artist);
  const q = [cleanTitle, cleanArtist].filter(Boolean).join(" ").trim();
  if (!q) return [];

  try {
    const params = new URLSearchParams({ q, limit: "8" });
    const res = await fetch(`https://api.deezer.com/search/album?${params.toString()}`, {
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      data?: Array<{
        title?: string;
        cover_medium?: string;
        cover_big?: string;
        cover_xl?: string;
        artist?: { name?: string };
      }>;
    };

    const allowCross = Boolean(input.referenceImage);
    const out: CoverCandidate[] = [];
    for (const item of data.data || []) {
      const hdUrl = item.cover_xl || item.cover_big;
      const previewUrl = item.cover_medium || item.cover_big || hdUrl;
      if (!hdUrl || !previewUrl || !item.title) continue;
      const score = scoreAlbumCandidate(
        input,
        item.title,
        item.artist?.name || "",
        undefined,
        allowCross
      );
      if (score <= 0) continue;
      out.push({
        previewUrl,
        hdUrl,
        score,
        source: "Deezer",
        title: item.title,
        artist: item.artist?.name || "",
      });
    }
    return out;
  } catch {
    return [];
  }
}

const MUSICBRAINZ_UA = "GrooveLogVinylCollector/1.2 (contact@vinyl.exvita.com)";
let mbQueuePromise: Promise<void> = Promise.resolve();
let lastMbAt = 0;

async function fetchMusicBrainzJson<T>(url: string): Promise<T | null> {
  let result: T | null = null;
  mbQueuePromise = mbQueuePromise
    .then(async () => {
      const waitMs = Math.max(0, 1100 - (Date.now() - lastMbAt));
      if (waitMs > 0) {
        await new Promise((r) => setTimeout(r, waitMs));
      }
      for (let attempt = 0; attempt < 2; attempt++) {
        lastMbAt = Date.now();
        const res = await fetch(url, {
          signal: AbortSignal.timeout(5500),
          headers: { "User-Agent": MUSICBRAINZ_UA, Accept: "application/json" },
        });
        if (res.ok) {
          result = (await res.json()) as T;
          return;
        }
        if (res.status === 503 && attempt === 0) {
          await new Promise((r) => setTimeout(r, 1200));
          continue;
        }
        return;
      }
    })
    .catch(() => {});
  await mbQueuePromise;
  return result;
}

async function searchMusicBrainzCovers(
  input: CoverSearchInput
): Promise<CoverCandidate[]> {
  const cleanTitle = cleanSearchTerm(input.title) || input.title;
  const cleanArtist = isVariousArtistsQuery(input.artist)
    ? ""
    : cleanSearchTerm(input.artist);
  const plainQuery = [cleanTitle, cleanArtist].filter(Boolean).join(" ").trim();
  if (!plainQuery) return [];

  const luceneQuery = cleanArtist
    ? `release:"${cleanTitle.replace(/"/g, "")}" AND artist:"${cleanArtist.replace(/"/g, "")}"`
    : `release:"${cleanTitle.replace(/"/g, "")}"`;

  try {
    const fetchMbReleases = async (q: string) => {
      const params = new URLSearchParams({
        query: q,
        fmt: "json",
        limit: "8",
      });
      const data = await fetchMusicBrainzJson<{
        releases?: Array<{
          id?: string;
          title?: string;
          date?: string;
          "release-group"?: { id?: string };
          "artist-credit"?: Array<{ name?: string }>;
        }>;
      }>(`https://musicbrainz.org/ws/2/release/?${params.toString()}`);
      return data?.releases || [];
    };

    let releases = await fetchMbReleases(luceneQuery);
    if (releases.length === 0) {
      releases = await fetchMbReleases(plainQuery);
    }

    const allowCross = Boolean(input.referenceImage);
    const matches: Array<{
      id: string;
      rgId?: string;
      title: string;
      artist: string;
      score: number;
    }> = [];
    for (const rel of releases) {
      if (!rel.id || !rel.title) continue;
      const artistName = (rel["artist-credit"] || [])
        .map((a) => a.name || "")
        .join(" ")
        .trim();
      const score = scoreAlbumCandidate(
        input,
        rel.title,
        artistName,
        rel.date,
        allowCross
      );
      if (score >= 45) {
        matches.push({
          id: rel.id,
          rgId: rel["release-group"]?.id,
          title: rel.title,
          artist: artistName,
          score,
        });
      }
    }

    const verified = await Promise.all(
      matches.slice(0, 5).map(async (m) => {
        const endpoints = [
          {
            preview: `https://coverartarchive.org/release/${m.id}/front-250`,
            hd: `https://coverartarchive.org/release/${m.id}/front-1200`,
          },
          ...(m.rgId
            ? [
                {
                  preview: `https://coverartarchive.org/release-group/${m.rgId}/front-250`,
                  hd: `https://coverartarchive.org/release-group/${m.rgId}/front-500`,
                },
              ]
            : []),
        ];

        for (const ep of endpoints) {
          try {
            const head = await fetch(ep.preview, {
              method: "HEAD",
              redirect: "follow",
              signal: AbortSignal.timeout(4000),
              headers: { "User-Agent": MUSICBRAINZ_UA },
            });
            if (!head.ok) continue;
            return {
              previewUrl: head.url || ep.preview,
              hdUrl: ep.hd,
              score: m.score,
              source: "MusicBrainz / Cover Art Archive",
              title: m.title,
              artist: m.artist,
            } satisfies CoverCandidate;
          } catch {
            // Try next endpoint
          }
        }
        return null;
      })
    );

    return verified.filter((c): c is CoverCandidate => Boolean(c));
  } catch {
    return [];
  }
}

async function verifyVisualCoverMatch(
  referenceImage: { data: string; mimeType: string },
  candidates: CoverCandidate[],
  apiKeyOverride?: string,
  externalAi?: ExternalAiConfig | null
): Promise<{ matched: CoverCandidate | null; reason: string }> {
  if (candidates.length === 0) {
    return { matched: null, reason: "" };
  }

  const fetchedThumbs = await Promise.all(
    candidates.slice(0, 6).map(async (cand) => {
      const img = await fetchImageBuffer(cand.previewUrl, 1024 * 1024);
      if (!img) return null;
      return { cand, img };
    })
  );

  const valid = fetchedThumbs.filter(
    (x): x is { cand: CoverCandidate; img: { mimeType: string; buffer: Buffer } } =>
      Boolean(x)
  );
  if (valid.length === 0) {
    return { matched: null, reason: "候选官方封面图片下载失败，未替换原图。" };
  }

  try {
    const parts: AiPartInput[] = [
      { text: "【参考原图：用户拍摄的黑胶唱片封面】" },
      {
        inlineData: {
          mimeType: referenceImage.mimeType || "image/jpeg",
          data: referenceImage.data,
        },
      },
    ];

    valid.forEach((item, idx) => {
      parts.push({
        text: `【候选图 ${idx + 1}】《${item.cand.title}》 - ${item.cand.artist || "未知"}`,
      });
      parts.push({
        inlineData: {
          mimeType: item.img.mimeType,
          data: item.img.buffer.toString("base64"),
        },
      });
    });

    parts.push({
      text: [
        "请做最严格的视觉画面比对：判断候选图 1 到 " + valid.length + " 中，是否存在与【参考原图】完全同一版封面设计的高清官方扫描图。",
        "判定标准（必须同时满足）：",
        "1. 核心视觉画面完全一致（相同的主体摄影/插画图案、相同构图与文字排版位置）。允许用户拍照产生的角度倾斜、反光、裁剪或实体贴纸差异。",
        "2. 严禁匹配不同版本/再版重绘封面、不同配色的异版封面，更严禁匹配仅专辑名相同的其他专辑！",
        "3. 如果没有任何一张候选图与参考原图属于同一版封面画面，matchedIndex 必须返回 0。",
      ].join("\n"),
    });

    let parsed: { matchedIndex?: number; reason?: string };
    if (externalAi) {
      parsed = await callExternalAiForJson<{ matchedIndex?: number; reason?: string }>(
        externalAi,
        {
          systemInstruction:
            "你是极其严谨的黑胶唱片封面视觉鉴定专家。宁缺毋滥，只有确认画面完全是同一版封面时才返回对应编号，否则一律返回 0。",
          parts,
          schemaExample: '{"matchedIndex": 0, "reason": "简短中文比对结论"}',
        }
      );
    } else {
      const ai = getGeminiClient(apiKeyOverride);
      const response = await generateContentWithRetry(ai, {
        model: FALLBACK_MODEL_ID,
        contents: { parts },
        config: {
          systemInstruction:
            "你是极其严谨的黑胶唱片封面视觉鉴定专家。宁缺毋滥，只有确认画面完全是同一版封面时才返回对应编号，否则一律返回 0。",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              matchedIndex: {
                type: Type.INTEGER,
                description: "与用户原图视觉一致的候选图编号（1到N）；若无一致封面则返回 0",
              },
              reason: {
                type: Type.STRING,
                description: "简短中文比对结论",
              },
            },
            required: ["matchedIndex", "reason"],
          },
        },
      });

      parsed = parseModelJson<{ matchedIndex?: number; reason?: string }>(response.text);
    }

    const idx = Number(parsed.matchedIndex || 0);
    if (idx >= 1 && idx <= valid.length) {
      return {
        matched: valid[idx - 1].cand,
        reason: parsed.reason || "",
      };
    }
    return {
      matched: null,
      reason:
        parsed.reason ||
        "检索到的官方封面与您拍摄的唱片版本画面不一致，已拒绝使用其他版本或同名封面替代。",
    };
  } catch {
    return {
      matched: null,
      reason: "封面视觉一致性校验未通过（可能触及临时限流），为防止误配不同版本已保留空白占位。",
    };
  }
}

async function findOfficialAlbumCover(
  input: CoverSearchInput,
  apiKeyOverride?: string,
  externalAi?: ExternalAiConfig | null
): Promise<OfficialCoverResult> {
  const tier = normalizeDatabaseTier(input.databaseTier);
  const tierLabel = DATABASE_TIER_LABELS[tier];

  if (!input.title?.trim()) {
    return {
      coverImage: "",
      coverUrl: "",
      source: "",
      visualVerified: false,
      matchedDatabase: tier,
      matchedDatabaseLabel: tierLabel,
    };
  }

  const hasCJK = /[\u3040-\u30ff\u4e00-\u9fff]/.test(
    `${input.title} ${input.artist || ""}`
  );

  const dedupMap = new Map<string, CoverCandidate>();
  const addCandidates = (list: CoverCandidate[]) => {
    for (const cand of list) {
      const existing = dedupMap.get(cand.hdUrl);
      if (!existing || cand.score > existing.score) {
        dedupMap.set(cand.hdUrl, cand);
      }
    }
  };

  if (tier === "top1") {
    const [usItunes, jpItunes, gbItunes] = await Promise.all([
      searchItunesCovers(input, "US"),
      hasCJK ? searchItunesCovers(input, "JP") : Promise.resolve([]),
      searchItunesCovers(input, "GB"),
    ]);
    addCandidates([...usItunes, ...jpItunes, ...gbItunes]);
  } else if (tier === "top2") {
    const deezer = await searchDeezerCovers(input);
    addCandidates(deezer);
  } else {
    const mbCandidates = await searchMusicBrainzCovers(input);
    addCandidates(mbCandidates);
  }

  const pool = Array.from(dedupMap.values()).sort((a, b) => b.score - a.score);

  const nextTierHint =
    tier === "top1"
      ? "可点击下方尝试 Top 2（Deezer）或 Top 3（MusicBrainz 实体库）再次匹配。"
      : tier === "top2"
        ? "可点击下方尝试 Top 3（MusicBrainz 实体库）再次匹配。"
        : "已遍历 Top 3 实体档案库，可微调专辑名/艺术家后重试或使用拍摄原图保存。";

  if (pool.length === 0) {
    return {
      coverImage: "",
      coverUrl: "",
      source: "",
      visualVerified: false,
      rejectedReason: `${tierLabel} 未检索到匹配的官方专辑封面。${nextTierHint}`,
      matchedDatabase: tier,
      matchedDatabaseLabel: tierLabel,
    };
  }

  let chosen: CoverCandidate | null = null;
  let rejectedReason = "";
  let visualVerified = false;

  if (input.referenceImage?.data) {
    const check = await verifyVisualCoverMatch(
      input.referenceImage,
      pool.slice(0, 6),
      apiKeyOverride,
      externalAi
    );
    chosen = check.matched;
    rejectedReason = check.reason;
    visualVerified = Boolean(chosen);
  } else {
    chosen = pool[0];
  }

  if (!chosen) {
    return {
      coverImage: "",
      coverUrl: "",
      source: "",
      visualVerified: false,
      rejectedReason: `${
        rejectedReason ||
        `${tierLabel} 检索到的封面与拍摄画面不一致，已拒绝误配替代。`
      } ${nextTierHint}`,
      matchedDatabase: tier,
      matchedDatabaseLabel: tierLabel,
    };
  }

  const hdDataUrl = await fetchImageAsDataUrl(chosen.hdUrl);
  const fallbackDataUrl = hdDataUrl ? "" : await fetchImageAsDataUrl(chosen.previewUrl);

  return {
    coverImage: hdDataUrl || fallbackDataUrl || chosen.hdUrl,
    coverUrl: chosen.hdUrl,
    source: chosen.source,
    visualVerified,
    matchedDatabase: tier,
    matchedDatabaseLabel: tierLabel,
  };
}

interface EnrichedTrackItem {
  disc?: number;
  number?: number;
  title: string;
  duration?: string;
}

interface EnrichedMusicLinks {
  appleMusic?: string;
  netease?: string;
  qqMusic?: string;
}

function formatDurationSeconds(totalSeconds: number | undefined): string {
  if (!totalSeconds || !Number.isFinite(totalSeconds) || totalSeconds <= 0) return "";
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

async function enrichWithItunes(input: CoverSearchInput): Promise<{
  appleMusic?: string;
  tracklist: EnrichedTrackItem[];
}> {
  const cleanTitle = cleanSearchTerm(input.title) || input.title;
  const cleanArtist = isVariousArtistsQuery(input.artist)
    ? ""
    : cleanSearchTerm(input.artist);
  const term = [cleanTitle, cleanArtist].filter(Boolean).join(" ").trim();
  if (!term) return { tracklist: [] };

  const hasCJK = /[\u3040-\u30ff\u4e00-\u9fff]/.test(`${input.title} ${input.artist || ""}`);
  const countries = hasCJK ? ["CN", "JP", "US"] : ["US", "GB"];

  try {
    const searches = await Promise.all(
      countries.map(async (country) => {
        const params = new URLSearchParams({
          term,
          entity: "album",
          limit: "6",
          country,
        });
        const res = await fetch(`https://itunes.apple.com/search?${params.toString()}`, {
          signal: AbortSignal.timeout(4500),
        });
        if (!res.ok) return [];
        const data = (await res.json()) as {
          results?: Array<{
            collectionId?: number;
            collectionName?: string;
            artistName?: string;
            collectionViewUrl?: string;
            releaseDate?: string;
          }>;
        };
        return data.results || [];
      })
    );

    let bestItem: {
      collectionId: number;
      collectionViewUrl?: string;
      score: number;
    } | null = null;

    for (const list of searches) {
      for (const item of list) {
        if (!item.collectionId || !item.collectionName) continue;
        const score = scoreAlbumCandidate(
          input,
          item.collectionName,
          item.artistName || "",
          item.releaseDate,
          false
        );
        if (score >= 70 && (!bestItem || score > bestItem.score)) {
          bestItem = {
            collectionId: item.collectionId,
            collectionViewUrl: item.collectionViewUrl,
            score,
          };
        }
      }
    }

    if (!bestItem) {
      return { tracklist: [] };
    }

    let tracklist: EnrichedTrackItem[] = [];
    try {
      const lookupRes = await fetch(
        `https://itunes.apple.com/lookup?id=${bestItem.collectionId}&entity=song&limit=200`,
        { signal: AbortSignal.timeout(4500) }
      );
      if (lookupRes.ok) {
        const lookupData = (await lookupRes.json()) as {
          results?: Array<{
            wrapperType?: string;
            discNumber?: number;
            trackNumber?: number;
            trackName?: string;
            trackTimeMillis?: number;
          }>;
        };
        tracklist = (lookupData.results || [])
          .filter((r) => r.wrapperType === "track" && Boolean(r.trackName))
          .map((r) => ({
            disc: r.discNumber || 1,
            number: r.trackNumber,
            title: r.trackName || "",
            duration: formatDurationSeconds(
              r.trackTimeMillis ? Math.round(r.trackTimeMillis / 1000) : 0
            ),
          }));
      }
    } catch {
      // Ignore tracklist lookup failure, still keep Apple Music URL
    }

    return {
      appleMusic: bestItem.collectionViewUrl,
      tracklist,
    };
  } catch {
    return { tracklist: [] };
  }
}

async function enrichWithNetease(input: CoverSearchInput): Promise<{ netease?: string }> {
  const cleanTitle = cleanSearchTerm(input.title) || input.title;
  const cleanArtist = isVariousArtistsQuery(input.artist)
    ? ""
    : cleanSearchTerm(input.artist);
  const query = [cleanTitle, cleanArtist].filter(Boolean).join(" ").trim();
  if (!query) return {};

  try {
    const res = await fetch("https://music.163.com/api/cloudsearch/pc", {
      method: "POST",
      signal: AbortSignal.timeout(4500),
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Referer: "https://music.163.com/",
        "User-Agent": "Mozilla/5.0",
      },
      body: new URLSearchParams({ s: query, type: "10", limit: "6" }).toString(),
    });
    if (!res.ok) return {};
    const data = (await res.json()) as {
      result?: {
        albums?: Array<{
          id?: number;
          name?: string;
          artist?: { name?: string };
          publishTime?: number;
        }>;
      };
    };

    let best: { id: number; score: number } | null = null;
    for (const album of data.result?.albums || []) {
      if (!album.id || !album.name) continue;
      const year = album.publishTime
        ? String(new Date(album.publishTime).getUTCFullYear())
        : "";
      const score = scoreAlbumCandidate(
        input,
        album.name,
        album.artist?.name || "",
        year,
        false
      );
      if (score >= 70 && (!best || score > best.score)) {
        best = { id: album.id, score };
      }
    }

    if (best) {
      return { netease: `https://music.163.com/album?id=${best.id}` };
    }
    return {};
  } catch {
    return {};
  }
}

async function enrichWithQQMusic(
  input: CoverSearchInput,
  needTracks: boolean
): Promise<{ qqMusic?: string; tracklist: EnrichedTrackItem[] }> {
  const cleanTitle = cleanSearchTerm(input.title) || input.title;
  const cleanArtist = isVariousArtistsQuery(input.artist)
    ? ""
    : cleanSearchTerm(input.artist);
  const query = [cleanTitle, cleanArtist].filter(Boolean).join(" ").trim();
  if (!query) return { tracklist: [] };

  try {
    const params = new URLSearchParams({
      p: "1",
      n: "6",
      w: query,
      t: "8",
      format: "json",
    });
    const res = await fetch(
      `https://c.y.qq.com/soso/fcgi-bin/client_search_cp?${params.toString()}`,
      {
        signal: AbortSignal.timeout(4500),
        headers: {
          Referer: "https://y.qq.com/",
          "User-Agent": "Mozilla/5.0",
        },
      }
    );
    if (!res.ok) return { tracklist: [] };
    const data = (await res.json()) as {
      data?: {
        album?: {
          list?: Array<{
            albumMID?: string;
            albumName?: string;
            singerName?: string;
            publicTime?: string;
          }>;
        };
      };
    };

    let best: { mid: string; score: number } | null = null;
    for (const album of data.data?.album?.list || []) {
      if (!album.albumMID || !album.albumName) continue;
      const score = scoreAlbumCandidate(
        input,
        album.albumName,
        album.singerName || "",
        album.publicTime || "",
        false
      );
      if (score >= 70 && (!best || score > best.score)) {
        best = { mid: album.albumMID, score };
      }
    }

    if (!best) return { tracklist: [] };

    let tracklist: EnrichedTrackItem[] = [];
    if (needTracks) {
      try {
        const detailRes = await fetch(
          `https://c.y.qq.com/v8/fcg-bin/fcg_v8_album_info_cp.fcg?albummid=${encodeURIComponent(best.mid)}&format=json`,
          {
            signal: AbortSignal.timeout(4500),
            headers: {
              Referer: "https://y.qq.com/",
              "User-Agent": "Mozilla/5.0",
            },
          }
        );
        if (detailRes.ok) {
          const detail = (await detailRes.json()) as {
            data?: {
              list?: Array<{
                songname?: string;
                interval?: number;
                belongCD?: number;
              }>;
            };
          };
          tracklist = (detail.data?.list || [])
            .filter((s) => Boolean(s.songname))
            .map((s, idx) => ({
              disc: s.belongCD || 1,
              number: idx + 1,
              title: s.songname || "",
              duration: formatDurationSeconds(s.interval),
            }));
        }
      } catch {
        // Ignore QQ tracklist failure
      }
    }

    return {
      qqMusic: `https://y.qq.com/n/ryqq/albumDetail/${best.mid}`,
      tracklist,
    };
  } catch {
    return { tracklist: [] };
  }
}

async function enrichTracksWithDeezer(input: CoverSearchInput): Promise<EnrichedTrackItem[]> {
  const cleanTitle = cleanSearchTerm(input.title) || input.title;
  const cleanArtist = isVariousArtistsQuery(input.artist)
    ? ""
    : cleanSearchTerm(input.artist);
  const q = [cleanTitle, cleanArtist].filter(Boolean).join(" ").trim();
  if (!q) return [];

  try {
    const params = new URLSearchParams({ q, limit: "5" });
    const res = await fetch(`https://api.deezer.com/search/album?${params.toString()}`, {
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      data?: Array<{
        id?: number;
        title?: string;
        artist?: { name?: string };
      }>;
    };

    let best: { id: number; score: number } | null = null;
    for (const item of data.data || []) {
      if (!item.id || !item.title) continue;
      const score = scoreAlbumCandidate(
        input,
        item.title,
        item.artist?.name || "",
        undefined,
        false
      );
      if (score >= 70 && (!best || score > best.score)) {
        best = { id: item.id, score };
      }
    }
    if (!best) return [];

    const albumRes = await fetch(`https://api.deezer.com/album/${best.id}`, {
      signal: AbortSignal.timeout(4500),
    });
    if (!albumRes.ok) return [];
    const albumData = (await albumRes.json()) as {
      tracks?: {
        data?: Array<{
          title?: string;
          duration?: number;
          disk_number?: number;
          track_position?: number;
        }>;
      };
    };
    return (albumData.tracks?.data || [])
      .filter((t) => Boolean(t.title))
      .map((t, idx) => ({
        disc: t.disk_number || 1,
        number: t.track_position || idx + 1,
        title: t.title || "",
        duration: formatDurationSeconds(t.duration),
      }));
  } catch {
    return [];
  }
}

async function enrichTracksWithMusicBrainz(
  input: CoverSearchInput
): Promise<{
  tracklist: EnrichedTrackItem[];
  resolvedYear?: string;
  resolvedLabel?: string;
}> {
  const cleanTitle = cleanSearchTerm(input.title) || input.title;
  const cleanArtist = isVariousArtistsQuery(input.artist)
    ? ""
    : cleanSearchTerm(input.artist);
  const plainQuery = [cleanTitle, cleanArtist].filter(Boolean).join(" ").trim();
  if (!plainQuery) return { tracklist: [] };

  const luceneQuery = cleanArtist
    ? `release:"${cleanTitle.replace(/"/g, "")}" AND artist:"${cleanArtist.replace(/"/g, "")}"`
    : `release:"${cleanTitle.replace(/"/g, "")}"`;

  try {
    const searchData = await fetchMusicBrainzJson<{
      releases?: Array<{
        id?: string;
        title?: string;
        date?: string;
        "artist-credit"?: Array<{ name?: string }>;
      }>;
    }>(
      `https://musicbrainz.org/ws/2/release/?${new URLSearchParams({
        query: luceneQuery,
        fmt: "json",
        limit: "6",
      }).toString()}`
    );
    if (!searchData) return { tracklist: [] };

    let best: { id: string; score: number } | null = null;
    for (const rel of searchData.releases || []) {
      if (!rel.id || !rel.title) continue;
      const artistName = (rel["artist-credit"] || [])
        .map((a) => a.name || "")
        .join(" ")
        .trim();
      const score = scoreAlbumCandidate(
        input,
        rel.title,
        artistName,
        rel.date,
        false
      );
      if (score >= 55 && (!best || score > best.score)) {
        best = { id: rel.id, score };
      }
    }
    if (!best) return { tracklist: [] };

    const detail = await fetchMusicBrainzJson<{
      date?: string;
      "label-info"?: Array<{ label?: { name?: string } }>;
      media?: Array<{
        position?: number;
        tracks?: Array<{
          number?: string;
          position?: number;
          title?: string;
          length?: number;
        }>;
      }>;
    }>(
      `https://musicbrainz.org/ws/2/release/${encodeURIComponent(best.id)}?inc=recordings+labels&fmt=json`
    );
    if (!detail) return { tracklist: [] };

    const tracklist: EnrichedTrackItem[] = [];
    for (const medium of detail.media || []) {
      const discNum = medium.position || 1;
      for (const tr of medium.tracks || []) {
        if (!tr.title) continue;
        tracklist.push({
          disc: discNum,
          number: tr.position || tracklist.length + 1,
          title: tr.title,
          duration: formatDurationSeconds(
            tr.length ? Math.round(tr.length / 1000) : 0
          ),
        });
      }
    }

    const resolvedYear = detail.date ? detail.date.slice(0, 4) : undefined;
    const resolvedLabel = detail["label-info"]?.[0]?.label?.name || undefined;
    return { tracklist, resolvedYear, resolvedLabel };
  } catch {
    return { tracklist: [] };
  }
}

async function enrichAlbumMetadata(input: CoverSearchInput): Promise<{
  musicLinks: EnrichedMusicLinks;
  tracklist: EnrichedTrackItem[];
  matchedDatabase: DatabaseTier;
  matchedDatabaseLabel: string;
  trackSource?: string;
  resolvedYear?: string;
  resolvedLabel?: string;
}> {
  const tier = normalizeDatabaseTier(input.databaseTier);
  const tierLabel = DATABASE_TIER_LABELS[tier];

  if (!input.title?.trim()) {
    return {
      musicLinks: {},
      tracklist: [],
      matchedDatabase: tier,
      matchedDatabaseLabel: tierLabel,
    };
  }

  const cleanTitle = cleanSearchTerm(input.title) || input.title.trim();
  const cleanArtist = isVariousArtistsQuery(input.artist)
    ? ""
    : cleanSearchTerm(input.artist);
  const searchQuery = [cleanTitle, cleanArtist].filter(Boolean).join(" ").trim();

  let tracklist: EnrichedTrackItem[] = [];
  let trackSource = "";
  let resolvedYear: string | undefined;
  let resolvedLabel: string | undefined;

  let appleMusicUrl = `https://music.apple.com/search?term=${encodeURIComponent(searchQuery)}`;
  let neteaseUrl = `https://music.163.com/#/search/m/?s=${encodeURIComponent(searchQuery)}&type=10`;
  let qqMusicUrl = `https://y.qq.com/n/ryqq/search?w=${encodeURIComponent(searchQuery)}&t=album`;

  if (tier === "top1") {
    const [itunesRes, neteaseRes, qqRes] = await Promise.all([
      enrichWithItunes(input),
      enrichWithNetease(input),
      enrichWithQQMusic(input, true),
    ]);

    if (itunesRes.appleMusic) appleMusicUrl = itunesRes.appleMusic;
    if (neteaseRes.netease) neteaseUrl = neteaseRes.netease;
    if (qqRes.qqMusic) qqMusicUrl = qqRes.qqMusic;

    if (itunesRes.tracklist.length > 0) {
      tracklist = itunesRes.tracklist;
      trackSource = "Apple Music / iTunes";
    } else if (qqRes.tracklist.length > 0) {
      tracklist = qqRes.tracklist;
      trackSource = "QQ 音乐";
    }
  } else if (tier === "top2") {
    tracklist = await enrichTracksWithDeezer(input);
    if (tracklist.length > 0) {
      trackSource = "Deezer";
    }
  } else {
    const mb = await enrichTracksWithMusicBrainz(input);
    tracklist = mb.tracklist;
    resolvedYear = mb.resolvedYear;
    resolvedLabel = mb.resolvedLabel;
    if (tracklist.length > 0) {
      trackSource = "MusicBrainz";
    }
  }

  return {
    musicLinks: {
      appleMusic: appleMusicUrl,
      netease: neteaseUrl,
      qqMusic: qqMusicUrl,
    },
    tracklist,
    matchedDatabase: tier,
    matchedDatabaseLabel: tierLabel,
    trackSource: trackSource || undefined,
    resolvedYear,
    resolvedLabel,
  };
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use((req: Request, res: Response, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, X-Gemini-Api-Key, X-Gemini-Model, X-AI-Provider, X-AI-Base-Url, X-AI-Model, X-AI-Api-Key, X-AI-Safety-Id"
    );
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: "12mb" }));

  const ephemeralPosters = new Map<
    string,
    { buffer: Buffer; filename: string; createdAt: number }
  >();
  const POSTER_TTL_MS = 120_000;

  function cleanupExpiredPosters() {
    const now = Date.now();
    for (const [key, entry] of ephemeralPosters.entries()) {
      if (now - entry.createdAt > POSTER_TTL_MS) {
        ephemeralPosters.delete(key);
      }
    }
    while (ephemeralPosters.size > 16) {
      const oldestKey = ephemeralPosters.keys().next().value;
      if (!oldestKey) break;
      ephemeralPosters.delete(oldestKey);
    }
  }

  function sanitizePosterFilename(raw: unknown): string {
    const base = String(raw || "groovelog-poster.png")
      .replace(/[/\\?%*:|"<>]/g, "-")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 96);
    const nonEmpty = base || "groovelog-poster";
    return nonEmpty.toLowerCase().endsWith(".png") ? nonEmpty : `${nonEmpty}.png`;
  }

  app.post("/api/poster/prepare", (req: Request, res: Response) => {
    try {
      const rawData = typeof req.body?.imageBase64 === "string" ? req.body.imageBase64.trim() : "";
      if (!rawData) {
        res.status(400).json({ error: "缺少 PNG 图片数据。" });
        return;
      }
      const b64 = rawData.includes(",") ? rawData.split(",", 2)[1] || "" : rawData;
      const buffer = Buffer.from(b64, "base64");
      // Verify PNG magic signature (89 50 4E 47 0D 0A 1A 0A)
      if (
        buffer.length < 16 ||
        buffer.length > 12 * 1024 * 1024 ||
        buffer[0] !== 0x89 ||
        buffer[1] !== 0x50 ||
        buffer[2] !== 0x4e ||
        buffer[3] !== 0x47
      ) {
        res.status(400).json({ error: "仅支持有效 PNG 图片数据。" });
        return;
      }
      cleanupExpiredPosters();
      const token = crypto.randomBytes(16).toString("hex");
      const filename = sanitizePosterFilename(req.body?.filename);
      ephemeralPosters.set(token, { buffer, filename, createdAt: Date.now() });
      res.json({
        token,
        filename,
        downloadUrl: `/api/poster/file?token=${token}&disposition=attachment`,
        viewUrl: `/api/poster/file?token=${token}&disposition=inline`,
      });
    } catch {
      res.status(500).json({ error: "准备下载链接失败。" });
    }
  });

  app.get("/api/poster/file", (req: Request, res: Response) => {
    cleanupExpiredPosters();
    const token = typeof req.query.token === "string" ? req.query.token.trim() : "";
    if (!/^[a-f0-9]{16,64}$/.test(token)) {
      res.status(400).json({ error: "无效的海报下载凭证。" });
      return;
    }
    const entry = ephemeralPosters.get(token);
    if (!entry) {
      res.status(404).json({ error: "海报下载链接已过期，请重新点击下载。" });
      return;
    }
    const disposition = req.query.disposition === "inline" ? "inline" : "attachment";
    const asciiFallback = entry.filename.replace(/[^\x20-\x7e]/g, "_");
    const encodedName = encodeURIComponent(entry.filename);
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Content-Length", String(entry.buffer.length));
    res.setHeader(
      "Content-Disposition",
      `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encodedName}`
    );
    res.setHeader("Cache-Control", "no-store, max-age=0");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.end(entry.buffer);
  });

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get("/download/groovelog-demo.mp4", (_req: Request, res: Response) => {
    const demoPath = path.resolve(
      __dirname,
      ".aistudio/artifacts/brain/21dcb0ee-7c12-4073-9c48-ad9f837cf2f7/groovelog_demo_30s.mp4"
    );
    if (!fs.existsSync(demoPath)) {
      res.status(404).json({ error: "Demo file not found." });
      return;
    }
    res.download(demoPath, "groovelog_demo_30s.mp4");
  });

  // 0. 测试当前配置的 API Key 与接口连通性
  app.post("/api/config/test", async (req: Request, res: Response) => {
    try {
      const ext = getExternalAiConfig(req);
      if (ext) {
        await callExternalAiForJson<{ ok?: boolean }>(ext, {
          systemInstruction: "你是接口连通性验证助手。",
          parts: [{ text: '请仅回复 JSON: {"ok": true}' }],
          schemaExample: '{"ok": true}',
        });
        res.json({
          ok: true,
          source: "custom",
          message: `连接成功：模型 ${ext.model} 接口验证通过，可正常使用。`,
        });
        return;
      }

      const headerKey = req.header("x-gemini-api-key")?.trim() || "";
      const apiKey = headerKey || process.env.GEMINI_API_KEY || "";
      if (!apiKey) {
        res.status(400).json({
          ok: false,
          error: "尚未配置 API Key，请先填入密钥或切换已配置的国内/国外接口。",
        });
        return;
      }
      const probe = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1",
        {
          headers: {
            "x-goog-api-key": apiKey,
            "User-Agent": "aistudio-build",
          },
          signal: AbortSignal.timeout(8000),
        }
      );
      if (!probe.ok) {
        const errPayload = (await probe.json().catch(() => ({}))) as {
          error?: { message?: string };
        };
        res.status(probe.status).json({
          ok: false,
          error:
            errPayload?.error?.message ||
            `API Key 验证失败（HTTP ${probe.status}），请检查密钥是否正确。`,
        });
        return;
      }
      res.json({
        ok: true,
        source: headerKey ? "custom" : "server",
        message: headerKey
          ? "连接成功：你的个人 Gemini API Key 验证通过，可正常使用。"
          : "连接成功：当前站点默认 API 接口正常可用。",
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ ok: false, error: message });
    }
  });

  // 1. 拍照 / 传图识别黑胶专辑封面（默认匹配 Top 1 数据库，可指定 top2 / top3）
  app.post("/api/vinyl/identify", async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType, hint, databaseTier } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        hint?: string;
        databaseTier?: string;
      };
      const tier = normalizeDatabaseTier(databaseTier);

      if (!imageBase64 || typeof imageBase64 !== "string") {
        res.status(400).json({ error: "请提供有效的专辑封面图片数据。" });
        return;
      }

      const cleanBase64 = imageBase64.includes(",")
        ? imageBase64.split(",")[1]
        : imageBase64;

      const promptLines = [
        "你是一位资深黑胶唱片档案管理员与音乐史学者。",
        "请仔细观察这张黑胶唱片封面（或封底/唱片标签/条形码）照片，识别出该专辑的准确信息。",
        "如果图片上有外文专辑名或艺人名，title 和 artist 请保留最通用准确的原名（如果是中文唱片则用中文，英文或日文唱片可用原名并在必要时补充常用中文译名括号）。",
        "【特别注意合辑/系列唱片】：如果这是一张多位艺人合辑（Various Artists）、原声带系列或知名企划合辑（如 Pacific Breeze、Late Night Tales、Blue Note Trip、Café del Mar、Studio One、Now That's What I Call Music 等），请将 isCompilation 设为 true，artist 设为 \"Various Artists\"（或实际署名），并在 seriesName 中提取该合辑所属的系列总名称（去掉 Vol.1 / Part 2 等单卷编号）。如果不是系列合辑，isCompilation 设为 false，seriesName 留空字符串。",
        "genre 请使用简洁清晰的流派分类（例如：Jazz、Rock、City Pop、Classical、Electronic、Soul / R&B、Folk、Hip-Hop、Soundtrack 等）。",
        "如果封面较模糊无法100%确定，请给出最合理的判断并在 confidence 中标注 medium 或 low，在 summary 中说明依据。",
      ];
      if (hint && typeof hint === "string" && hint.trim()) {
        promptLines.push(`用户补充提示参考：${hint.trim()}`);
      }
      const promptText = promptLines.join("\n");

      const ext = getExternalAiConfig(req);
      let parsed: Record<string, unknown>;
      if (ext) {
        parsed = await callExternalAiForJson<Record<string, unknown>>(ext, {
          systemInstruction:
            "你是专业黑胶唱片档案管理员。严格输出合法 JSON 对象，禁止在字段中输出思考过程或省略号。",
          parts: [
            {
              inlineData: {
                mimeType: mimeType || "image/jpeg",
                data: cleanBase64,
              },
            },
            { text: promptText },
          ],
          schemaExample:
            '{"title":"专辑名称","artist":"艺术家或 Various Artists","year":"1959","genre":"Jazz","label":"Blue Note","format":"12\\" LP · 33⅓ RPM","isCompilation":false,"seriesName":"","moodTags":["硬波普","氛围"],"keyTracks":["Track 1"],"summary":"简评","confidence":"high"}',
        });
      } else {
        const ai = getGeminiClient(req);
        const response = await generateContentWithRetry(ai, {
          model: getRequestGeminiModel(req),
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: mimeType || "image/jpeg",
                  data: cleanBase64,
                },
              },
              { text: promptText },
            ],
          },
          config: {
            systemInstruction:
              "你是专业黑胶唱片档案管理员。严格按照 responseSchema 输出合法 JSON，禁止在任何字段中输出思考过程、WAIT、markdown 代码块或省略号占位符。",
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING, description: "专辑名称" },
                artist: { type: Type.STRING, description: "艺术家或乐队名称，合辑填 Various Artists" },
                year: { type: Type.STRING, description: "首版或该版发行年份，如 1959" },
                genre: { type: Type.STRING, description: "音乐流派，如 Jazz, City Pop, Rock" },
                label: { type: Type.STRING, description: "唱片厂牌，如 Blue Note, Columbia" },
                format: {
                  type: Type.STRING,
                  description: '建议黑胶规格，如 12" LP · 33⅓ RPM 或 7" · 45 RPM',
                },
                isCompilation: {
                  type: Type.BOOLEAN,
                  description: "是否为 Various Artists 多人合辑或系列企划唱片",
                },
                seriesName: {
                  type: Type.STRING,
                  description: "所属系列总名称（不含 Vol. 卷号）；非系列合辑留空",
                },
                moodTags: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: "3到5个简短中文风格或听感关键词",
                },
                keyTracks: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: "该专辑最有代表性的2到4首曲目名",
                },
                summary: {
                  type: Type.STRING,
                  description: "1到2句中文专辑简评与识别依据说明",
                },
                confidence: {
                  type: Type.STRING,
                  description: "识别置信度：high、medium 或 low",
                },
              },
              required: [
                "title",
                "artist",
                "year",
                "genre",
                "label",
                "format",
                "isCompilation",
                "seriesName",
                "moodTags",
                "keyTracks",
                "summary",
                "confidence",
              ],
            },
          },
        });

        parsed = parseModelJson<Record<string, unknown>>(response.text);
      }

      if (hasCorruptedText(parsed.title) || hasCorruptedText(parsed.artist)) {
        throw new Error("封面识别返回格式异常，请点击重试识别。");
      }

      const enrichInput: CoverSearchInput = {
        title: String(parsed.title || ""),
        artist: String(parsed.artist || ""),
        year: String(parsed.year || ""),
        isCompilation: Boolean(parsed.isCompilation),
        seriesName: String(parsed.seriesName || ""),
        databaseTier: tier,
      };

      const reqKey = getRequestApiKey(req);
      const [officialCover, enriched] = await Promise.all([
        findOfficialAlbumCover(
          {
            ...enrichInput,
            referenceImage: {
              data: cleanBase64,
              mimeType: mimeType || "image/jpeg",
            },
          },
          reqKey,
          ext
        ),
        enrichAlbumMetadata(enrichInput),
      ]);

      res.json({
        ...parsed,
        year: parsed.year || enriched.resolvedYear || "",
        label: parsed.label || enriched.resolvedLabel || "",
        musicLinks: enriched.musicLinks,
        tracklist: enriched.tracklist,
        officialCoverImage: officialCover.coverImage,
        officialCoverUrl: officialCover.coverUrl,
        officialCoverSource: officialCover.source,
        officialCoverVisualVerified: officialCover.visualVerified,
        officialCoverRejectedReason: officialCover.rejectedReason || "",
        matchedDatabase: tier,
        matchedDatabaseLabel: DATABASE_TIER_LABELS[tier],
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 1.5 根据专辑名称与艺术家在线匹配官方唱片封面（支持指定 Top 1 / Top 2 / Top 3 数据库）
  app.post("/api/vinyl/official-cover", async (req: Request, res: Response) => {
    try {
      const {
        title,
        artist,
        year,
        isCompilation,
        seriesName,
        databaseTier,
        referenceImageBase64,
        referenceMimeType,
      } = req.body as {
        title?: string;
        artist?: string;
        year?: string;
        isCompilation?: boolean;
        seriesName?: string;
        databaseTier?: string;
        referenceImageBase64?: string;
        referenceMimeType?: string;
      };
      const tier = normalizeDatabaseTier(databaseTier);

      if (!title || !title.trim()) {
        res.status(400).json({ error: "请先输入专辑名称再匹配官方封面。" });
        return;
      }

      const cleanRef =
        referenceImageBase64 && typeof referenceImageBase64 === "string"
          ? referenceImageBase64.includes(",")
            ? referenceImageBase64.split(",")[1]
            : referenceImageBase64
          : "";

      const official = await findOfficialAlbumCover(
        {
          title: title.trim(),
          artist: artist?.trim(),
          year: year?.trim(),
          isCompilation: Boolean(isCompilation),
          seriesName: seriesName?.trim(),
          databaseTier: tier,
          referenceImage: cleanRef
            ? { data: cleanRef, mimeType: referenceMimeType || "image/jpeg" }
            : undefined,
        },
        getRequestApiKey(req),
        getExternalAiConfig(req)
      );

      res.json(official);
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 1.6 匹配流媒体平台链接并获取完整专辑曲目单（支持指定 Top 1 / Top 2 / Top 3 数据库）
  app.post("/api/vinyl/enrich", async (req: Request, res: Response) => {
    try {
      const { title, artist, year, isCompilation, seriesName, databaseTier } = req.body as {
        title?: string;
        artist?: string;
        year?: string;
        isCompilation?: boolean;
        seriesName?: string;
        databaseTier?: string;
      };
      const tier = normalizeDatabaseTier(databaseTier);

      if (!title || !title.trim()) {
        res.status(400).json({ error: "请先提供专辑名称再匹配平台链接与歌单。" });
        return;
      }

      const enriched = await enrichAlbumMetadata({
        title: title.trim(),
        artist: artist?.trim(),
        year: year?.trim(),
        isCompilation: Boolean(isCompilation),
        seriesName: seriesName?.trim(),
        databaseTier: tier,
      });

      res.json(enriched);
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 2. 获取艺术家生平故事、经历时间线与核心专辑 Checklist（支持名称或封面图片识艺人）
  app.post("/api/artist/profile", async (req: Request, res: Response) => {
    try {
      const { artistName, coverImage, ownedTitles } = req.body as {
        artistName?: string;
        coverImage?: string;
        ownedTitles?: string[];
      };

      const cleanedName = (artistName || "").trim();
      const hasCover =
        typeof coverImage === "string" && coverImage.startsWith("data:image");

      if (!cleanedName && !hasCover) {
        res.status(400).json({ error: "请提供艺术家名称或唱片封面图片。" });
        return;
      }

      const ext = getExternalAiConfig(req);
      const ai = ext ? null : getGeminiClient(req);
      const ownedHint =
        Array.isArray(ownedTitles) && ownedTitles.length > 0
          ? `用户目前已收录该艺人的部分专辑：${ownedTitles.join("、")}。请确保核心专辑列表包含这些作品（保持准确的官方标准英文/原版专辑名称以便前端匹配），并补全该艺人其他具代表性的录音室专辑或经典现场专辑。`
          : "";

      const promptText = [
        hasCover
          ? "请仔细观察这张唱片/黑胶封面图片，识别出封面对应的个人音乐人或乐队名称（若同时给出参考名称可一并核对），然后为黑胶唱片收藏家撰写该音乐人/乐队的完整中文档案资料。"
          : `请为黑胶唱片收藏家撰写关于音乐人/乐队「${cleanedName}」的中文档案资料。`,
        cleanedName && hasCover ? `参考名称：${cleanedName}` : "",
        "需要包含以下内容：",
        "1. 基本生卒信息：birthDate（个人音乐人填准确出生日期，如 1926年5月26日；乐队填成立日期/年份，如 1960年成立）与 deathDate（已故音乐人填逝世日期，如 1991年9月28日；仍在世填“在世”；已解散乐队填解散年份，仍活跃填“活跃中”）。",
        "2. 生平故事与音乐经历：分段撰写其成长背景、音乐启蒙、风格演变与历史地位（内容真实扎实、富有温度），并列出 4 到 6 个关键生涯里程碑时间节点（milestones）。",
        "3. 完整核心专辑 Checklist（discography）：按发行年份从早到晚列出该艺人最核心的 8 到 18 张代表性专辑（以官方录音室专辑为主，可含极具代表性的经典现场专辑，每张标明准确原版专辑名、年份、类型及一句中文听点简评）。",
        ownedHint,
      ]
        .filter(Boolean)
        .join("\n");

      const parts: AiPartInput[] = [];
      if (hasCover && coverImage) {
        const [header, b64] = coverImage.split(",");
        const mimeMatch = header.match(/data:([^;]+);/);
        if (b64) {
          parts.push({
            inlineData: {
              mimeType: mimeMatch?.[1] || "image/jpeg",
              data: b64,
            },
          });
        }
      }
      parts.push({ text: promptText });

      let validProfile: Record<string, unknown> | null = null;
      let lastValidationError = "档案内容生成不完整，请点击刷新重试。";

      for (let attempt = 1; attempt <= 2; attempt++) {
        let parsed: Record<string, unknown>;
        try {
          if (ext) {
            parsed = await callExternalAiForJson<Record<string, unknown>>(ext, {
              systemInstruction:
                "你是专业音乐史档案编辑。必须严格输出合法纯 JSON 对象，严禁输出 markdown 代码块或省略号。",
              parts,
              schemaExample:
                '{"name":"艺人标准名","origin":"国籍与身份","birthDate":"出生/成立日期","deathDate":"逝世/在世/活跃中","primaryGenres":["Jazz"],"biography":["段落1","段落2"],"milestones":[{"year":"1959","title":"标题","description":"经历"}],"discography":[{"title":"专辑名","year":"1959","type":"录音室专辑","description":"亮点"}]}',
            });
          } else {
            const response = await generateContentWithRetry(ai!, {
              model: getRequestGeminiModel(req),
              contents: { parts },
              config: {
                systemInstruction:
                  "你是专业音乐史档案编辑。必须严格输出符合 responseSchema 的纯 JSON。严禁在 JSON 字符串中输出任何思考过程、WAIT、Do NOT、markdown 代码块（```）或省略号（...）。即使艺人较为小众，也请据实撰写至少 2 段清晰完整的中文生平介绍与已知代表作。",
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                responseMimeType: "application/json",
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING, description: "艺人标准名称，不要包含多余说明" },
                    origin: {
                      type: Type.STRING,
                      description: "国籍/出身地与活跃年代，例如：美国 · 爵士乐手",
                    },
                    birthDate: {
                      type: Type.STRING,
                      description: "出生日期（如 1926年5月26日）或乐队成立年份（如 1960年成立）",
                    },
                    deathDate: {
                      type: Type.STRING,
                      description: "死亡日期（如 1991年9月28日）、在世、或乐队解散年份/活跃中",
                    },
                    primaryGenres: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: "主要音乐流派列表",
                    },
                    biography: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: "2到4段完整中文生平故事与音乐风格演变叙述",
                    },
                    milestones: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          year: { type: Type.STRING, description: "年份或时期" },
                          title: { type: Type.STRING, description: "事件标题" },
                          description: { type: Type.STRING, description: "简短中文经历描述" },
                        },
                        required: ["year", "title", "description"],
                      },
                      description: "3到6个生涯关键经历节点",
                    },
                    discography: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          title: { type: Type.STRING, description: "专辑或唱片名称" },
                          year: { type: Type.STRING, description: "发行年份" },
                          type: {
                            type: Type.STRING,
                            description: "专辑类型：录音室专辑、现场专辑 或 经典精选",
                          },
                          description: {
                            type: Type.STRING,
                            description: "一句中文专辑亮点与收碟理由",
                          },
                        },
                        required: ["title", "year", "type", "description"],
                      },
                      description: "按发行年份升序排列的核心唱片清单",
                    },
                  },
                  required: [
                    "name",
                    "origin",
                    "birthDate",
                    "deathDate",
                    "primaryGenres",
                    "biography",
                    "milestones",
                    "discography",
                  ],
                },
              },
            });
            parsed = parseModelJson<Record<string, unknown>>(response.text);
          }
          const bio = Array.isArray(parsed.biography)
            ? parsed.biography.filter((p) => typeof p === "string" && p.trim().length > 0)
            : [];
          const discography = Array.isArray(parsed.discography)
            ? parsed.discography.filter(
                (d): d is Record<string, unknown> =>
                  Boolean(d) &&
                  typeof d === "object" &&
                  typeof (d as Record<string, unknown>).title === "string" &&
                  !hasCorruptedText((d as Record<string, unknown>).title)
              )
            : [];
          const hasInvalidFields =
            !parsed.name ||
            hasCorruptedText(parsed.name) ||
            hasCorruptedText(parsed.origin) ||
            bio.length === 0 ||
            discography.length === 0 ||
            bio.some((p) => hasCorruptedText(p));

          if (!hasInvalidFields) {
            validProfile = {
              ...parsed,
              biography: bio,
              discography,
              origin: parsed.origin === "..." ? "" : parsed.origin,
            };
            break;
          }
          lastValidationError = "艺术家档案返回异常内容，已拦截损坏结果，请重试。";
        } catch {
          lastValidationError = "艺术家档案解析失败，请点击重试。";
        }
      }

      if (!validProfile) {
        res.status(502).json({ error: lastValidationError });
        return;
      }

      res.json(validProfile);
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 2.5 通过封面或系列名称识别 Various Artists 合辑系列并生成全系列收录表格
  app.post("/api/series/profile", async (req: Request, res: Response) => {
    try {
      const { seriesName, albumTitle, coverImage, ownedTitles } = req.body as {
        seriesName?: string;
        albumTitle?: string;
        coverImage?: string;
        ownedTitles?: string[];
      };

      const queryName = (seriesName || albumTitle || "").trim();
      if (!queryName && !coverImage) {
        res.status(400).json({ error: "请提供系列名称、专辑名或封面图片。" });
        return;
      }

      const ext = getExternalAiConfig(req);
      const ai = ext ? null : getGeminiClient(req);
      const ownedHint =
        Array.isArray(ownedTitles) && ownedTitles.length > 0
          ? `用户当前已收录该系列中的以下唱片：${ownedTitles.join("、")}。请在列表中使用准确官方原版名称以便自动勾选匹配。`
          : "";

      const promptText = [
        "你是一位资深黑胶唱片档案管理员，擅长梳理 Various Artists 合辑系列与厂牌企划黑胶套装。",
        coverImage
          ? "请仔细观察这张合辑黑胶封面图片，结合参考名称，先判断它属于哪一个黑胶合辑系列（Series），然后梳理出该系列的完整发行卷目列表，方便藏家按表格逐张集齐。"
          : `请为黑胶藏家整理合辑系列「${queryName}」的档案资料与完整发行卷目列表，方便按表格逐张收集。`,
        queryName ? `系列/专辑参考名称：${queryName}` : "",
        ownedHint,
        "要求：",
        "1. seriesName 填写干净准确的系列总名称（去掉 Vol.1 等单个分卷号）。",
        "2. overview 写 2 到 3 段中文介绍，讲述该系列的策划背景、选曲美学、封面视觉特点与收藏价值。",
        "3. volumes 按发行顺序/卷号列出该系列全部核心发行（通常 3 到 25 卷），每项包含 volumeNumber（如 Vol. 1 / 2019 / No.01）、title（完整官方专辑名）、year（发行年份）、subtitle（编选人/副标题/主题，无则填常规说明）、highlights（一句中文亮点）。",
      ]
        .filter(Boolean)
        .join("\n");

      const parts: AiPartInput[] = [];
      if (coverImage && typeof coverImage === "string" && coverImage.startsWith("data:image")) {
        const [header, b64] = coverImage.split(",");
        const mimeMatch = header.match(/data:([^;]+);/);
        if (b64) {
          parts.push({
            inlineData: {
              mimeType: mimeMatch?.[1] || "image/jpeg",
              data: b64,
            },
          });
        }
      }
      parts.push({ text: promptText });

      let validSeries: Record<string, unknown> | null = null;
      let lastError = "系列档案生成不完整，请重试。";

      for (let attempt = 1; attempt <= 2; attempt++) {
        let parsed: Record<string, unknown>;
        try {
          if (ext) {
            parsed = await callExternalAiForJson<Record<string, unknown>>(ext, {
              systemInstruction:
                "你是专业黑胶合辑系列档案编辑。严格输出合法纯 JSON，禁止输出思考过程或 markdown 代码块。",
              parts,
              schemaExample:
                '{"seriesName":"系列总名","curatorOrLabel":"厂牌","eraAndStyle":"年代与风格","overview":["介绍1","介绍2"],"volumes":[{"volumeNumber":"Vol. 1","title":"专辑名","year":"2018","subtitle":"副标题","highlights":"亮点"}]}',
            });
          } else {
            const response = await generateContentWithRetry(ai!, {
              model: getRequestGeminiModel(req),
              contents: { parts },
              config: {
                systemInstruction:
                  "你是专业黑胶合辑系列档案编辑。严格按照 responseSchema 输出合法 JSON，禁止输出思考过程、WAIT、Do NOT 或 markdown 代码块。",
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                responseMimeType: "application/json",
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    seriesName: { type: Type.STRING, description: "合辑系列总名称" },
                    curatorOrLabel: {
                      type: Type.STRING,
                      description: "发行厂牌或策划机构，如 Light in the Attic / Late Night Tales",
                    },
                    eraAndStyle: {
                      type: Type.STRING,
                      description: "涵盖年代与核心音乐风格，如 1976–1986 · Japanese City Pop",
                    },
                    overview: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: "2到3段中文系列背景与收藏价值介绍",
                    },
                    volumes: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          volumeNumber: {
                            type: Type.STRING,
                            description: "卷号或编号，如 Vol. 1、Part 2、2018版",
                          },
                          title: { type: Type.STRING, description: "该卷完整官方专辑名称" },
                          year: { type: Type.STRING, description: "发行年份" },
                          subtitle: {
                            type: Type.STRING,
                            description: "编选人（如 DJ/策展人）或分卷副标题",
                          },
                          highlights: {
                            type: Type.STRING,
                            description: "一句中文选曲亮点或收录价值说明",
                          },
                        },
                        required: ["volumeNumber", "title", "year", "subtitle", "highlights"],
                      },
                      description: "按顺序排列的该系列完整发行清单",
                    },
                  },
                  required: ["seriesName", "curatorOrLabel", "eraAndStyle", "overview", "volumes"],
                },
              },
            });
            parsed = parseModelJson<Record<string, unknown>>(response.text);
          }
          const overview = Array.isArray(parsed.overview)
            ? parsed.overview.filter((p) => typeof p === "string" && p.trim().length > 0)
            : [];
          const volumes = Array.isArray(parsed.volumes)
            ? parsed.volumes.filter(
                (v): v is Record<string, unknown> =>
                  Boolean(v) &&
                  typeof v === "object" &&
                  typeof (v as Record<string, unknown>).title === "string" &&
                  !hasCorruptedText((v as Record<string, unknown>).title)
              )
            : [];

          const invalid =
            !parsed.seriesName ||
            hasCorruptedText(parsed.seriesName) ||
            overview.length === 0 ||
            volumes.length === 0 ||
            overview.some((p) => hasCorruptedText(p));

          if (!invalid) {
            validSeries = {
              ...parsed,
              overview,
              volumes,
            };
            break;
          }
          lastError = "系列清单返回异常内容，请重试。";
        } catch {
          lastError = "系列清单解析失败，请重试。";
        }
      }

      if (!validSeries) {
        res.status(502).json({ error: lastError });
        return;
      }

      res.json(validSeries);
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 3. 基于聆听记录与藏品风格推荐类似的新专辑
  app.post("/api/vinyl/recommend", async (req: Request, res: Response) => {
    try {
      const { collection, wishlistTitles } = req.body as {
        collection?: Array<{
          title: string;
          artist: string;
          year: string;
          genre: string;
          playCount: number;
          moodTags?: string[];
        }>;
        wishlistTitles?: string[];
      };

      if (!Array.isArray(collection) || collection.length === 0) {
        res.status(400).json({ error: "请先在藏品库中收录至少一张黑胶唱片。" });
        return;
      }

      const sorted = [...collection].sort((a, b) => (b.playCount || 0) - (a.playCount || 0));
      const collectionSummary = sorted
        .slice(0, 25)
        .map(
          (item) =>
            `- 《${item.title}》 / ${item.artist} (${item.year || "未知年份"}, ${item.genre}, 已聆听 ${item.playCount} 次${item.moodTags?.length ? `, 标签: ${item.moodTags.join("、")}` : ""})`
        )
        .join("\n");

      const excludeList = Array.from(
        new Set([
          ...collection.map((c) => `${c.title} - ${c.artist}`),
          ...(Array.isArray(wishlistTitles) ? wishlistTitles : []),
        ])
      ).slice(0, 120);

      const ext = getExternalAiConfig(req);
      const ai = ext ? null : getGeminiClient(req);

      const promptText = [
        "你是一位懂品味的独立唱片店选碟顾问。请根据以下用户的黑胶藏品及聆听次数权重，为他推荐 5 张风格相近或精神共鸣、且具有黑胶收藏价值的真实专辑。",
        "优先参考「聆听次数较高」的唱片来把握用户当前最喜欢的听觉气质。",
        "绝对不要推荐以下已经拥有或已在想收清单中的专辑：",
        excludeList.join("；"),
        "",
        "用户当前藏品与聆听记录：",
        collectionSummary,
      ].join("\n");

      let parsed: Record<string, unknown>;
      if (ext) {
        parsed = await callExternalAiForJson<Record<string, unknown>>(ext, {
          systemInstruction:
            "你是黑胶唱片选碟顾问。严格输出合法纯 JSON，禁止输出思考过程或 markdown 代码块。",
          parts: [{ text: promptText }],
          schemaExample:
            '{"tasteInsight":"2句品味总结","recommendations":[{"title":"专辑名","artist":"艺人","year":"1978","genre":"Jazz","label":"厂牌","inspiredBy":"与《...》相似","reason":"推荐理由","keyTracks":["曲目1","曲目2"]}]}',
        });
      } else {
        const response = await generateContentWithRetry(ai!, {
          model: getRequestGeminiModel(req),
          contents: promptText,
          config: {
            systemInstruction:
              "你是黑胶唱片选碟顾问。严格按照 responseSchema 输出合法 JSON，禁止输出思考过程、WAIT 或 markdown 代码块。",
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                tasteInsight: {
                  type: Type.STRING,
                  description: "用2句话用中文总结用户当前的听歌品味与声音偏好画像",
                },
                recommendations: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING, description: "推荐专辑名称" },
                      artist: { type: Type.STRING, description: "艺术家" },
                      year: { type: Type.STRING, description: "发行年份" },
                      genre: { type: Type.STRING, description: "流派" },
                      label: { type: Type.STRING, description: "唱片厂牌" },
                      inspiredBy: {
                        type: Type.STRING,
                        description: "关联到用户听过的哪张高播放专辑（如：与你常听的《...》相似）",
                      },
                      reason: {
                        type: Type.STRING,
                        description: "2句左右中文推荐理由，说明声音质感、编曲或氛围共鸣点",
                      },
                      keyTracks: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                        description: "2到3首推荐试听曲目",
                      },
                    },
                    required: [
                      "title",
                      "artist",
                      "year",
                      "genre",
                      "label",
                      "inspiredBy",
                      "reason",
                      "keyTracks",
                    ],
                  },
                },
              },
              required: ["tasteInsight", "recommendations"],
            },
          },
        });

        parsed = parseModelJson<Record<string, unknown>>(response.text);
      }
      if (!Array.isArray(parsed.recommendations) || parsed.recommendations.length === 0) {
        res.status(502).json({ error: "AI 未返回有效的推荐专辑列表，请点击重试。" });
        return;
      }
      res.json(parsed);
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 3b. 天时地利氛围随机点碟（后台静默整合天气/位置/时间/节气/节假日，随机选出一张并隐藏推荐方法）
  app.post("/api/vinyl/ambient-pick", async (req: Request, res: Response) => {
    try {
      const { collection, excludeIds, coords, clientContext } = req.body as {
        collection?: Array<{
          id: string;
          title: string;
          artist: string;
          year?: string;
          genre?: string;
          moodTags?: string[];
          playCount?: number;
          lastPlayedAt?: number | null;
        }>;
        excludeIds?: string[];
        coords?: { lat?: number; lon?: number } | null;
        clientContext?: {
          localTime?: string;
          weekday?: string;
          timeOfDay?: string;
          solarTerm?: string;
          holiday?: string;
          timezone?: string;
        };
      };

      if (!Array.isArray(collection) || collection.length === 0) {
        res.status(400).json({ error: "请先在藏品库中收录至少一张黑胶唱片。" });
        return;
      }

      const excludeSet = new Set(Array.isArray(excludeIds) ? excludeIds : []);
      let candidates = collection.filter((item) => !excludeSet.has(item.id));
      if (candidates.length === 0) {
        candidates = [...collection];
      }

      // Shuffle candidates for true randomness before passing a window to AI
      const shuffled = [...candidates];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      const windowList = shuffled.slice(0, 36);

      // Silent geolocation & weather enrichment (best-effort, non-blocking)
      let lat = typeof coords?.lat === "number" ? coords.lat : NaN;
      let lon = typeof coords?.lon === "number" ? coords.lon : NaN;
      let cityLabel = "";

      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lon) ||
        lat < -90 ||
        lat > 90 ||
        lon < -180 ||
        lon > 180
      ) {
        try {
          const forwarded = (req.header("x-forwarded-for") || "").split(",")[0].trim();
          const rawIp = forwarded || req.ip || "";
          const isPrivateIp =
            !rawIp ||
            rawIp === "::1" ||
            rawIp.startsWith("127.") ||
            rawIp.startsWith("10.") ||
            rawIp.startsWith("192.168.") ||
            rawIp.startsWith("::ffff:127.");
          const ipLookupUrl = isPrivateIp
            ? "https://ipwho.is/"
            : `https://ipwho.is/${encodeURIComponent(rawIp.replace(/^::ffff:/, ""))}`;
          const ipRes = await fetch(ipLookupUrl, { signal: AbortSignal.timeout(2200) });
          if (ipRes.ok) {
            const ipData = (await ipRes.json()) as {
              success?: boolean;
              city?: string;
              region?: string;
              country?: string;
              latitude?: number;
              longitude?: number;
            };
            if (ipData.success !== false && typeof ipData.latitude === "number" && typeof ipData.longitude === "number") {
              lat = ipData.latitude;
              lon = ipData.longitude;
              cityLabel = [ipData.city, ipData.region, ipData.country].filter(Boolean).slice(0, 2).join(" ");
            }
          }
        } catch {
          // Ignore silent IP lookup errors
        }
      } else {
        try {
          const geoRes = await fetch(
            `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=zh`,
            { signal: AbortSignal.timeout(2000) }
          );
          if (geoRes.ok) {
            const geoData = (await geoRes.json()) as {
              city?: string;
              locality?: string;
              principalSubdivision?: string;
            };
            cityLabel = [geoData.city || geoData.locality, geoData.principalSubdivision]
              .filter(Boolean)
              .slice(0, 2)
              .join(" ");
          }
        } catch {
          // Ignore reverse-geocode failure
        }
      }

      let weatherSummary = "未知天气";
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        try {
          const wRes = await fetch(
            `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,is_day&timezone=auto`,
            { signal: AbortSignal.timeout(2500) }
          );
          if (wRes.ok) {
            const wData = (await wRes.json()) as {
              current?: { temperature_2m?: number; weather_code?: number; is_day?: number };
            };
            const code = wData.current?.weather_code;
            const temp = wData.current?.temperature_2m;
            const codeMap = (c?: number) => {
              if (c === undefined) return "气象平稳";
              if (c === 0) return "晴朗";
              if (c <= 2) return "少云";
              if (c === 3) return "阴天";
              if (c === 45 || c === 48) return "有雾";
              if (c >= 51 && c <= 57) return "细雨微蒙";
              if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return "雨天";
              if ((c >= 71 && c <= 77) || c === 85 || c === 86) return "降雪";
              if (c >= 95) return "雷阵雨";
              return "微风多云";
            };
            const tempText = typeof temp === "number" ? `${Math.round(temp)}°C` : "";
            weatherSummary = [codeMap(code), tempText].filter(Boolean).join(" · ");
          }
        } catch {
          // Ignore silent weather failure
        }
      }

      const ext = getExternalAiConfig(req);
      const ai = ext ? null : getGeminiClient(req);

      const candidateLines = windowList
        .map(
          (item) =>
            `- id="${item.id}" | 《${item.title}》 / ${item.artist} (${item.year || "未知"}, ${item.genre || "未分类"}, 已听${item.playCount || 0}次${item.moodTags?.length ? `, 标签:${item.moodTags.slice(0, 4).join("/")}` : ""})`
        )
        .join("\n");

      const ctx = clientContext || {};
      const randomNonce = Math.floor(Math.random() * 10000);
      const promptText = [
        "请作为私人黑胶唱盘主理人，结合下方静默采集的此时此刻环境线索，从用户的真实藏品池中【带一点随缘与随机感地】挑出 1 张最适合当下播放的黑胶唱片。",
        `随机种子 #${randomNonce}：请避免每次只选播放次数最高的唱片，多兼顾氛围契合度与被冷落的好碟。`,
        "",
        "【此时环境线索（仅供你内部把握氛围，禁止直接复述规则）】",
        `- 当地时间：${ctx.localTime || "未知"} (${ctx.weekday || ""} · ${ctx.timeOfDay || ""})`,
        `- 时区：${ctx.timezone || "未知"}`,
        `- 节气与节假日：${ctx.solarTerm || ""} / ${ctx.holiday || ""}`,
        `- 所在城市参考：${cityLabel || "未知区域"}`,
        `- 实时天气：${weatherSummary}`,
        "",
        "【藏品候选池】",
        candidateLines,
        "",
        "输出要求：",
        "1. selectedId 必须严格等于上述某一行的 id 字符串。",
        "2. blurb 用 2~3 句细腻有画面感的中文短评（65~120字），结合音乐质感营造此刻落针听唱片的氛围；绝对不要提及“算法、系统根据天气/定位/节气推荐、气温数字、经纬度”或解释选碟逻辑。",
      ].join("\n");

      let parsed: { selectedId?: string; blurb?: string };
      if (ext) {
        parsed = await callExternalAiForJson<{ selectedId?: string; blurb?: string }>(ext, {
          systemInstruction:
            "你是黑胶私人选碟主理人。严格输出合法纯 JSON，禁止输出思考过程或 markdown 代码块。",
          parts: [{ text: promptText }],
          schemaExample: '{"selectedId":"候选列表里的id","blurb":"夜色渐沉时最适合把唱针轻轻落在这张唱片上。温润的模拟声底与舒缓律动会慢慢铺满房间，让时间在三十三又三分之一转的旋转里静下来。"}',
        });
      } else {
        const response = await generateContentWithRetry(ai!, {
          model: getRequestGeminiModel(req),
          contents: promptText,
          config: {
            systemInstruction:
              "你是黑胶私人选碟主理人。严格按照 responseSchema 输出合法 JSON，禁止输出思考过程或代码块。",
            temperature: 0.9,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                selectedId: {
                  type: Type.STRING,
                  description: "必须严格等于候选列表中的某一个 id",
                },
                blurb: {
                  type: Type.STRING,
                  description: "65到120字的2到3句中文氛围与听感描述，不透露天气参数、定位或推荐方法",
                },
              },
              required: ["selectedId", "blurb"],
            },
          },
        });
        parsed = parseModelJson<{ selectedId?: string; blurb?: string }>(response.text);
      }

      const matched =
        windowList.find((c) => c.id === parsed.selectedId) ||
        candidates.find((c) => c.id === parsed.selectedId) ||
        windowList[0];

      const cleanBlurb =
        typeof parsed.blurb === "string" && parsed.blurb.trim()
          ? parsed.blurb.trim()
          : "此刻正好适合给转盘落针，听一段不赶时间的音乐。";

      res.json({
        selectedId: matched.id,
        blurb: cleanBlurb,
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 4. 专辑站内检索摘要（结合 iTunes + MusicBrainz 真实检索线索与 AI 整理概览）
  app.post("/api/vinyl/search-summary", async (req: Request, res: Response) => {
    try {
      const { title, artist, year, label, genre } = req.body as {
        title?: string;
        artist?: string;
        year?: string;
        label?: string;
        genre?: string;
      };
      if (!title || !title.trim()) {
        res.status(400).json({ error: "请先提供专辑名称。" });
        return;
      }

      const cleanTitle = title.trim();
      const cleanArtist = (artist || "").trim();
      const searchQuery = [cleanTitle, cleanArtist].filter(Boolean).join(" ").trim();
      const encoded = encodeURIComponent(searchQuery);
      const sources = [
        {
          name: "Apple Music",
          url: `https://music.apple.com/search?term=${encoded}`,
        },
        {
          name: "Google 搜索",
          url: `https://www.google.com/search?q=${encodeURIComponent(`${searchQuery} vinyl album`)}`,
        },
      ];

      // Fetch real public catalog hits quickly for grounding context
      let itunesHint = "";
      try {
        const itRes = await fetch(
          `https://itunes.apple.com/search?${new URLSearchParams({
            term: searchQuery,
            entity: "album",
            limit: "3",
          }).toString()}`,
          { signal: AbortSignal.timeout(3500) }
        );
        if (itRes.ok) {
          const itJson = (await itRes.json()) as {
            results?: Array<{
              collectionName?: string;
              artistName?: string;
              releaseDate?: string;
              primaryGenreName?: string;
              trackCount?: number;
              collectionViewUrl?: string;
            }>;
          };
          const first = itJson.results?.[0];
          if (first) {
            if (first.collectionViewUrl) {
              sources[0].url = first.collectionViewUrl;
            }
            itunesHint = `Apple Music 收录线索：《${first.collectionName || cleanTitle}》 / ${first.artistName || cleanArtist}，发行日 ${first.releaseDate ? first.releaseDate.slice(0, 10) : year || "未知"}，流派 ${first.primaryGenreName || genre || "未知"}，共 ${first.trackCount || "若干"} 首。`;
          }
        }
      } catch {
        // Ignore network timeout on auxiliary catalog lookup
      }

      const promptText = [
        `请为黑胶藏家整理专辑《${cleanTitle}》（艺人：${cleanArtist || "未知"}${year ? `，年份：${year}` : ""}${label ? `，厂牌：${label}` : ""}${genre ? `，流派：${genre}` : ""}）的「全网检索综合摘要」。`,
        itunesHint,
        "要求用简洁精准的中文输出以下 4 个字段（纯 JSON）：",
        "1. headline: 一句话专辑核心定位（15~28字）。",
        "2. overview: 2~3句发行背景、制作阵容或音乐风格历史评价（尽量具体真实，不确定处如实标注）。",
        "3. pressingNotes: 1~2句黑胶压制版本、声音质感或收藏看点。",
        "4. listeningGuide: 1句适合搭配的聆听氛围、切入曲目或听感提示。",
      ]
        .filter(Boolean)
        .join("\n");

      const ext = getExternalAiConfig(req);
      let parsed: Record<string, unknown>;
      if (ext) {
        parsed = await callExternalAiForJson<Record<string, unknown>>(ext, {
          systemInstruction:
            "你是黑胶唱片百科与检索编辑。严格输出合法纯 JSON，禁止输出 markdown 代码块。",
          parts: [{ text: promptText }],
          schemaExample:
            '{"headline":"一句话定位","overview":"2到3句发行背景","pressingNotes":"压片与音质特点","listeningGuide":"聆听建议"}',
        });
      } else {
        const ai = getGeminiClient(req);
        const response = await generateContentWithRetry(ai, {
          model: getRequestGeminiModel(req),
          contents: promptText,
          config: {
            systemInstruction:
              "你是黑胶唱片百科与检索编辑。严格按照 responseSchema 输出合法 JSON，禁止输出思考过程或 markdown 代码块。",
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                headline: { type: Type.STRING },
                overview: { type: Type.STRING },
                pressingNotes: { type: Type.STRING },
                listeningGuide: { type: Type.STRING },
              },
              required: ["headline", "overview", "pressingNotes", "listeningGuide"],
            },
          },
        });
        parsed = parseModelJson<Record<string, unknown>>(response.text);
      }

      res.json({
        headline: String(parsed.headline || `${cleanTitle} 专辑概览`),
        overview: String(parsed.overview || ""),
        pressingNotes: String(parsed.pressingNotes || ""),
        listeningGuide: String(parsed.listeningGuide || ""),
        searchQuery,
        sources,
        generatedAt: Date.now(),
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const hmrDisabled = process.env.DISABLE_HMR === "true";
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        port: PORT,
        hmr: hmrDisabled ? false : { server: httpServer },
        ws: { server: httpServer },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("/{*splat}", (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`GrooveLog server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
