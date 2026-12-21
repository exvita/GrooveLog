const API_CONFIG_STORAGE_KEY = "groovelog_custom_api_config";
const SAFETY_IDENTIFIER_STORAGE_KEY = "groovelog_stable_safety_id";
let memoryFallbackSafetyId: string | null = null;

export type ApiProviderCategory = "gemini" | "domestic" | "overseas";

export type ApiWireProtocol = "gemini" | "openai_compatible" | "anthropic";

export interface ProviderPreset {
  id: string;
  category: ApiProviderCategory;
  name: string;
  protocol: ApiWireProtocol;
  defaultBaseUrl: string;
  defaultModel: string;
  supportsVision: boolean;
  note: string;
}

export const GEMINI_API_PRESETS: ProviderPreset[] = [
  {
    id: "gemini",
    category: "gemini",
    name: "Google Gemini（官方接口）",
    protocol: "gemini",
    defaultBaseUrl: "",
    defaultModel: "gemini-3.5-flash-lite",
    supportsVision: true,
    note: "支持封面拍照识图、视觉校验与全功能；Key 留空则使用站点默认服务端额度。",
  },
];

export const DOMESTIC_API_PRESETS: ProviderPreset[] = [
  {
    id: "zhipu",
    category: "domestic",
    name: "智谱清言（bigmodel.cn）",
    protocol: "openai_compatible",
    defaultBaseUrl: "https://open.bigmodel.cn/api/paas/v4",
    defaultModel: "glm-4v-plus",
    supportsVision: true,
    note: "识图推荐 glm-4v-plus / 免费 glm-4v-flash；纯文本推荐或摘要可用免费 glm-4-flash。",
  },
  {
    id: "qiniu",
    category: "domestic",
    name: "七牛云 AI（qiniu.com）",
    protocol: "openai_compatible",
    defaultBaseUrl: "https://api.qnaigc.com/v1",
    defaultModel: "deepseek-v3",
    supportsVision: false,
    note: "七牛云大模型广场（支持 deepseek-v3 / deepseek-r1 / Qwen 等；纯文本模型不支持封面识图）。",
  },
  {
    id: "doubao",
    category: "domestic",
    name: "豆包（字节火山方舟 Ark）",
    protocol: "openai_compatible",
    defaultBaseUrl: "https://ark.cn-beijing.volces.com/api/v3",
    defaultModel: "doubao-1.5-vision-pro-32k-250115",
    supportsVision: true,
    note: "支持文本与封面识图（也可填写个人推理接入点 ID ep-xxxx）。",
  },
  {
    id: "deepseek",
    category: "domestic",
    name: "DeepSeek（深度求索）",
    protocol: "openai_compatible",
    defaultBaseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
    supportsVision: false,
    note: "适合推荐、档案生成与摘要（纯文本接口，不支持照片识图）。",
  },
  {
    id: "qwen",
    category: "domestic",
    name: "通义千问（阿里云百炼 Qwen）",
    protocol: "openai_compatible",
    defaultBaseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    defaultModel: "qwen-vl-max-latest",
    supportsVision: true,
    note: "推荐 qwen-vl-max / qwen-vl-plus，兼顾封面识图与中文资料。",
  },
  {
    id: "kimi",
    category: "domestic",
    name: "Kimi（月之暗面 Moonshot）",
    protocol: "openai_compatible",
    defaultBaseUrl: "https://api.moonshot.cn/v1",
    defaultModel: "moonshot-v1-8k-vision-preview",
    supportsVision: true,
    note: "选择带 vision 的模型可同时用于封面识图。",
  },
];

