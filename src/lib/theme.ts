export type ThemePresetId = "minimal" | "christmas" | "cny" | "solar" | "custom";
export type ColorModeSetting = "light" | "dark" | "system";
export type ThemeFontFamily = "sans" | "serif" | "mono";
export type ThemeFontSize = "sm" | "md" | "lg" | "xl";
export type AmbientEffectType =
  | "none"
  | "snow"
  | "embers"
  | "petals"
  | "fireflies"
  | "leaves";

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
  solarTermOverride: string; // "" = auto-detect current 24 solar term
  effectsEnabled: boolean;
  musicEnabled: boolean;
  musicVolume: number; // 0..1
  overlayOpacity: number; // 0.15..0.85 when custom bg image exists
  customTokens: CustomThemeTokens;
  hasCustomBgImage: boolean;
  hasCustomAudio: boolean;
  customAudioName: string;
  customBgName: string;
}

export interface SolarTermInfo {
  id: string;
  name: string;
  season: "spring" | "summer" | "autumn" | "winter";
  effect: AmbientEffectType;
  accentLight: string;
  accentDark: string;
  canvasLight: string;
  canvasDark: string;
  tagline: string;
}

export const SOLAR_TERMS: SolarTermInfo[] = [
  { id: "lichun", name: "立春", season: "spring", effect: "petals", accentLight: "#15803D", accentDark: "#4ADE80", canvasLight: "#F4F9F4", canvasDark: "#0E1612", tagline: "东风解冻，新芽初醒" },
  { id: "yushui", name: "雨水", season: "spring", effect: "petals", accentLight: "#0F766E", accentDark: "#2DD4BF", canvasLight: "#F2F8F7", canvasDark: "#0D1516", tagline: "微雨润声，黑胶暖转" },
  { id: "jingzhe", name: "惊蛰", season: "spring", effect: "petals", accentLight: "#166534", accentDark: "#4ADE80", canvasLight: "#F3F8F2", canvasDark: "#0F1711", tagline: "春雷初响，万物生律" },
  { id: "chunfen", name: "春分", season: "spring", effect: "petals", accentLight: "#BE185D", accentDark: "#F472B6", canvasLight: "#FDF5F8", canvasDark: "#191015", tagline: "昼夜均分，花影落盘" },
  { id: "qingming", name: "清明", season: "spring", effect: "petals", accentLight: "#047857", accentDark: "#34D399", canvasLight: "#F2F8F5", canvasDark: "#0D1613", tagline: "天清地明，细听风声" },
  { id: "guyu", name: "谷雨", season: "spring", effect: "petals", accentLight: "#0D9488", accentDark: "#5EEAD4", canvasLight: "#F1F8F7", canvasDark: "#0E1616", tagline: "春暮茶香，温润唱片" },
  { id: "lixia", name: "立夏", season: "summer", effect: "fireflies", accentLight: "#0369A1", accentDark: "#38BDF8", canvasLight: "#F2F7FB", canvasDark: "#0D141C", tagline: "薰风渐暖，晴海初夏" },
  { id: "xiaoman", name: "小满", season: "summer", effect: "fireflies", accentLight: "#1D4ED8", accentDark: "#60A5FA", canvasLight: "#F2F6FC", canvasDark: "#0E131D", tagline: "麦穗初齐，清亮律动" },
  { id: "mangzhong", name: "芒种", season: "summer", effect: "fireflies", accentLight: "#0E7490", accentDark: "#22D3EE", canvasLight: "#F1F8FA", canvasDark: "#0D1619", tagline: "仲夏夜风，微光轻曳" },
  { id: "xiazhi", name: "夏至", season: "summer", effect: "fireflies", accentLight: "#1E40AF", accentDark: "#60A5FA", canvasLight: "#F2F5FB", canvasDark: "#0C121D", tagline: "日长夜短，流光漫步" },
  { id: "xiaoshu", name: "小暑", season: "summer", effect: "fireflies", accentLight: "#0284C7", accentDark: "#38BDF8", canvasLight: "#F2F8FC", canvasDark: "#0D151B", tagline: "蝉鸣暑气，冰饮配碟" },
  { id: "dashu", name: "大暑", season: "summer", effect: "fireflies", accentLight: "#0369A1", accentDark: "#38BDF8", canvasLight: "#F0F7FB", canvasDark: "#0C141A", tagline: "盛夏夜听，星萤微闪" },
  { id: "liqiu", name: "立秋", season: "autumn", effect: "leaves", accentLight: "#B45309", accentDark: "#FBBF24", canvasLight: "#FAF6F0", canvasDark: "#18130D", tagline: "暑去凉来，落叶试音" },
  { id: "chushu", name: "处暑", season: "autumn", effect: "leaves", accentLight: "#C2410C", accentDark: "#FB923C", canvasLight: "#FBF5F0", canvasDark: "#19120D", tagline: "秋云渐高，暖色模拟" },
  { id: "bailu", name: "白露", season: "autumn", effect: "leaves", accentLight: "#92400E", accentDark: "#F59E0B", canvasLight: "#F9F6F1", canvasDark: "#17130E", tagline: "夜露生凉，醇厚人声" },
  { id: "qiufen", name: "秋分", season: "autumn", effect: "leaves", accentLight: "#B45309", accentDark: "#FBBF24", canvasLight: "#FAF5EE", canvasDark: "#18120C", tagline: "金秋半壁，琥珀余韵" },
  { id: "hanlu", name: "寒露", season: "autumn", effect: "leaves", accentLight: "#9A3412", accentDark: "#F97316", canvasLight: "#FAF4EF", canvasDark: "#19110D", tagline: "深秋夜静，爵士留声" },
  { id: "shuangjiang", name: "霜降", season: "autumn", effect: "leaves", accentLight: "#7C2D12", accentDark: "#FB923C", canvasLight: "#F9F3EE", canvasDark: "#18110D", tagline: "初霜微寒，暖灯听碟" },
  { id: "lidong", name: "立冬", season: "winter", effect: "snow", accentLight: "#334155", accentDark: "#94A3B8", canvasLight: "#F3F5F8", canvasDark: "#0F1218", tagline: "朔风初起，围炉放碟" },
  { id: "xiaoxue", name: "小雪", season: "winter", effect: "snow", accentLight: "#475569", accentDark: "#CBD5E1", canvasLight: "#F3F6FA", canvasDark: "#0F1319", tagline: "轻雪落窗，安静独听" },
  { id: "daxue", name: "大雪", season: "winter", effect: "snow", accentLight: "#1E3A8A", accentDark: "#93C5FD", canvasLight: "#F1F5FA", canvasDark: "#0D121B", tagline: "银装静夜，黑胶慢转" },
  { id: "dongzhi", name: "冬至", season: "winter", effect: "snow", accentLight: "#3730A3", accentDark: "#A5B4FC", canvasLight: "#F3F4FA", canvasDark: "#0E101B", tagline: "长夜将尽，暖音相伴" },
  { id: "xiaohan", name: "小寒", season: "winter", effect: "snow", accentLight: "#1D4ED8", accentDark: "#60A5FA", canvasLight: "#F2F6FA", canvasDark: "#0D131A", tagline: "岁末微寒，深沉音场" },
  { id: "dahan", name: "大寒", season: "winter", effect: "snow", accentLight: "#1E40AF", accentDark: "#93C5FD", canvasLight: "#F1F5FA", canvasDark: "#0C1219", tagline: "岁终候春，静候新声" },
];

