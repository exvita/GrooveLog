import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import dotenv from "dotenv";
import express from "express";
import type { Request, Response } from "express";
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
const RECOMMEND_MODEL_ID = "gemini-4-hydrogen";

function getRequestApiKey(req?: Request): string {
  const headerKey = req?.header("x-gemini-api-key")?.trim();
  return headerKey || process.env.GEMINI_API_KEY || "";
}

function getGeminiClient(reqOrKey?: Request | string): GoogleGenAI {
  const apiKey =
    typeof reqOrKey === "string"
      ? reqOrKey.trim() || process.env.GEMINI_API_KEY || ""
      : getRequestApiKey(reqOrKey);
  if (!apiKey) {
    throw new Error(
      "未配置 GEMINI_API_KEY：请点击页面顶部「本地备份」旁的「API 接口」填入你自己的 Gemini API Key，或联系站长在服务端配置。"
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

async function generateContentWithRetry(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI["models"]["generateContent"]>[0],
  maxAttempts = 3
) {
  let lastError: unknown;
  let usingFallback = false;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const activeParams = usingFallback
      ? {
          ...params,
          model: FALLBACK_MODEL_ID,
          config: params.config
            ? (({ thinkingConfig: _tc, ...rest }) => rest)(params.config)
            : undefined,
        }
      : params;

    try {
      return await ai.models.generateContent(activeParams);
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);

      if (isQuotaOrRateLimitError(msg) && !usingFallback && params.model !== FALLBACK_MODEL_ID) {
        usingFallback = true;
        await new Promise((resolve) => setTimeout(resolve, 1200));
        continue;
      }

      const retryable = isTransientNetworkOrLoadError(msg) || isQuotaOrRateLimitError(msg);
      if (!retryable || attempt === maxAttempts) {
        throw err;
      }

      const delayMs = isQuotaOrRateLimitError(msg) ? 2200 * attempt : 900 * attempt;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

function parseModelJson<T>(rawText: string | undefined): T {
  const cleaned = (rawText ?? "{}")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  return JSON.parse(cleaned) as T;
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

interface CoverSearchInput {
  title: string;
  artist?: string;
  year?: string;
  isCompilation?: boolean;
  seriesName?: string;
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

async function searchMusicBrainzCovers(
  input: CoverSearchInput
): Promise<CoverCandidate[]> {
  const cleanTitle = cleanSearchTerm(input.title) || input.title;
  const cleanArtist = isVariousArtistsQuery(input.artist)
    ? ""
    : cleanSearchTerm(input.artist);
  const queryText = [cleanTitle, cleanArtist].filter(Boolean).join(" ").trim();
  if (!queryText) return [];

  try {
    const params = new URLSearchParams({
      query: queryText,
      fmt: "json",
      limit: "6",
    });
    const res = await fetch(
      `https://musicbrainz.org/ws/2/release/?${params.toString()}`,
      {
        signal: AbortSignal.timeout(3500),
        headers: {
          "User-Agent": "GrooveLog/1.0 (https://groovelog.local)",
        },
      }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      releases?: Array<{
        id?: string;
        title?: string;
        date?: string;
        "artist-credit"?: Array<{ name?: string }>;
      }>;
    };

    const allowCross = Boolean(input.referenceImage);
    const matches: Array<{ id: string; title: string; artist: string; score: number }> = [];
    for (const rel of data.releases || []) {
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
      if (score >= 60) {
        matches.push({ id: rel.id, title: rel.title, artist: artistName, score });
      }
    }

    const verified = await Promise.all(
      matches.slice(0, 3).map(async (m) => {
        try {
          const previewUrl = `https://coverartarchive.org/release/${m.id}/front-250`;
          const hdUrl = `https://coverartarchive.org/release/${m.id}/front-1200`;
          const head = await fetch(previewUrl, {
            method: "HEAD",
            redirect: "follow",
            signal: AbortSignal.timeout(3500),
          });
          if (!head.ok) return null;
          return {
            previewUrl: head.url || previewUrl,
            hdUrl,
            score: m.score,
            source: "Cover Art Archive",
            title: m.title,
            artist: m.artist,
          } satisfies CoverCandidate;
        } catch {
          return null;
        }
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
  apiKeyOverride?: string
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
    const ai = getGeminiClient(apiKeyOverride);
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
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

    const parsed = parseModelJson<{ matchedIndex?: number; reason?: string }>(response.text);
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
  apiKeyOverride?: string
): Promise<OfficialCoverResult> {
  if (!input.title?.trim()) {
    return { coverImage: "", coverUrl: "", source: "", visualVerified: false };
  }

  const hasCJK = /[\u3040-\u30ff\u4e00-\u9fff]/.test(
    `${input.title} ${input.artist || ""}`
  );

  const [usItunes, jpItunes, gbItunes, deezer] = await Promise.all([
    searchItunesCovers(input, "US"),
    hasCJK ? searchItunesCovers(input, "JP") : Promise.resolve([]),
    searchItunesCovers(input, "GB"),
    searchDeezerCovers(input),
  ]);

  const dedupMap = new Map<string, CoverCandidate>();
  for (const cand of [...usItunes, ...jpItunes, ...gbItunes, ...deezer]) {
    const existing = dedupMap.get(cand.hdUrl);
    if (!existing || cand.score > existing.score) {
      dedupMap.set(cand.hdUrl, cand);
    }
  }

  let pool = Array.from(dedupMap.values()).sort((a, b) => b.score - a.score);

  // Also check MusicBrainz vinyl releases if pool is small or user provided reference photo
  if (pool.length < 3 || input.referenceImage) {
    const mbCandidates = await searchMusicBrainzCovers(input);
    for (const cand of mbCandidates) {
      if (!dedupMap.has(cand.hdUrl)) {
        dedupMap.set(cand.hdUrl, cand);
      }
    }
    pool = Array.from(dedupMap.values()).sort((a, b) => b.score - a.score);
  }

  if (pool.length === 0) {
    return {
      coverImage: "",
      coverUrl: "",
      source: "",
      visualVerified: false,
      rejectedReason: "未检索到匹配的官方专辑封面，已丢弃用户原图。",
    };
  }

  let chosen: CoverCandidate | null = null;
  let rejectedReason = "";
  let visualVerified = false;

  if (input.referenceImage?.data) {
    const check = await verifyVisualCoverMatch(
      input.referenceImage,
      pool.slice(0, 6),
      apiKeyOverride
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
      rejectedReason:
        rejectedReason || "未找到与您拍摄画面一致的高清官方封面，已拒绝使用同名或异版图片替代。",
    };
  }

  const hdDataUrl = await fetchImageAsDataUrl(chosen.hdUrl);
  const fallbackDataUrl = hdDataUrl ? "" : await fetchImageAsDataUrl(chosen.previewUrl);

  return {
    coverImage: hdDataUrl || fallbackDataUrl || chosen.hdUrl,
    coverUrl: chosen.hdUrl,
    source: chosen.source,
    visualVerified,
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

async function enrichAlbumMetadata(input: CoverSearchInput): Promise<{
  musicLinks: EnrichedMusicLinks;
  tracklist: EnrichedTrackItem[];
}> {
  if (!input.title?.trim()) {
    return { musicLinks: {}, tracklist: [] };
  }

  const cleanTitle = cleanSearchTerm(input.title) || input.title.trim();
  const cleanArtist = isVariousArtistsQuery(input.artist)
    ? ""
    : cleanSearchTerm(input.artist);
  const searchQuery = [cleanTitle, cleanArtist].filter(Boolean).join(" ").trim();

  const [itunesRes, neteaseRes, qqRes] = await Promise.all([
    enrichWithItunes(input),
    enrichWithNetease(input),
    enrichWithQQMusic(input, true),
  ]);

  let tracklist =
    itunesRes.tracklist.length > 0 ? itunesRes.tracklist : qqRes.tracklist;

  if (tracklist.length === 0) {
    tracklist = await enrichTracksWithDeezer(input);
  }

  const musicLinks: EnrichedMusicLinks = {
    appleMusic:
      itunesRes.appleMusic ||
      `https://music.apple.com/search?term=${encodeURIComponent(searchQuery)}`,
    netease:
      neteaseRes.netease ||
      `https://music.163.com/#/search/m/?s=${encodeURIComponent(searchQuery)}&type=10`,
    qqMusic:
      qqRes.qqMusic ||
      `https://y.qq.com/n/ryqq/search?w=${encodeURIComponent(searchQuery)}&t=album`,
  };

  return { musicLinks, tracklist };
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use((req: Request, res: Response, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Gemini-Api-Key");
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: "12mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // 0. 测试当前配置的 Gemini API Key 与接口连通性（不消耗模型配额）
  app.post("/api/config/test", async (req: Request, res: Response) => {
    try {
      const headerKey = req.header("x-gemini-api-key")?.trim() || "";
      const apiKey = headerKey || process.env.GEMINI_API_KEY || "";
      if (!apiKey) {
        res.status(400).json({
          ok: false,
          error: "尚未配置 Gemini API Key，请先填入你自己的 API Key。",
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

  // 1. 拍照 / 传图识别黑胶专辑封面
  app.post("/api/vinyl/identify", async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType, hint } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        hint?: string;
      };

      if (!imageBase64 || typeof imageBase64 !== "string") {
        res.status(400).json({ error: "请提供有效的专辑封面图片数据。" });
        return;
      }

      const cleanBase64 = imageBase64.includes(",")
        ? imageBase64.split(",")[1]
        : imageBase64;

      const ai = getGeminiClient(req);

      const promptText = [
        "你是一位资深黑胶唱片档案管理员与音乐史学者。",
        "请仔细观察这张黑胶唱片封面（或封底/唱片标签/条形码）照片，识别出该专辑的准确信息。",
        "如果图片上有外文专辑名或艺人名，title 和 artist 请保留最通用准确的原名（如果是中文唱片则用中文，英文或日文唱片可用原名并在必要时补充常用中文译名括号）。",
        "【特别注意合辑/系列唱片】：如果这是一张多位艺人合辑（Various Artists）、原声带系列或知名企划合辑（如 Pacific Breeze、Late Night Tales、Blue Note Trip、Café del Mar、Studio One、Now That's What I Call Music 等），请将 isCompilation 设为 true，artist 设为 \"Various Artists\"（或实际署名），并在 seriesName 中提取该合辑所属的系列总名称（去掉 Vol.1 / Part 2 等单卷编号）。如果不是系列合辑，isCompilation 设为 false，seriesName 留空字符串。",
        "genre 请使用简洁清晰的流派分类（例如：Jazz、Rock、City Pop、Classical、Electronic、Soul / R&B、Folk、Hip-Hop、Soundtrack 等）。",
        "如果封面较模糊无法100%确定，请给出最合理的判断并在 confidence 中标注 medium 或 low，在 summary 中说明依据。",
        hint ? `用户补充提示参考：${hint}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      const response = await generateContentWithRetry(ai, {
        model: MODEL_ID,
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

      const parsed = parseModelJson<Record<string, unknown>>(response.text);
      if (hasCorruptedText(parsed.title) || hasCorruptedText(parsed.artist)) {
        throw new Error("封面识别返回格式异常，请点击重试识别。");
      }

      const enrichInput: CoverSearchInput = {
        title: String(parsed.title || ""),
        artist: String(parsed.artist || ""),
        year: String(parsed.year || ""),
        isCompilation: Boolean(parsed.isCompilation),
        seriesName: String(parsed.seriesName || ""),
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
          reqKey
        ),
        enrichAlbumMetadata(enrichInput),
      ]);

      res.json({
        ...parsed,
        musicLinks: enriched.musicLinks,
        tracklist: enriched.tracklist,
        officialCoverImage: officialCover.coverImage,
        officialCoverUrl: officialCover.coverUrl,
        officialCoverSource: officialCover.source,
        officialCoverVisualVerified: officialCover.visualVerified,
        officialCoverRejectedReason: officialCover.rejectedReason || "",
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 1.5 根据专辑名称与艺术家在线匹配官方唱片封面（若有参考拍照图则强制视觉一致性校验）
  app.post("/api/vinyl/official-cover", async (req: Request, res: Response) => {
    try {
      const {
        title,
        artist,
        year,
        isCompilation,
        seriesName,
        referenceImageBase64,
        referenceMimeType,
      } = req.body as {
        title?: string;
        artist?: string;
        year?: string;
        isCompilation?: boolean;
        seriesName?: string;
        referenceImageBase64?: string;
        referenceMimeType?: string;
      };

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
          referenceImage: cleanRef
            ? { data: cleanRef, mimeType: referenceMimeType || "image/jpeg" }
            : undefined,
        },
        getRequestApiKey(req)
      );

      res.json(official);
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 1.6 匹配网易云音乐 / QQ音乐 / Apple Music 链接并获取完整专辑曲目单
  app.post("/api/vinyl/enrich", async (req: Request, res: Response) => {
    try {
      const { title, artist, year, isCompilation, seriesName } = req.body as {
        title?: string;
        artist?: string;
        year?: string;
        isCompilation?: boolean;
        seriesName?: string;
      };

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
      });

      res.json(enriched);
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 2. 获取艺术家生平故事、经历时间线与核心专辑 Checklist
  app.post("/api/artist/profile", async (req: Request, res: Response) => {
    try {
      const { artistName, ownedTitles } = req.body as {
        artistName?: string;
        ownedTitles?: string[];
      };

      if (!artistName || !artistName.trim()) {
        res.status(400).json({ error: "请提供艺术家名称。" });
        return;
      }

      const ai = getGeminiClient(req);
      const ownedHint =
        Array.isArray(ownedTitles) && ownedTitles.length > 0
          ? `用户目前已收录该艺人的部分专辑：${ownedTitles.join("、")}。请确保核心专辑列表包含这些作品（保持准确的官方标准英文/原版专辑名称以便前端匹配），并补全该艺人其他具代表性的录音室专辑或经典现场专辑。`
          : "";

      const promptText = [
        `请为黑胶唱片收藏家撰写关于音乐人/乐队「${artistName.trim()}」的中文档案资料。`,
        "需要包含以下内容：",
        "1. 基本生卒信息：birthDate（个人音乐人填准确出生日期，如 1926年5月26日；乐队填成立日期/年份，如 1960年成立）与 deathDate（已故音乐人填逝世日期，如 1991年9月28日；仍在世填“在世”；已解散乐队填解散年份，仍活跃填“活跃中”）。",
        "2. 生平故事与音乐经历：分段撰写其成长背景、音乐启蒙、风格演变与历史地位（内容真实扎实、富有温度），并列出 4 到 6 个关键生涯里程碑时间节点（milestones）。",
        "3. 完整核心专辑 Checklist（discography）：按发行年份从早到晚列出该艺人最核心的 8 到 18 张代表性专辑（以官方录音室专辑为主，可含极具代表性的经典现场专辑，每张标明准确原版专辑名、年份、类型及一句中文听点简评）。",
        ownedHint,
      ]
        .filter(Boolean)
        .join("\n");

      let validProfile: Record<string, unknown> | null = null;
      let lastValidationError = "档案内容生成不完整，请点击刷新重试。";

      for (let attempt = 1; attempt <= 2; attempt++) {
        const response = await generateContentWithRetry(ai, {
          model: MODEL_ID,
          contents: promptText,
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

        try {
          const parsed = parseModelJson<Record<string, unknown>>(response.text);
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

      const ai = getGeminiClient(req);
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

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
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
        const response = await generateContentWithRetry(ai, {
          model: MODEL_ID,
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

        try {
          const parsed = parseModelJson<Record<string, unknown>>(response.text);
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

      const excludeList = [
        ...collection.map((c) => `${c.title} - ${c.artist}`),
        ...(Array.isArray(wishlistTitles) ? wishlistTitles : []),
      ];

      const ai = getGeminiClient(req);

      const promptText = [
        "你是一位懂品味的独立唱片店选碟顾问。请根据以下用户的黑胶藏品及聆听次数权重，为他推荐 5 张风格相近或精神共鸣、且具有黑胶收藏价值的真实专辑。",
        "优先参考「聆听次数较高」的唱片来把握用户当前最喜欢的听觉气质。",
        "绝对不要推荐以下已经拥有或已在想收清单中的专辑：",
        excludeList.join("；"),
        "",
        "用户当前藏品与聆听记录：",
        collectionSummary,
      ].join("\n");

      const response = await generateContentWithRetry(ai, {
        model: RECOMMEND_MODEL_ID,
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

      const parsed = parseModelJson<Record<string, unknown>>(response.text);
      res.json(parsed);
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
