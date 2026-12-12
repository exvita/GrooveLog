export type ThemePresetId = "minimal" | "christmas" | "cny" | "custom";
export type ColorModeSetting = "light" | "dark" | "system";
export type ThemeFontFamily = "sans" | "serif" | "mono";
export type ThemeFontSize = "sm" | "md" | "lg" | "xl";
export type AmbientEffectType = "none" | "snow" | "pegasus";

export interface CustomThemeTokens {
  name?: string;
  colorMode?: ColorModeSetting;
  accentColor?: string;
  surfaceTint?: string;
  canvasTint?: string;
  inkColor?: string;
  effectType?: AmbientEffectType;
  fontFamily?: ThemeFontFamily;
  fontSize?: ThemeFontSize;
}

export interface ThemeSettings {
  preset: ThemePresetId;
  colorMode: ColorModeSetting;
  fontFamily: ThemeFontFamily;
  fontSize: ThemeFontSize;
  effectsEnabled: boolean;
  overlayOpacity: number; // 0.15..0.85 when custom bg image exists
  customTokens: CustomThemeTokens;
  hasCustomBgImage: boolean;
  customBgName: string;
}

const EARTHLY_BRANCHES_ZODIAC: Record<string, string> = {
  子: "鼠",
  丑: "牛",
  寅: "虎",
  卯: "兔",
  辰: "龙",
  巳: "蛇",
  午: "马",
  未: "羊",
  申: "猴",
  酉: "鸡",
  戌: "狗",
  亥: "猪",
};

const ZODIAC_CYCLE = ["猴", "鸡", "狗", "猪", "鼠", "牛", "虎", "兔", "龙", "蛇", "马", "羊"];

export function getCurrentChineseZodiacInfo(date = new Date()): {
  ganZhi: string;
  zodiac: string;
  label: string;
} {
  try {
    const fmt = new Intl.DateTimeFormat("zh-CN-u-ca-chinese", {
      year: "numeric",
    }).format(date);
    const match = fmt.match(/([甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])/);
    if (match) {
      const gz = match[1];
      const branch = gz[1];
      const zodiac =
        EARTHLY_BRANCHES_ZODIAC[branch] || ZODIAC_CYCLE[date.getFullYear() % 12];
      return {
        ganZhi: gz,
        zodiac,
        label: `农历${gz}${zodiac}年`,
      };
    }
  } catch {
    // Fallback below
  }
  const zodiac = ZODIAC_CYCLE[date.getFullYear() % 12];
  return { ganZhi: "", zodiac, label: `农历${zodiac}年` };
}

const THEME_STORAGE_KEY = "groovelog_theme_settings_v1";
const MEDIA_DB_NAME = "groovelog-theme-media-v1";
const MEDIA_STORE_NAME = "media";

export function getDefaultThemeSettings(): ThemeSettings {
  return {
    preset: "minimal",
    colorMode: "system",
    fontFamily: "sans",
    fontSize: "md",
    effectsEnabled: true,
    overlayOpacity: 0.55,
    customTokens: {},
    hasCustomBgImage: false,
    customBgName: "",
  };
}

export function loadThemeSettings(): ThemeSettings {
  const defaults = getDefaultThemeSettings();
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<ThemeSettings> & { preset?: string };
    const rawEffect = parsed.customTokens?.effectType as string | undefined;
    const sanitizedEffect: AmbientEffectType | undefined =
      rawEffect === "snow" || rawEffect === "pegasus" || rawEffect === "none"
        ? rawEffect
        : undefined;

    return {
      preset:
        parsed.preset === "christmas" ||
        parsed.preset === "cny" ||
        parsed.preset === "custom"
          ? parsed.preset
          : "minimal",
      colorMode:
        parsed.colorMode === "light" || parsed.colorMode === "dark"
          ? parsed.colorMode
          : "system",
      fontFamily:
        parsed.fontFamily === "serif" || parsed.fontFamily === "mono"
          ? parsed.fontFamily
          : "sans",
      fontSize:
        parsed.fontSize === "sm" ||
        parsed.fontSize === "lg" ||
        parsed.fontSize === "xl"
          ? parsed.fontSize
          : "md",
      effectsEnabled:
        typeof parsed.effectsEnabled === "boolean" ? parsed.effectsEnabled : true,
      overlayOpacity:
        typeof parsed.overlayOpacity === "number"
          ? Math.max(0.15, Math.min(0.85, parsed.overlayOpacity))
          : 0.55,
      customTokens:
        parsed.customTokens && typeof parsed.customTokens === "object"
          ? { ...parsed.customTokens, effectType: sanitizedEffect }
          : {},
      hasCustomBgImage: Boolean(parsed.hasCustomBgImage),
      customBgName:
        typeof parsed.customBgName === "string" ? parsed.customBgName : "",
    };
  } catch {
    return defaults;
  }
}