// Approximate Gregorian month/day start anchors for the 24 solar terms
const SOLAR_ANCHORS: Array<{ id: string; month: number; day: number }> = [
  { id: "xiaohan", month: 1, day: 5 },
  { id: "dahan", month: 1, day: 20 },
  { id: "lichun", month: 2, day: 4 },
  { id: "yushui", month: 2, day: 19 },
  { id: "jingzhe", month: 3, day: 5 },
  { id: "chunfen", month: 3, day: 20 },
  { id: "qingming", month: 4, day: 4 },
  { id: "guyu", month: 4, day: 20 },
  { id: "lixia", month: 5, day: 5 },
  { id: "xiaoman", month: 5, day: 21 },
  { id: "mangzhong", month: 6, day: 5 },
  { id: "xiazhi", month: 6, day: 21 },
  { id: "xiaoshu", month: 7, day: 7 },
  { id: "dashu", month: 7, day: 22 },
  { id: "liqiu", month: 8, day: 7 },
  { id: "chushu", month: 8, day: 23 },
  { id: "bailu", month: 9, day: 7 },
  { id: "qiufen", month: 9, day: 23 },
  { id: "hanlu", month: 10, day: 8 },
  { id: "shuangjiang", month: 10, day: 23 },
  { id: "lidong", month: 11, day: 7 },
  { id: "xiaoxue", month: 11, day: 22 },
  { id: "daxue", month: 12, day: 7 },
  { id: "dongzhi", month: 12, day: 21 },
];

export function detectCurrentSolarTerm(date = new Date()): SolarTermInfo {
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const code = m * 100 + d;

  let chosenId = "dongzhi";
  for (const anchor of SOLAR_ANCHORS) {
    if (code >= anchor.month * 100 + anchor.day) {
      chosenId = anchor.id;
    }
  }
  return SOLAR_TERMS.find((t) => t.id === chosenId) || SOLAR_TERMS[0];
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
      const zodiac = EARTHLY_BRANCHES_ZODIAC[branch] || ZODIAC_CYCLE[date.getFullYear() % 12];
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
    solarTermOverride: "",
    effectsEnabled: true,
    musicEnabled: false,
    musicVolume: 0.35,
    overlayOpacity: 0.55,
    customTokens: {},
    hasCustomBgImage: false,
    hasCustomAudio: false,
    customAudioName: "",
    customBgName: "",
  };
}