export const OVERSEAS_API_PRESETS: ProviderPreset[] = [
  {
    id: "cerebras",
    category: "overseas",
    name: "Cerebras（cerebras.ai）",
    protocol: "openai_compatible",
    defaultBaseUrl: "https://api.cerebras.ai/v1",
    defaultModel: "gpt-oss-120b",
    supportsVision: false,
    note: "极速推理接口（默认文本模型 gpt-oss-120b；如需封面识图请填写 qwen-3.8-27b 等视觉模型）。",
  },
  {
    id: "kado",
    category: "overseas",
    name: "Kado（kado.so）",
    protocol: "openai_compatible",
    defaultBaseUrl: "https://api.kado.so/v1",
    defaultModel: "kado",
    supportsVision: true,
    note: "OpenAI 兼容网关（支持托管模型 kado 与 BYOK，自动附带稳定匿名 safety_identifier）。",
  },
  {
    id: "openai",
    category: "overseas",
    name: "OpenAI（GPT 系列）",
    protocol: "openai_compatible",
    defaultBaseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    supportsVision: true,
    note: "支持 GPT-4o / GPT-4.1 系列，文本与封面视觉识图均可使用。",
  },
  {
    id: "claude",
    category: "overseas",
    name: "Anthropic（Claude 系列）",
    protocol: "anthropic",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    defaultModel: "claude-sonnet-4-20250514",
    supportsVision: true,
    note: "支持 Claude 3.7 / 4 系列视觉识图与长文本分析。",
  },
  {
    id: "openrouter",
    category: "overseas",
    name: "OpenRouter（多模型聚合）",
    protocol: "openai_compatible",
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "openai/gpt-4o-mini",
    supportsVision: true,
    note: "单一密钥可调用多家主流大模型。",
  },
  {
    id: "custom_openai",
    category: "overseas",
    name: "自定义 OpenAI 兼容接口",
    protocol: "openai_compatible",
    defaultBaseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    supportsVision: true,
    note: "可填写任意支持 /chat/completions 协议的中转或自建服务地址。",
  },
];

export const ALL_API_PRESETS: ProviderPreset[] = [
  ...GEMINI_API_PRESETS,
  ...DOMESTIC_API_PRESETS,
  ...OVERSEAS_API_PRESETS,
];

export interface ApiEndpointEntry {
  id: string;
  name: string;
  presetId?: string;
  protocol: ApiWireProtocol;
  baseUrl: string;
  model: string;
  apiKey: string;
  enabled: boolean;
}

export interface CustomApiConfig {
  apiBaseUrl: string;
  endpoints: ApiEndpointEntry[];
}

export function createApiEndpointId(): string {
  return `api_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function getDefaultCustomApiConfig(): CustomApiConfig {
  return {
    apiBaseUrl: "",
    endpoints: [],
  };
}

function stripInvisibleChars(raw: string): string {
  return raw.replace(/[\u200B-\u200D\uFEFF\u00A0\r\n\t]+/g, "").trim();
}

function sanitizeBaseUrlInput(raw: string): string {
  const cleaned = stripInvisibleChars(raw).replace(/\/+$/, "");
  if (!cleaned) return "";
  if (/^https?:\/\//i.test(cleaned)) return cleaned;
  return `https://${cleaned}`;
}

function isAsciiHeaderSafe(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f || code > 0xff) {
      return false;
    }
  }
  return true;
}

export function sanitizeEndpointEntry(entry: ApiEndpointEntry): ApiEndpointEntry {
  const protocol: ApiWireProtocol =
    entry.protocol === "anthropic"
      ? "anthropic"
      : entry.protocol === "gemini"
        ? "gemini"
        : "openai_compatible";
  return {
    id: stripInvisibleChars(entry.id) || createApiEndpointId(),
    name: entry.name.trim() || "未命名 API",
    presetId: entry.presetId ? stripInvisibleChars(entry.presetId) : undefined,
    protocol,
    baseUrl: protocol === "gemini" ? "" : sanitizeBaseUrlInput(entry.baseUrl),
    model: stripInvisibleChars(entry.model),
    apiKey: stripInvisibleChars(entry.apiKey),
    enabled: entry.enabled !== false,
  };
}

interface LegacyCustomApiConfig {
  activeCategory?: ApiProviderCategory;
  apiBaseUrl?: string;
  geminiApiKey?: string;
  domesticPresetId?: string;
  domesticBaseUrl?: string;
  domesticModel?: string;
  domesticApiKey?: string;
  overseasPresetId?: string;
  overseasProtocol?: Exclude<ApiWireProtocol, "gemini">;
  overseasBaseUrl?: string;
  overseasModel?: string;
  overseasApiKey?: string;
  endpoints?: unknown;
}

