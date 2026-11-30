const API_CONFIG_STORAGE_KEY = "groovelog_custom_api_config";

export interface CustomApiConfig {
  apiBaseUrl: string;
  geminiApiKey: string;
}

export function getCustomApiConfig(): CustomApiConfig {
  try {
    const raw = localStorage.getItem(API_CONFIG_STORAGE_KEY);
    if (!raw) return { apiBaseUrl: "", geminiApiKey: "" };
    const parsed = JSON.parse(raw) as Partial<CustomApiConfig>;
    return {
      apiBaseUrl: typeof parsed.apiBaseUrl === "string" ? parsed.apiBaseUrl : "",
      geminiApiKey: typeof parsed.geminiApiKey === "string" ? parsed.geminiApiKey : "",
    };
  } catch {
    return { apiBaseUrl: "", geminiApiKey: "" };
  }
}

export function saveCustomApiConfig(config: CustomApiConfig): void {
  const normalized: CustomApiConfig = {
    apiBaseUrl: config.apiBaseUrl.trim().replace(/\/+$/, "").replace(/\/api$/i, ""),
    geminiApiKey: config.geminiApiKey.trim(),
  };
  try {
    if (!normalized.apiBaseUrl && !normalized.geminiApiKey) {
      localStorage.removeItem(API_CONFIG_STORAGE_KEY);
    } else {
      localStorage.setItem(API_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
    }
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
  return Boolean(cfg.apiBaseUrl.trim() || cfg.geminiApiKey.trim());
}

export function buildApiUrl(path: string, overrideBaseUrl?: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const rawBase =
    typeof overrideBaseUrl === "string" ? overrideBaseUrl : getCustomApiConfig().apiBaseUrl;
  const cleanBase = rawBase.trim().replace(/\/+$/, "").replace(/\/api$/i, "");
  return cleanBase ? `${cleanBase}${normalizedPath}` : normalizedPath;
}

export function apiFetch(
  path: string,
  init: RequestInit = {},
  overrideConfig?: Partial<CustomApiConfig>
): Promise<Response> {
  const saved = getCustomApiConfig();
  const effectiveBase =
    overrideConfig?.apiBaseUrl !== undefined ? overrideConfig.apiBaseUrl : saved.apiBaseUrl;
  const effectiveKey =
    overrideConfig?.geminiApiKey !== undefined ? overrideConfig.geminiApiKey : saved.geminiApiKey;

  const headers = new Headers(init.headers);
  if (effectiveKey.trim()) {
    headers.set("X-Gemini-Api-Key", effectiveKey.trim());
  }

  return fetch(buildApiUrl(path, effectiveBase), {
    ...init,
    headers,
  });
}