export function loadThemeSettings(): ThemeSettings {
  const defaults = getDefaultThemeSettings();
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<ThemeSettings>;
    return {
      preset:
        parsed.preset === "christmas" ||
        parsed.preset === "cny" ||
        parsed.preset === "solar" ||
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
      solarTermOverride:
        typeof parsed.solarTermOverride === "string" ? parsed.solarTermOverride : "",
      effectsEnabled:
        typeof parsed.effectsEnabled === "boolean" ? parsed.effectsEnabled : true,
      musicEnabled:
        typeof parsed.musicEnabled === "boolean" ? parsed.musicEnabled : false,
      musicVolume:
        typeof parsed.musicVolume === "number"
          ? Math.max(0, Math.min(1, parsed.musicVolume))
          : 0.35,
      overlayOpacity:
        typeof parsed.overlayOpacity === "number"
          ? Math.max(0.15, Math.min(0.85, parsed.overlayOpacity))
          : 0.55,
      customTokens:
        parsed.customTokens && typeof parsed.customTokens === "object"
          ? parsed.customTokens
          : {},
      hasCustomBgImage: Boolean(parsed.hasCustomBgImage),
      hasCustomAudio: Boolean(parsed.hasCustomAudio),
      customAudioName:
        typeof parsed.customAudioName === "string" ? parsed.customAudioName : "",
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

/* ==================== IndexedDB Storage for Custom Image / Audio ==================== */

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
  key: "bgImage" | "audio",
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

export async function getThemeMedia(
  key: "bgImage" | "audio"
): Promise<string | null> {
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

export async function clearThemeMedia(key: "bgImage" | "audio"): Promise<void> {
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
  solarTerm: SolarTermInfo;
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
  const activeSolar =
    SOLAR_TERMS.find((t) => t.id === settings.solarTermOverride) ||
    detectCurrentSolarTerm();

  // Base neutral light/dark tokens with strong WCAG AA contrast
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
  let effect: AmbientEffectType = "snow";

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
    effect = "embers";
  } else if (settings.preset === "solar") {
    canvas = isDark ? activeSolar.canvasDark : activeSolar.canvasLight;
    accent = isDark ? activeSolar.accentDark : activeSolar.accentLight;
    accentHover = accent;
    accentSoft = isDark ? "rgba(255, 255, 255, 0.12)" : "rgba(0, 0, 0, 0.05)";
    effect = activeSolar.effect;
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
    effect = t.effectType || "snow";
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
    solarTerm: activeSolar,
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
    effectType: "embers",
    fontFamily: "serif",
    fontSize: "md",
  };
}

/* ==================== Built-in Web Audio Synth + Custom Audio Loop ==================== */

class ThemeAmbientAudioController {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private stepTimer: number | null = null;
  private customAudioEl: HTMLAudioElement | null = null;
  private activeKey = "";

  public sync(options: {
    enabled: boolean;
    volume: number;
    preset: ThemePresetId;
    solarSeason?: string;
    customAudioUrl?: string | null;
  }) {
    const key = `${options.enabled}|${options.preset}|${options.solarSeason || ""}|${options.customAudioUrl ? "custom" : "synth"}`;

    if (!options.enabled) {
      this.stopAll();
      this.activeKey = "";
      return;
    }

    if (options.customAudioUrl) {
      this.stopSynth();
      if (!this.customAudioEl || this.customAudioEl.src !== options.customAudioUrl) {
        this.stopCustomAudio();
        const audio = new Audio(options.customAudioUrl);
        audio.loop = true;
        audio.defaultPlaybackRate = 1.0;
        audio.playbackRate = 1.0;
        audio.preservesPitch = true;
        audio.volume = Math.max(0, Math.min(1, options.volume));
        this.customAudioEl = audio;
        void audio.play().catch(() => {
          // Browsers may block autoplay until user interacts
        });
      } else {
        this.customAudioEl.playbackRate = 1.0;
        this.customAudioEl.volume = Math.max(0, Math.min(1, options.volume));
        if (this.customAudioEl.paused) {
          void this.customAudioEl.play().catch(() => {});
        }
      }
      this.activeKey = key;
      return;
    }

    this.stopCustomAudio();
    if (this.activeKey === key && this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        Math.max(0.01, options.volume * 0.28),
        this.ctx.currentTime,
        0.1
      );
      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }

    this.stopSynth();
    this.startSynth(options.preset, options.solarSeason || "spring", options.volume);
    this.activeKey = key;
  }

  private startSynth(preset: ThemePresetId, season: string, volume: number) {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => {});
      }

      const master = ctx.createGain();
      master.gain.value = Math.max(0.01, volume * 0.28);

      const toneFilter = ctx.createBiquadFilter();
      toneFilter.type = "lowpass";
      toneFilter.frequency.value = preset === "christmas" ? 3200 : 2200;
      toneFilter.connect(master);
      master.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = master;

      // Flowing melodic patterns at natural musical tempo (~92-104 BPM eighth-note / quarter-note pulse)
      const patterns: Record<string, { notes: number[]; bass: number[]; stepMs: number }> = {
        christmas: {
          // Gentle festive music-box arpeggio in F major / C major
          notes: [523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 880.0, 698.46, 523.25, 659.25, 783.99, 1046.5],
          bass: [174.61, 196.0, 130.81],
          stepMs: 360,
        },
        cny: {
          // Flowing Chinese pentatonic (D E G A B D E)
          notes: [293.66, 329.63, 392.0, 440.0, 587.33, 440.0, 392.0, 523.25, 440.0, 392.0, 329.63, 293.66],
          bass: [146.83, 196.0, 164.81],
          stepMs: 340,
        },
        spring: {
          notes: [261.63, 329.63, 392.0, 493.88, 523.25, 493.88, 392.0, 329.63],
          bass: [130.81, 174.61, 196.0],
          stepMs: 380,
        },
        summer: {
          notes: [293.66, 369.99, 440.0, 554.37, 587.33, 440.0, 369.99, 329.63],
          bass: [146.83, 196.0, 220.0],
          stepMs: 380,
        },
        autumn: {
          notes: [220.0, 261.63, 329.63, 392.0, 440.0, 392.0, 329.63, 261.63],
          bass: [110.0, 146.83, 164.81],
          stepMs: 400,
        },
        winter: {
          notes: [246.94, 293.66, 369.99, 440.0, 493.88, 440.0, 369.99, 293.66],
          bass: [123.47, 164.81, 196.0],
          stepMs: 400,
        },
        minimal: {
          // Warm acoustic lo-fi piano progression
          notes: [261.63, 329.63, 392.0, 493.88, 440.0, 392.0, 329.63, 293.66],
          bass: [130.81, 110.0, 174.61, 196.0],
          stepMs: 390,
        },
      };

      const activePattern =
        preset === "christmas"
          ? patterns.christmas
          : preset === "cny"
            ? patterns.cny
            : preset === "solar"
              ? patterns[season] || patterns.spring
              : patterns.minimal;

      let step = 0;
      const playStep = () => {
        if (!this.ctx || this.ctx.state !== "running") return;
        const now = this.ctx.currentTime;
        const freq = activePattern.notes[step % activePattern.notes.length];

        // Lead melodic note
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        osc.type = preset === "christmas" ? "sine" : preset === "cny" ? "triangle" : "triangle";
        osc.frequency.setValueAtTime(freq, now);

        env.gain.setValueAtTime(0.0001, now);
        env.gain.exponentialRampToValueAtTime(0.24, now + 0.025);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);

        osc.connect(env);
        env.connect(toneFilter);
        osc.start(now);
        osc.stop(now + 0.9);

        // Soft root bass pad on every 4th beat
        if (step % 4 === 0) {
          const bassFreq =
            activePattern.bass[Math.floor(step / 4) % activePattern.bass.length];
          const bOsc = this.ctx.createOscillator();
          const bEnv = this.ctx.createGain();
          bOsc.type = "sine";
          bOsc.frequency.setValueAtTime(bassFreq, now);

          bEnv.gain.setValueAtTime(0.0001, now);
          bEnv.gain.exponentialRampToValueAtTime(0.22, now + 0.08);
          bEnv.gain.exponentialRampToValueAtTime(0.0001, now + 1.55);

          bOsc.connect(bEnv);
          bEnv.connect(toneFilter);
          bOsc.start(now);
          bOsc.stop(now + 1.65);
        }

        step++;
      };

      playStep();
      this.stepTimer = window.setInterval(playStep, activePattern.stepMs);
    } catch {
      // Ignore Web Audio errors on restricted devices
    }
  }

  private stopSynth() {
    if (this.stepTimer !== null) {
      clearInterval(this.stepTimer);
      this.stepTimer = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
    }
  }

  private stopCustomAudio() {
    if (this.customAudioEl) {
      this.customAudioEl.pause();
      this.customAudioEl.src = "";
      this.customAudioEl = null;
    }
  }

  public unlock() {
    if (this.ctx && this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    if (this.customAudioEl && this.customAudioEl.paused && this.activeKey) {
      this.customAudioEl.playbackRate = 1.0;
      void this.customAudioEl.play().catch(() => {});
    }
  }

  public stopAll() {
    this.stopSynth();
    this.stopCustomAudio();
  }
}

export const themeAudioController = new ThemeAmbientAudioController();