export function getCustomApiConfig(): CustomApiConfig {
  const defaults = getDefaultCustomApiConfig();
  try {
    const raw = localStorage.getItem(API_CONFIG_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as LegacyCustomApiConfig;
    const apiBaseUrl =
      typeof parsed.apiBaseUrl === "string"
        ? sanitizeBaseUrlInput(parsed.apiBaseUrl).replace(/\/api(?:\/index\.php)?$/i, "")
        : "";

    if (Array.isArray(parsed.endpoints)) {
      const endpoints: ApiEndpointEntry[] = [];
      for (const item of parsed.endpoints) {
        if (!item || typeof item !== "object") continue;
        const rec = item as Partial<ApiEndpointEntry>;
        endpoints.push(
          sanitizeEndpointEntry({
            id: typeof rec.id === "string" ? rec.id : createApiEndpointId(),
            name: typeof rec.name === "string" ? rec.name : "自定义 API",
            presetId: typeof rec.presetId === "string" ? rec.presetId : undefined,
            protocol:
              rec.protocol === "anthropic" || rec.protocol === "gemini"
                ? rec.protocol
                : "openai_compatible",
            baseUrl: typeof rec.baseUrl === "string" ? rec.baseUrl : "",
            model: typeof rec.model === "string" ? rec.model : "",
            apiKey: typeof rec.apiKey === "string" ? rec.apiKey : "",
            enabled: rec.enabled !== false,
          })
        );
      }
      return { apiBaseUrl, endpoints };
    }

    // Smoothly migrate legacy single-channel config into ordered endpoints list
    const migrated: ApiEndpointEntry[] = [];
    const domesticKey = typeof parsed.domesticApiKey === "string" ? stripInvisibleChars(parsed.domesticApiKey) : "";
    const overseasKey = typeof parsed.overseasApiKey === "string" ? stripInvisibleChars(parsed.overseasApiKey) : "";
    const geminiKey = typeof parsed.geminiApiKey === "string" ? stripInvisibleChars(parsed.geminiApiKey) : "";

    const pushDomestic = () => {
      if (!domesticKey) return;
      const preset = DOMESTIC_API_PRESETS.find((p) => p.id === parsed.domesticPresetId);
      migrated.push(
        sanitizeEndpointEntry({
          id: createApiEndpointId(),
          name: preset?.name.split("（")[0] || "国内接口",
          presetId: preset?.id,
          protocol: "openai_compatible",
          baseUrl: parsed.domesticBaseUrl || preset?.defaultBaseUrl || "",
          model: parsed.domesticModel || preset?.defaultModel || "",
          apiKey: domesticKey,
          enabled: true,
        })
      );
    };

    const pushOverseas = () => {
      if (!overseasKey) return;
      const preset = OVERSEAS_API_PRESETS.find((p) => p.id === parsed.overseasPresetId);
      migrated.push(
        sanitizeEndpointEntry({
          id: createApiEndpointId(),
          name: preset?.name.split("（")[0] || "国外接口",
          presetId: preset?.id,
          protocol: parsed.overseasProtocol === "anthropic" ? "anthropic" : "openai_compatible",
          baseUrl: parsed.overseasBaseUrl || preset?.defaultBaseUrl || "",
          model: parsed.overseasModel || preset?.defaultModel || "",
          apiKey: overseasKey,
          enabled: true,
        })
      );
    };

    const pushGemini = () => {
      if (!geminiKey) return;
      migrated.push(
        sanitizeEndpointEntry({
          id: createApiEndpointId(),
          name: "个人 Gemini",
          presetId: "gemini",
          protocol: "gemini",
          baseUrl: "",
          model: "gemini-3.5-flash-lite",
          apiKey: geminiKey,
          enabled: true,
        })
      );
    };

    if (parsed.activeCategory === "domestic") {
      pushDomestic();
      pushOverseas();
      pushGemini();
    } else if (parsed.activeCategory === "overseas") {
      pushOverseas();
      pushDomestic();
      pushGemini();
    } else {
      pushGemini();
      pushDomestic();
      pushOverseas();
    }

    return {
      apiBaseUrl,
      endpoints: migrated,
    };
  } catch {
    return defaults;
  }
}

export function getStableSafetyIdentifier(): string {
  try {
    const existing = localStorage.getItem(SAFETY_IDENTIFIER_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{16,128}$/.test(existing)) {
      memoryFallbackSafetyId = existing;
      return existing;
    }
  } catch {
    // Ignore storage read errors
  }

  if (memoryFallbackSafetyId) {
    return memoryFallbackSafetyId;
  }

  let hex = "";
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  } else {
    hex = `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}${Math.random()
      .toString(16)
      .slice(2)}`.slice(0, 48);
  }
  const generated = `usr_${hex}`;
  memoryFallbackSafetyId = generated;
  try {
    localStorage.setItem(SAFETY_IDENTIFIER_STORAGE_KEY, generated);
  } catch {
    // Ignore storage write errors
  }
  return generated;
}

