const API_CONFIG_STORAGE_KEY = "groovelog_custom_api_config";

export type ApiProviderCategory = "gemini" | "domestic" | "overseas";

export type ApiWireProtocol = "gemini" | "openai_compatible" | "anthropic";

export interface ProviderPreset {
  id: string;
  category: Exclude<ApiProviderCategory, "gemini">;
  name: string;
  protocol: Exclude<ApiWireProtocol, "gemini">;
  defaultBaseUrl: string;
  defaultModel: string;
  supportsVision: boolean;
  note: string;
}

export const DOMESTIC_API_PRESETS: ProviderPreset[] = [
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
    id: "zhipu",
    category: "domestic",
    name: "智谱清言（GLM）",
    protocol: "openai_compatible",
    defaultBaseUrl: "https://open.bigmodel.cn/api/paas/v4",
    defaultModel: "glm-4v-plus",
    supportsVision: true,
    note: "选择 glm-4v 系列可支持黑胶封面照片识图。",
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

export interface CustomApiConfig {
  activeCategory: ApiProviderCategory;
  apiBaseUrl: string;
  geminiApiKey: string;
  domesticPresetId: string;
  domesticBaseUrl: string;
  domesticModel: string;
  domesticApiKey: string;
  overseasPresetId: string;
  overseasProtocol: Exclude<ApiWireProtocol, "gemini">;
  overseasBaseUrl: string;
  overseasModel: string;
  overseasApiKey: string;
}

export function getDefaultCustomApiConfig(): CustomApiConfig {
  const defaultDomestic = DOMESTIC_API_PRESETS[0];
  const defaultOverseas = OVERSEAS_API_PRESETS[0];
  return {
    activeCategory: "gemini",
    apiBaseUrl: "",
    geminiApiKey: "",
    domesticPresetId: defaultDomestic.id,
    domesticBaseUrl: defaultDomestic.defaultBaseUrl,
    domesticModel: defaultDomestic.defaultModel,
    domesticApiKey: "",
    overseasPresetId: defaultOverseas.id,
    overseasProtocol: defaultOverseas.protocol,
    overseasBaseUrl: defaultOverseas.defaultBaseUrl,
    overseasModel: defaultOverseas.defaultModel,
    overseasApiKey: "",
  };
}

export function getCustomApiConfig(): CustomApiConfig {
  const defaults = getDefaultCustomApiConfig();
  try {
    const raw = localStorage.getItem(API_CONFIG_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<CustomApiConfig>;
    const activeCategory: ApiProviderCategory =
      parsed.activeCategory === "domestic" || parsed.activeCategory === "overseas"
        ? parsed.activeCategory
        : "gemini";
    return {
      activeCategory,
      apiBaseUrl: typeof parsed.apiBaseUrl === "string" ? parsed.apiBaseUrl : "",
      geminiApiKey: typeof parsed.geminiApiKey === "string" ? parsed.geminiApiKey : "",
      domesticPresetId:
        typeof parsed.domesticPresetId === "string"
          ? parsed.domesticPresetId
          : defaults.domesticPresetId,
      domesticBaseUrl:
        typeof parsed.domesticBaseUrl === "string"
          ? parsed.domesticBaseUrl
          : defaults.domesticBaseUrl,
      domesticModel:
        typeof parsed.domesticModel === "string"
          ? parsed.domesticModel
          : defaults.domesticModel,
      domesticApiKey:
        typeof parsed.domesticApiKey === "string" ? parsed.domesticApiKey : "",
      overseasPresetId:
        typeof parsed.overseasPresetId === "string"
          ? parsed.overseasPresetId
          : defaults.overseasPresetId,
      overseasProtocol:
        parsed.overseasProtocol === "anthropic" ? "anthropic" : "openai_compatible",
      overseasBaseUrl:
        typeof parsed.overseasBaseUrl === "string"
          ? parsed.overseasBaseUrl
          : defaults.overseasBaseUrl,
      overseasModel:
        typeof parsed.overseasModel === "string"
          ? parsed.overseasModel
          : defaults.overseasModel,
      overseasApiKey:
        typeof parsed.overseasApiKey === "string" ? parsed.overseasApiKey : "",
    };
  } catch {
    return defaults;
  }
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
  // WebKit/Safari throws "The string did not match the expected pattern." if headers contain chars > 0xFF or CTLs
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f || code > 0xff) {
      return false;
    }
  }
  return true;
}