export function saveThemeSettings(settings: ThemeSettings): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

/* ==================== IndexedDB Storage for Custom Background Image ==================== */

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(MEDIA_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(MEDIA_STORE_NAME)) {
        db.createObjectStore(MEDIA_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveThemeMedia(
  key: "bgImage",
  dataUrl: string
): Promise<void> {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE_NAME, "readwrite");
    tx.objectStore(MEDIA_STORE_NAME).put(dataUrl, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getThemeMedia(key: "bgImage"): Promise<string | null> {
  try {
    const db = await openMediaDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(MEDIA_STORE_NAME, "readonly");
      const req = tx.objectStore(MEDIA_STORE_NAME).get(key);
      req.onsuccess = () =>
        resolve(typeof req.result === "string" ? req.result : null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function clearThemeMedia(key: "bgImage"): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(MEDIA_STORE_NAME, "readwrite");
      tx.objectStore(MEDIA_STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

/* ==================== Resolve Theme Tokens & Apply to <html> ==================== */

export interface ResolvedThemePalette {
  isDark: boolean;
  canvas: string;
  surface: string;
  surfaceMuted: string;
  surfaceAlt: string;
  ink: string;
  inkMuted: string;
  inkSubtle: string;
  line: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  effect: AmbientEffectType;
}

export function resolveColorMode(mode: ColorModeSetting): boolean {
  if (mode === "dark") return true;
  if (mode === "light") return false;
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-color-scheme: dark)").matches
  );
}

export function resolveThemePalette(settings: ThemeSettings): ResolvedThemePalette {
  const isDark = resolveColorMode(settings.colorMode);

  // Base neutral light/dark tokens with strong WCAG AA contrast (Minimal has NO effects)
  let canvas = isDark ? "#0D1016" : "#F6F7F8";
  let surface = isDark ? "#171B24" : "#FFFFFF";
  let surfaceMuted = isDark ? "#252B39" : "#EBEDF0";
  let surfaceAlt = isDark ? "#1E2330" : "#F9FAFB";
  let ink = isDark ? "#F3F5F9" : "#111318";
  let inkMuted = isDark ? "#C4CCDA" : "#5B6270";
  let inkSubtle = isDark ? "#94A0B6" : "#8D95A5";
  let line = isDark ? "#2D3546" : "#E2E5EA";
  let accent = isDark ? "#6B96FF" : "#2557D6";
  let accentHover = isDark ? "#85AAFF" : "#1D46B3";
  let accentSoft = isDark ? "rgba(107, 150, 255, 0.18)" : "#EEF4FF";
  let effect: AmbientEffectType = "none";

  if (settings.preset === "christmas") {
    canvas = isDark ? "#0B1410" : "#F4F7F4";
    surface = isDark ? "#14221C" : "#FFFFFF";
    surfaceMuted = isDark ? "#20332B" : "#E7EFEA";
    surfaceAlt = isDark ? "#192A23" : "#F6FAF7";
    ink = isDark ? "#F3F7F4" : "#111318";
    inkMuted = isDark ? "#C5D4CA" : "#526058";
    inkSubtle = isDark ? "#93AA9D" : "#7B8C82";
    line = isDark ? "#2B4339" : "#DCE5DD";
    accent = isDark ? "#F26D6D" : "#B91C1C";
    accentHover = isDark ? "#FF8585" : "#991B1B";
    accentSoft = isDark ? "rgba(242, 109, 109, 0.18)" : "#FEF2F2";
    effect = "snow";
  } else if (settings.preset === "cny") {
    canvas = isDark ? "#160D0F" : "#FAF5F2";
    surface = isDark ? "#231518" : "#FFFFFF";
    surfaceMuted = isDark ? "#362126" : "#F2E6E1";
    surfaceAlt = isDark ? "#2B1A1E" : "#FCF8F6";
    ink = isDark ? "#FAF3F0" : "#1F1412";
    inkMuted = isDark ? "#DFC7C1" : "#634C48";
    inkSubtle = isDark ? "#B4958F" : "#8E746F";
    line = isDark ? "#462A30" : "#EBDAD3";
    accent = isDark ? "#F67056" : "#C8231C";
    accentHover = isDark ? "#FF8A73" : "#A61B15";
    accentSoft = isDark ? "rgba(246, 112, 86, 0.18)" : "#FEF2EE";
    effect = "pegasus";
  } else if (settings.preset === "custom") {
    const t = settings.customTokens || {};
    if (t.canvasTint) canvas = t.canvasTint;
    if (t.surfaceTint) surface = t.surfaceTint;
    if (t.inkColor) ink = t.inkColor;
    if (t.accentColor) {
      accent = t.accentColor;
      accentHover = t.accentColor;
      accentSoft = isDark ? "rgba(255, 255, 255, 0.12)" : "rgba(37, 87, 214, 0.1)";
    }
    effect =
      t.effectType === "snow" || t.effectType === "pegasus"
        ? t.effectType
        : "none";
  }

  return {
    isDark,
    canvas,
    surface,
    surfaceMuted,
    surfaceAlt,
    ink,
    inkMuted,
    inkSubtle,
    line,
    accent,
    accentHover,
    accentSoft,
    effect,
  };
}

export function applyThemeToDocument(settings: ThemeSettings): ResolvedThemePalette {
  const palette = resolveThemePalette(settings);
  const root = document.documentElement;

  root.setAttribute("data-color-mode", palette.isDark ? "dark" : "light");
  root.setAttribute("data-theme-preset", settings.preset);
  root.setAttribute("data-font-family", settings.fontFamily);
  root.setAttribute("data-font-size", settings.fontSize);

  const fontSizePx: Record<ThemeFontSize, string> = {
    sm: "14px",
    md: "15.5px",
    lg: "17px",
    xl: "18.5px",
  };
  root.style.fontSize = fontSizePx[settings.fontSize];

  const fontSansMap: Record<ThemeFontFamily, string> = {
    sans: '"DM Sans", "PingFang SC", "Noto Sans SC", system-ui, sans-serif',
    serif: '"Noto Serif SC", "Songti SC", "STSong", Georgia, serif',
    mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
  };
  const fontDisplayMap: Record<ThemeFontFamily, string> = {
    sans: '"Plus Jakarta Sans", "PingFang SC", "Noto Sans SC", system-ui, sans-serif',
    serif: '"Noto Serif SC", "Songti SC", "STSong", Georgia, serif',
    mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
  };

  root.style.setProperty("--gl-font-sans", fontSansMap[settings.fontFamily]);
  root.style.setProperty("--gl-font-display", fontDisplayMap[settings.fontFamily]);
  root.style.setProperty("--gl-canvas", palette.canvas);
  root.style.setProperty("--gl-surface", palette.surface);
  root.style.setProperty("--gl-surface-muted", palette.surfaceMuted);
  root.style.setProperty("--gl-surface-alt", palette.surfaceAlt);
  root.style.setProperty("--gl-ink", palette.ink);
  root.style.setProperty("--gl-ink-muted", palette.inkMuted);
  root.style.setProperty("--gl-ink-subtle", palette.inkSubtle);
  root.style.setProperty("--gl-line", palette.line);
  root.style.setProperty("--gl-accent", palette.accent);
  root.style.setProperty("--gl-accent-hover", palette.accentHover);
  root.style.setProperty("--gl-accent-soft", palette.accentSoft);

  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute("content", palette.canvas);
  }

  return palette;
}

export function buildSampleThemeTemplateJson(): CustomThemeTokens {
  return {
    name: "黑胶深夜琥珀（自定义示例）",
    colorMode: "dark",
    accentColor: "#D97706",
    canvasTint: "#14110F",
    surfaceTint: "#1E1916",
    inkColor: "#F5EFE6",
    effectType: "pegasus",
    fontFamily: "serif",
    fontSize: "md",
  };
}