export function saveCustomApiConfig(config: CustomApiConfig): void {
  const normalized: CustomApiConfig = {
    apiBaseUrl: sanitizeBaseUrlInput(config.apiBaseUrl).replace(/\/api(?:\/index\.php)?$/i, ""),
    endpoints: config.endpoints.map(sanitizeEndpointEntry),
  };
  try {
    localStorage.setItem(API_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage errors
  }
}

export function clearCustomApiConfig(): void {
  try {
    localStorage.removeItem(API_CONFIG_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function hasCustomApiConfig(): boolean {
  const cfg = getCustomApiConfig();
  const hasEnabledEndpoint = cfg.endpoints.some(
    (e) => e.enabled && (Boolean(e.apiKey.trim()) || e.protocol === "gemini")
  );
  return Boolean(cfg.apiBaseUrl.trim() || hasEnabledEndpoint);
}

export function getActiveApiSummaryLabel(): string {
  const cfg = getCustomApiConfig();
  const active = cfg.endpoints.filter((e) => e.enabled);
  if (active.length > 0) {
    return active.length > 1
      ? `首选：${active[0].name}（共 ${active.length} 个按序备选）`
      : `首选：${active[0].name}`;
  }
  if (cfg.apiBaseUrl.trim()) {
    return "自定义后端代理";
  }
  return "";
}

function getAppBasePrefix(): string {
  const raw = import.meta.env.BASE_URL || "/";
  if (!raw || raw === "/" || raw === "./") return "";
  return raw.replace(/\/+$/, "");
}

export function buildApiUrl(path: string, overrideBaseUrl?: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const rawBase =
    typeof overrideBaseUrl === "string" ? overrideBaseUrl : getCustomApiConfig().apiBaseUrl;
  const cleanBase = sanitizeBaseUrlInput(rawBase).replace(/\/api(?:\/index\.php)?$/i, "");
  if (cleanBase) return `${cleanBase}${normalizedPath}`;
  return `${getAppBasePrefix()}${normalizedPath}`;
}

export async function safeReadJsonResponse<T = Record<string, unknown>>(
  res: Response,
  fallbackError = "服务请求失败，请稍后重试。"
): Promise<T> {
  const rawText = await res.text();
  const trimmed = rawText.trim();

  if (!trimmed) {
    if (!res.ok) {
      if (res.status === 502 || res.status === 504 || res.status === 524) {
        throw new Error(`服务响应超时（HTTP ${res.status}），请稍后重试。`);
      }
      if (res.status === 404) {
        throw new Error(
          "后端接口返回 404：请确认空间已上传 .htaccess 与 api/index.php，或检查「设置 → API 接口」中的后端域名。"
        );
      }
      throw new Error(`${fallbackError}（HTTP ${res.status}）`);
    }
    return {} as T;
  }

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as T;
      } catch {
        // Fall through to HTML/status error diagnosis
      }
    }

    if (/^<\?php/i.test(trimmed)) {
      throw new Error(
        "当前运行环境未执行 PHP 后端脚本，请部署至支持 Node.js 或 Apache/PHP 的空间，或在「设置 → API 接口」填写有效后端域名。"
      );
    }

    const looksLikeHtml =
      /^<(?:!doctype|html|head|body)/i.test(trimmed) || /<title>[\s\S]*<\/title>/i.test(trimmed);
    if (looksLikeHtml) {
      if (res.status === 404) {
        throw new Error(
          "后端接口返回异常页面（HTTP 404）：请确认空间已完整上传 .htaccess 与 api/index.php，或检查「设置 → API 接口」中的后端域名设置。"
        );
      }
      if (
        res.status === 502 ||
        res.status === 504 ||
        res.status === 524 ||
        /timeout|timed out|gateway/i.test(trimmed)
      ) {
        throw new Error(`服务器响应超时（HTTP ${res.status}），请稍后再试。`);
      }
      throw new Error(`服务端返回了异常页面（HTTP ${res.status}），请检查后端接口或稍后重试。`);
    }

    if (!res.ok) {
      throw new Error(`${fallbackError}（HTTP ${res.status}）`);
    }
    throw new Error("服务器返回数据格式异常，请点击重试。");
  }
}

function buildHeadersForEndpoint(
  baseHeaders: HeadersInit | undefined,
  endpoint: ApiEndpointEntry | null
): Headers {
  const headers = new Headers(baseHeaders);
  if (!endpoint) return headers;

  const setSafeHeader = (name: string, rawValue: string, fieldLabel: string) => {
    const cleaned = stripInvisibleChars(rawValue);
    if (!cleaned) return;
    if (!isAsciiHeaderSafe(cleaned)) {
      throw new Error(
        `接口「${endpoint.name}」的${fieldLabel}包含不支持的中文或特殊字符，请在设置中检查。`
      );
    }
    headers.set(name, cleaned);
  };

  if (endpoint.protocol === "gemini") {
    if (stripInvisibleChars(endpoint.apiKey)) {
      setSafeHeader("X-Gemini-Api-Key", endpoint.apiKey, "Gemini API Key");
    }
    if (stripInvisibleChars(endpoint.model)) {
      setSafeHeader("X-Gemini-Model", endpoint.model, "模型名称");
    }
    return headers;
  }

  headers.set("X-AI-Provider", endpoint.protocol);
  setSafeHeader("X-AI-Base-Url", sanitizeBaseUrlInput(endpoint.baseUrl), "接口地址");
  setSafeHeader("X-AI-Model", endpoint.model, "模型名称");
  setSafeHeader("X-AI-Api-Key", endpoint.apiKey, "API Key");
  headers.set("X-AI-Safety-Id", getStableSafetyIdentifier());
  return headers;
}

async function performSingleFetch(
  normalizedPath: string,
  apiBaseUrl: string,
  init: RequestInit,
  headers: Headers
): Promise<Response> {
  const targetUrl = buildApiUrl(normalizedPath, apiBaseUrl);
  if (targetUrl.startsWith("http")) {
    try {
      new URL(targetUrl);
    } catch {
      throw new Error("自定义接口地址格式不正确，请在设置「API 接口」中检查 URL。");
    }
  }

  try {
    const primaryRes = await fetch(targetUrl, {
      ...init,
      headers,
    });

    const contentType = (primaryRes.headers.get("content-type") || "").toLowerCase();
    const isNonJsonRewriteMiss =
      (primaryRes.status === 404 || primaryRes.status === 405) &&
      !contentType.includes("application/json") &&
      normalizedPath.startsWith("/api/") &&
      !normalizedPath.startsWith("/api/index.php");

    if (isNonJsonRewriteMiss) {
      const phpFallbackUrl = buildApiUrl(
        `/api/index.php?route=${encodeURIComponent(normalizedPath)}`,
        apiBaseUrl
      );
      const fallbackRes = await fetch(phpFallbackUrl, {
        ...init,
        headers,
      }).catch(() => null);
      if (fallbackRes) {
        const fbContentType = (fallbackRes.headers.get("content-type") || "").toLowerCase();
        if (fallbackRes.ok || fbContentType.includes("application/json")) {
          return fallbackRes;
        }
      }
    }

    return primaryRes;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/did not match the expected pattern/i.test(msg)) {
      throw new Error("请求参数或接口地址格式异常，请在设置「API 接口」检查后重试。");
    }
    throw err;
  }
}