export function saveCustomApiConfig(config: CustomApiConfig): void {
  const normalized: CustomApiConfig = {
    ...config,
    apiBaseUrl: sanitizeBaseUrlInput(config.apiBaseUrl).replace(/\/api$/i, ""),
    geminiApiKey: stripInvisibleChars(config.geminiApiKey),
    domesticBaseUrl: sanitizeBaseUrlInput(config.domesticBaseUrl),
    domesticModel: stripInvisibleChars(config.domesticModel),
    domesticApiKey: stripInvisibleChars(config.domesticApiKey),
    overseasBaseUrl: sanitizeBaseUrlInput(config.overseasBaseUrl),
    overseasModel: stripInvisibleChars(config.overseasModel),
    overseasApiKey: stripInvisibleChars(config.overseasApiKey),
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
  if (cfg.activeCategory === "domestic" && cfg.domesticApiKey.trim()) return true;
  if (cfg.activeCategory === "overseas" && cfg.overseasApiKey.trim()) return true;
  return Boolean(cfg.apiBaseUrl.trim() || cfg.geminiApiKey.trim());
}

export function getActiveApiSummaryLabel(): string {
  const cfg = getCustomApiConfig();
  if (cfg.activeCategory === "domestic" && cfg.domesticApiKey.trim()) {
    const preset = DOMESTIC_API_PRESETS.find((p) => p.id === cfg.domesticPresetId);
    return `国内接口 · ${preset?.name.split("（")[0] || cfg.domesticModel || "自定义"}`;
  }
  if (cfg.activeCategory === "overseas" && cfg.overseasApiKey.trim()) {
    const preset = OVERSEAS_API_PRESETS.find((p) => p.id === cfg.overseasPresetId);
    return `国外接口 · ${preset?.name.split("（")[0] || cfg.overseasModel || "自定义"}`;
  }
  if (cfg.geminiApiKey.trim() || cfg.apiBaseUrl.trim()) {
    return "Gemini 个人配置";
  }
  return "";
}

export function buildApiUrl(path: string, overrideBaseUrl?: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const rawBase =
    typeof overrideBaseUrl === "string" ? overrideBaseUrl : getCustomApiConfig().apiBaseUrl;
  const cleanBase = sanitizeBaseUrlInput(rawBase).replace(/\/api$/i, "");
  return cleanBase ? `${cleanBase}${normalizedPath}` : normalizedPath;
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

    const looksLikeHtml =
      /^<(?:!doctype|html|head|body)/i.test(trimmed) || /<title>[\s\S]*<\/title>/i.test(trimmed);
    if (looksLikeHtml) {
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

export async function apiFetch(
  path: string,
  init: RequestInit = {},
  overrideConfig?: Partial<CustomApiConfig>
): Promise<Response> {
  const saved = getCustomApiConfig();
  const effective: CustomApiConfig = {
    ...saved,
    ...overrideConfig,
  };

  const setSafeHeader = (headers: Headers, name: string, rawValue: string, fieldLabel: string) => {
    const cleaned = stripInvisibleChars(rawValue);
    if (!cleaned) return;
    if (!isAsciiHeaderSafe(cleaned)) {
      throw new Error(`${fieldLabel}包含不支持的中文或特殊字符，请在设置「API 接口」中重新检查。`);
    }
    headers.set(name, cleaned);
  };

  const headers = new Headers(init.headers);
  if (effective.activeCategory === "domestic" && stripInvisibleChars(effective.domesticApiKey)) {
    headers.set("X-AI-Provider", "openai_compatible");
    setSafeHeader(
      headers,
      "X-AI-Base-Url",
      sanitizeBaseUrlInput(effective.domesticBaseUrl),
      "国内接口地址"
    );
    setSafeHeader(headers, "X-AI-Model", effective.domesticModel, "模型名称");
    setSafeHeader(headers, "X-AI-Api-Key", effective.domesticApiKey, "API Key");
  } else if (
    effective.activeCategory === "overseas" &&
    stripInvisibleChars(effective.overseasApiKey)
  ) {
    headers.set("X-AI-Provider", effective.overseasProtocol);
    setSafeHeader(
      headers,
      "X-AI-Base-Url",
      sanitizeBaseUrlInput(effective.overseasBaseUrl),
      "国外接口地址"
    );
    setSafeHeader(headers, "X-AI-Model", effective.overseasModel, "模型名称");
    setSafeHeader(headers, "X-AI-Api-Key", effective.overseasApiKey, "API Key");
  } else if (stripInvisibleChars(effective.geminiApiKey)) {
    setSafeHeader(headers, "X-Gemini-Api-Key", effective.geminiApiKey, "Gemini API Key");
  }

  const targetUrl = buildApiUrl(path, effective.apiBaseUrl);
  if (targetUrl.startsWith("http")) {
    try {
      new URL(targetUrl);
    } catch {
      throw new Error("自定义接口地址格式不正确，请在设置「API 接口」中检查 URL。");
    }
  }

  try {
    return await fetch(targetUrl, {
      ...init,
      headers,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/did not match the expected pattern/i.test(msg)) {
      throw new Error("请求参数或接口地址格式异常，请在设置「API 接口」检查后重试。");
    }
    throw err;
  }
}