export interface ApiFetchOptions {
  apiBaseUrl?: string;
  testEndpoint?: ApiEndpointEntry;
}

export async function apiFetch(
  path: string,
  init: RequestInit = {},
  options?: ApiFetchOptions
): Promise<Response> {
  const saved = getCustomApiConfig();
  const effectiveBaseUrl =
    typeof options?.apiBaseUrl === "string" ? options.apiBaseUrl : saved.apiBaseUrl;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;

  // Single-item test mode: test strictly the specified endpoint without failover
  if (options?.testEndpoint) {
    const headers = buildHeadersForEndpoint(init.headers, options.testEndpoint);
    return performSingleFetch(normalizedPath, effectiveBaseUrl, init, headers);
  }

  const activeQueue = saved.endpoints.filter(
    (e) => e.enabled && (e.protocol === "gemini" || Boolean(e.apiKey.trim()))
  );

  // If no custom endpoints configured/enabled, call default site backend
  if (activeQueue.length === 0) {
    const headers = buildHeadersForEndpoint(init.headers, null);
    return performSingleFetch(normalizedPath, effectiveBaseUrl, init, headers);
  }

  // Ordered failover: try endpoints from top to bottom
  let lastResponse: Response | null = null;
  let lastError: unknown = null;

  for (let i = 0; i < activeQueue.length; i++) {
    const candidate = activeQueue[i];
    try {
      const headers = buildHeadersForEndpoint(init.headers, candidate);
      const res = await performSingleFetch(normalizedPath, effectiveBaseUrl, init, headers);
      if (res.ok) {
        return res;
      }
      lastResponse = res;
    } catch (err) {
      lastError = err;
    }
  }

  if (lastResponse) {
    return lastResponse;
  }
  throw lastError instanceof Error ? lastError : new Error("所有已配置的 API 接口均请求失败。");
}
