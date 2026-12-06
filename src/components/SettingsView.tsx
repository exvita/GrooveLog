import {
  Check,
  Copy,
  Database,
  Download,
  FileText,
  Image as ImageIcon,
  KeyRound,
  Moon,
  Music,
  Palette,
  RotateCcw,
  Settings,
  Smartphone,
  Sparkles,
  Sun,
  SunMoon,
  Trash2,
  Type,
  Upload,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import type { ChangeEvent } from "react";
import {
  buildSampleThemeTemplateJson,
  detectCurrentSolarTerm,
  getCurrentChineseZodiacInfo,
  SOLAR_TERMS,
} from "../lib/theme";
import type {
  ColorModeSetting,
  CustomThemeTokens,
  ThemeFontFamily,
  ThemeFontSize,
  ThemePresetId,
  ThemeSettings,
} from "../lib/theme";
import { PWAInstallButton } from "./PWAInstallButton";

interface SettingsViewProps {
  vinylCount: number;
  logsCount: number;
  archivesCount: number;
  hasCustomApi: boolean;
  apiSummaryLabel: string;
  onOpenApiSettings: () => void;
  onOpenBackup: () => void;
  themeSettings: ThemeSettings;
  onUpdateTheme: (updater: (prev: ThemeSettings) => ThemeSettings) => void;
  onImportBgImage: (file: File) => Promise<void>;
  onClearBgImage: () => Promise<void>;
  onImportAudio: (file: File) => Promise<void>;
  onClearAudio: () => Promise<void>;
  onResetTheme: () => Promise<void>;
}

export function SettingsView({
  vinylCount,
  logsCount,
  archivesCount,
  hasCustomApi,
  apiSummaryLabel,
  onOpenApiSettings,
  onOpenBackup,
  themeSettings,
  onUpdateTheme,
  onImportBgImage,
  onClearBgImage,
  onImportAudio,
  onClearAudio,
  onResetTheme,
}: SettingsViewProps) {
  const bgInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const [themeFeedback, setThemeFeedback] = useState<string | null>(null);
  const [themeError, setThemeError] = useState<string | null>(null);
  const [isSpecModalOpen, setIsSpecModalOpen] = useState(false);
  const [copiedWhich, setCopiedWhich] = useState<"spec" | "json" | null>(null);

  const zodiacInfo = getCurrentChineseZodiacInfo();
  const autoSolar = detectCurrentSolarTerm();
  const activeSolar =
    SOLAR_TERMS.find((t) => t.id === themeSettings.solarTermOverride) || autoSolar;

  function showNotice(msg: string) {
    setThemeError(null);
    setThemeFeedback(msg);
  }

  function showErr(msg: string) {
    setThemeFeedback(null);
    setThemeError(msg);
  }

  async function handleBgFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/\.(jpe?g|png|webp)$/i.test(file.name) && !file.type.startsWith("image/")) {
      showErr("背景图仅支持 JPG、PNG 或 WebP 格式。");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showErr("背景图文件超过 2 MB 上限，请压缩后再导入。");
      return;
    }
    try {
      await onImportBgImage(file);
      showNotice(`已导入背景图片「${file.name}」`);
    } catch (err) {
      showErr(err instanceof Error ? err.message : "背景图片导入失败。");
    }
  }

  async function handleAudioFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/\.(mp3|wav|ogg)$/i.test(file.name) && !file.type.startsWith("audio/")) {
      showErr("背景音乐仅支持 MP3、WAV 或 OGG 格式。");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      showErr("音频文件超过 3 MB 上限，请裁剪或降低码率后再导入。");
      return;
    }
    try {
      await onImportAudio(file);
      showNotice(`已导入背景音乐「${file.name}」，并自动开启播放`);
    } catch (err) {
      showErr(err instanceof Error ? err.message : "音频导入失败。");
    }
  }

  async function handleJsonImportChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 256 * 1024) {
      showErr("主题 JSON 文件过大（需 ≤ 256 KB）。");
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as CustomThemeTokens;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("无效的主题 JSON 对象。");
      }
      const allowedEffects = new Set(["none", "snow", "embers", "petals", "fireflies", "leaves"]);
      const sanitized: CustomThemeTokens = {
        name: typeof parsed.name === "string" ? parsed.name.slice(0, 40) : file.name,
        colorMode:
          parsed.colorMode === "light" || parsed.colorMode === "dark" || parsed.colorMode === "system"
            ? parsed.colorMode
            : undefined,
        accentColor: typeof parsed.accentColor === "string" ? parsed.accentColor : undefined,
        surfaceTint: typeof parsed.surfaceTint === "string" ? parsed.surfaceTint : undefined,
        canvasTint: typeof parsed.canvasTint === "string" ? parsed.canvasTint : undefined,
        inkColor: typeof parsed.inkColor === "string" ? parsed.inkColor : undefined,
        effectType:
          typeof parsed.effectType === "string" && allowedEffects.has(parsed.effectType)
            ? parsed.effectType
            : "none",
        fontFamily:
          parsed.fontFamily === "sans" || parsed.fontFamily === "serif" || parsed.fontFamily === "mono"
            ? parsed.fontFamily
            : undefined,
        fontSize:
          parsed.fontSize === "sm" ||
          parsed.fontSize === "md" ||
          parsed.fontSize === "lg" ||
          parsed.fontSize === "xl"
            ? parsed.fontSize
            : undefined,
      };
      onUpdateTheme((prev) => ({
        ...prev,
        preset: "custom",
        colorMode: sanitized.colorMode || prev.colorMode,
        fontFamily: sanitized.fontFamily || prev.fontFamily,
        fontSize: sanitized.fontSize || prev.fontSize,
        customTokens: sanitized,
      }));
      showNotice(`已导入并应用自定义主题「${sanitized.name || "自定义"}」`);
    } catch {
      showErr("主题 JSON 解析失败，请对照下方规范检查字段格式。");
    }
  }

  function downloadTextFile(content: string, filename: string, mime = "text/plain;charset=utf-8") {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function downloadThemeJson(data: CustomThemeTokens, filename: string) {
    downloadTextFile(
      JSON.stringify(data, null, 2),
      filename,
      "application/json;charset=utf-8"
    );
  }

  const sampleJsonText = JSON.stringify(buildSampleThemeTemplateJson(), null, 2);

  const customSpecGuideText = `GrooveLog 自定义主题与文件参数标准

1. 背景图片标准
- 支持格式：.jpg / .jpeg / .png / .webp
- 建议分辨率：>= 1920 x 1080（横屏或竖屏壁纸自适应居中裁切）
- 单文件上限：<= 2 MB
- 提示：导入后可通过「背景暗度遮罩」滑块调整对比度，确保文字清晰可读。

2. 背景音乐标准
- 支持格式：.mp3 / .wav / .ogg
- 建议码率：128 - 192 kbps，推荐使用可无缝循环的环境音或轻音乐
- 单文件上限：<= 3 MB
- 提示：导入后自动替换内置合成轻音乐并保持原速循环播放。

3. 风格配置 JSON 标准
- 格式要求：纯 JSON 对象（UTF-8），单文件 <= 256 KB
- 可选字段说明：
  * name: 风格名称（字符串，最多 40 字）
  * colorMode: "light" | "dark" | "system"
  * accentColor: 主题强调色（HEX，例如 "#D97706"）
  * canvasTint: 页面背景底色（HEX，例如 "#14110F"）
  * surfaceTint: 卡片表面底色（HEX，例如 "#1E1916"）
  * inkColor: 主文字颜色（HEX，例如 "#F5EFE6"）
  * effectType: "none" | "snow" | "embers" | "petals" | "fireflies" | "leaves"
  * fontFamily: "sans" | "serif" | "mono"
  * fontSize: "sm" | "md" | "lg" | "xl"

4. JSON 示例模板
${sampleJsonText}`;

  async function handleCopyText(text: string, which: "spec" | "json") {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setCopiedWhich(which);
    setTimeout(() => {
      setCopiedWhich((prev) => (prev === which ? null : prev));
    }, 2000);
  }

  const presetOptions: Array<{
    id: ThemePresetId;
    title: string;
    subtitle: string;
  }> = [
    { id: "minimal", title: "极简唱片馆", subtitle: "默认中性石板色调" },
    { id: "christmas", title: "圣诞冬夜", subtitle: "松绿浆果 · 飘雪 · 八音盒" },
    { id: "cny", title: zodiacInfo.label, subtitle: "朱红鎏金 · 暖光 · 东方五声" },
    { id: "solar", title: `二十四节气 · ${activeSolar.name}`, subtitle: activeSolar.tagline },
    {
      id: "custom",
      title: themeSettings.customTokens?.name || "自定义导入风格",
      subtitle: themeSettings.hasCustomBgImage || themeSettings.customTokens?.accentColor
        ? "已应用个人导入配色/背景"
        : "支持导入图片、音乐与 JSON",
    },
  ];

  const colorModes: Array<{ id: ColorModeSetting; label: string; icon: typeof Sun }> = [
    { id: "system", label: "跟随系统", icon: SunMoon },
    { id: "light", label: "白天模式", icon: Sun },
    { id: "dark", label: "黑夜模式", icon: Moon },
  ];

  const fontFamilies: Array<{ id: ThemeFontFamily; label: string; sample: string }> = [
    { id: "sans", label: "现代黑体", sample: "黑胶 Aa" },
    { id: "serif", label: "人文宋体", sample: "黑胶 Aa" },
    { id: "mono", label: "档案等宽", sample: "LP 33" },
  ];

  const fontSizes: Array<{ id: ThemeFontSize; label: string }> = [
    { id: "sm", label: "紧凑" },
    { id: "md", label: "标准" },
    { id: "lg", label: "舒适" },
    { id: "xl", label: "大字" },
  ];

  return (
    <section className="max-w-3xl mx-auto px-4 md:px-6 py-5 md:py-8 space-y-5">
      <div className="pb-5 border-b border-[#E2E5EA]">
        <h1 className="font-display text-2xl md:text-3xl font-bold text-[#111318] tracking-tight flex items-center gap-2.5">
          <Settings className="w-6 h-6 text-[#2557D6]" />
          <span>设置与数据管理</span>
        </h1>
        <p className="mt-1 text-sm text-[#5B6270]">
          配置国内外多模型 API 接口、个性化界面风格与特效音乐、本地备份及桌面 App 安装
        </p>
      </div>

      <div className="space-y-4">
        {/* 1. Multi-Provider API Settings */}
        <div className="bg-white border border-[#E2E5EA] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#EEF4FF] text-[#2557D6] flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-[#111318]">
                API 接口与模型通道
              </h2>
              <p className="mt-1 text-xs text-[#5B6270] leading-relaxed">
                {hasCustomApi
                  ? `当前已启用「${apiSummaryLabel}」（仅保存于本机浏览器），支持切换站点默认 Gemini、中国国内主流 API 与国外主流 API。`
                  : "当前使用站点默认 Gemini 接口。点击右侧可配置现有 Gemini、国内主流（豆包 / DeepSeek / 通义 / 智谱 / Kimi）或国外主流（OpenAI / Claude）接口。"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenApiSettings}
            className={`min-h-[44px] px-4 py-2 rounded-lg border text-sm font-medium inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer transition-colors ${
              hasCustomApi
                ? "border-[#2557D6] bg-[#EEF4FF] text-[#2557D6]"
                : "border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] text-[#111318]"
            }`}
          >
            <KeyRound className="w-4 h-4" />
            <span>{hasCustomApi ? "API 接口 · 已配置" : "管理 API 接口"}</span>
          </button>
        </div>

        {/* 2. Interface Theme, Festival/Solar Presets, Fonts, Custom Import & Ambient Effects/Music */}
        <div className="bg-white border border-[#E2E5EA] rounded-2xl p-5 space-y-5">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#EEF4FF] text-[#2557D6] flex items-center justify-center shrink-0">
                <Palette className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-base font-semibold text-[#111318]">
                  界面风格与视听氛围设置
                </h2>
                <p className="mt-0.5 text-xs text-[#5B6270]">
                  支持节日 / 农历生肖 / 24 节气主题、昼夜模式、字体字号、自定义素材导入以及页面特效与氛围音乐
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                void onResetTheme().then(() => showNotice("已恢复默认极简风格"));
              }}
              className="min-h-[34px] px-3 py-1 rounded-lg border border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] text-xs font-medium text-[#5B6270] hover:text-[#111318] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>恢复默认风格</span>
            </button>
          </div>

          {themeFeedback && (
            <div className="p-3 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534] text-xs flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{themeFeedback}</span>
            </div>
          )}

          {themeError && (
            <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs">
              {themeError}
            </div>
          )}

          {/* a. Style Presets */}
          <div className="space-y-2.5">
            <label className="block text-xs font-semibold text-[#111318]">
              风格主题（中外节日 / 中国农历生肖 / 二十四节气 / 自定义）
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {presetOptions.map((opt) => {
                const active = themeSettings.preset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateTheme((prev) => ({ ...prev, preset: opt.id }))
                    }
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? "border-[#2557D6] bg-[#EEF4FF]"
                        : "border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0]"
                    }`}
                  >
                    <span className="block text-xs font-semibold text-[#111318] truncate">
                      {opt.title}
                    </span>
                    <span className="block text-[11px] text-[#5B6270] mt-0.5 truncate">
                      {opt.subtitle}
                    </span>
                  </button>
                );
              })}
            </div>

            {themeSettings.preset === "solar" && (
              <div className="pt-1 flex flex-col sm:flex-row sm:items-center gap-2">
                <label
                  htmlFor="solar-term-select"
                  className="text-xs text-[#5B6270] shrink-0"
                >
                  节气切换（当前自动识别为「{autoSolar.name}」）：
                </label>
                <select
                  id="solar-term-select"
                  value={themeSettings.solarTermOverride}
                  onChange={(e) =>
                    onUpdateTheme((prev) => ({
                      ...prev,
                      solarTermOverride: e.target.value,
                    }))
                  }
                  className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white text-xs text-[#111318] focus:outline-none focus:border-[#2557D6]"
                >
                  <option value="">自动匹配今日节气（{autoSolar.name}）</option>
                  {SOLAR_TERMS.map((term) => (
                    <option key={term.id} value={term.id}>
                      {term.name} · {term.tagline}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* b. Day / Night Mode & c. Font Family + Font Size */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#E2E5EA]">
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[#111318]">
                昼夜显示主题
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {colorModes.map((m) => {
                  const Icon = m.icon;
                  const active = themeSettings.colorMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        onUpdateTheme((prev) => ({ ...prev, colorMode: m.id }))
                      }
                      className={`min-h-[38px] px-2 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                        active
                          ? "border-[#2557D6] bg-[#2557D6] text-white"
                          : "border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] text-[#111318]"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[#111318] flex items-center gap-1.5">
                <Type className="w-3.5 h-3.5 text-[#5B6270]" />
                <span>字体与字号</span>
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {fontFamilies.map((f) => {
                  const active = themeSettings.fontFamily === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() =>
                        onUpdateTheme((prev) => ({ ...prev, fontFamily: f.id }))
                      }
                      className={`min-h-[38px] px-2 py-1 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                        active
                          ? "border-[#2557D6] bg-[#EEF4FF] text-[#2557D6]"
                          : "border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] text-[#111318]"
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {fontSizes.map((s) => {
                  const active = themeSettings.fontSize === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() =>
                        onUpdateTheme((prev) => ({ ...prev, fontSize: s.id }))
                      }
                      className={`min-h-[34px] px-2 py-1 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                        active
                          ? "border-[#2557D6] bg-[#2557D6] text-white"
                          : "border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] text-[#5B6270]"
                      }`}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* e. Effects & Ambient Music Controls */}
          <div className="pt-3 border-t border-[#E2E5EA] space-y-3">
            <span className="block text-xs font-semibold text-[#111318]">
              风格特效与氛围背景音乐
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles className="w-4 h-4 text-[#2557D6] shrink-0" />
                  <div className="min-w-0">
                    <span className="block text-xs font-medium text-[#111318]">
                      页面粒子特效
                    </span>
                    <span className="block text-[11px] text-[#5B6270] truncate">
                      雪花 / 金烁 / 花瓣 / 萤火 / 落叶
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={themeSettings.effectsEnabled}
                  onClick={() =>
                    onUpdateTheme((prev) => ({
                      ...prev,
                      effectsEnabled: !prev.effectsEnabled,
                    }))
                  }
                  className={`min-h-[32px] px-3 rounded-lg text-xs font-medium cursor-pointer shrink-0 transition-colors ${
                    themeSettings.effectsEnabled
                      ? "bg-[#2557D6] text-white"
                      : "bg-white border border-[#E2E5EA] text-[#5B6270]"
                  }`}
                >
                  {themeSettings.effectsEnabled ? "已开启" : "已关闭"}
                </button>
              </div>

              <div className="p-3 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    {themeSettings.musicEnabled ? (
                      <Volume2 className="w-4 h-4 text-[#2557D6] shrink-0" />
                    ) : (
                      <VolumeX className="w-4 h-4 text-[#5B6270] shrink-0" />
                    )}
                    <div className="min-w-0">
                      <span className="block text-xs font-medium text-[#111318]">
                        主题氛围音乐
                      </span>
                      <span className="block text-[11px] text-[#5B6270] truncate">
                        {themeSettings.hasCustomAudio
                          ? `自定义：${themeSettings.customAudioName || "本地音频"}`
                          : "内置随主题自适应轻音乐"}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={themeSettings.musicEnabled}
                    onClick={() =>
                      onUpdateTheme((prev) => ({
                        ...prev,
                        musicEnabled: !prev.musicEnabled,
                      }))
                    }
                    className={`min-h-[32px] px-3 rounded-lg text-xs font-medium cursor-pointer shrink-0 transition-colors ${
                      themeSettings.musicEnabled
                        ? "bg-[#2557D6] text-white"
                        : "bg-white border border-[#E2E5EA] text-[#5B6270]"
                    }`}
                  >
                    {themeSettings.musicEnabled ? "播放中" : "已静音"}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-[#5B6270] shrink-0">音量</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(themeSettings.musicVolume * 100)}
                    onChange={(e) =>
                      onUpdateTheme((prev) => ({
                        ...prev,
                        musicVolume: Number(e.target.value) / 100,
                      }))
                    }
                    aria-label="氛围音乐音量"
                    className="w-full accent-[#2557D6] cursor-pointer"
                  />
                  <span className="text-[11px] font-mono tabular-nums text-[#5B6270] w-8 text-right shrink-0">
                    {Math.round(themeSettings.musicVolume * 100)}%
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* d. Custom Import & Popup Spec Sheet Trigger */}
          <div className="pt-3 border-t border-[#E2E5EA] space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="min-w-0">
                <span className="block text-xs font-semibold text-[#111318]">
                  自定义背景、音乐与 JSON 主题
                </span>
                <span className="block text-[11px] text-[#5B6270] mt-0.5">
                  导入本地壁纸、循环音乐或自定义配色 JSON，参数规范与示例请查看弹窗
                </span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setIsSpecModalOpen(true)}
                  className="min-h-[34px] px-3 py-1.5 rounded-lg border border-[#2557D6]/30 bg-[#EEF4FF] hover:bg-[#E0ECFF] text-[11px] font-medium text-[#2557D6] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>参数标准与示例</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadThemeJson(
                      {
                        name: themeSettings.customTokens?.name || `GrooveLog-${themeSettings.preset}`,
                        colorMode: themeSettings.colorMode,
                        accentColor: themeSettings.customTokens?.accentColor,
                        canvasTint: themeSettings.customTokens?.canvasTint,
                        surfaceTint: themeSettings.customTokens?.surfaceTint,
                        inkColor: themeSettings.customTokens?.inkColor,
                        effectType: themeSettings.customTokens?.effectType || "none",
                        fontFamily: themeSettings.fontFamily,
                        fontSize: themeSettings.fontSize,
                      },
                      "groovelog-current-theme.json"
                    )
                  }
                  className="min-h-[34px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#F6F7F8] text-[11px] font-medium text-[#5B6270] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>导出当前配置</span>
                </button>
              </div>
            </div>

            {/* Hidden File Inputs */}
            <input
              ref={bgInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              onChange={(e) => void handleBgFileChange(e)}
              className="hidden"
            />
            <input
              ref={audioInputRef}
              type="file"
              accept=".mp3,.wav,.ogg,audio/mpeg,audio/wav,audio/ogg"
              onChange={(e) => void handleAudioFileChange(e)}
              className="hidden"
            />
            <input
              ref={jsonInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleJsonImportChange(e)}
              className="hidden"
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => bgInputRef.current?.click()}
                  className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E5EA] bg-white hover:bg-[#F6F7F8] text-xs font-medium text-[#111318] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-[#2557D6]" />
                  <span className="truncate">
                    {themeSettings.hasCustomBgImage ? "更换背景图" : "导入背景图片"}
                  </span>
                </button>
                {themeSettings.hasCustomBgImage && (
                  <button
                    type="button"
                    aria-label="移除自定义背景图"
                    onClick={() =>
                      void onClearBgImage().then(() => showNotice("已移除自定义背景图"))
                    }
                    className="min-w-[40px] min-h-[40px] rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E5EA] bg-white hover:bg-[#F6F7F8] text-xs font-medium text-[#111318] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Music className="w-3.5 h-3.5 text-[#2557D6]" />
                  <span className="truncate">
                    {themeSettings.hasCustomAudio ? "更换背景音乐" : "导入背景音乐"}
                  </span>
                </button>
                {themeSettings.hasCustomAudio && (
                  <button
                    type="button"
                    aria-label="移除自定义音乐"
                    onClick={() =>
                      void onClearAudio().then(() => showNotice("已移除自定义背景音乐"))
                    }
                    className="min-w-[40px] min-h-[40px] rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => jsonInputRef.current?.click()}
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E5EA] bg-white hover:bg-[#F6F7F8] text-xs font-medium text-[#111318] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-[#2557D6]" />
                <span>导入主题 JSON</span>
              </button>
            </div>

            {themeSettings.hasCustomBgImage && (
              <div className="p-3 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] flex items-center gap-3">
                <span className="text-xs text-[#5B6270] shrink-0">
                  背景暗度遮罩（{themeSettings.customBgName || "已载入背景图"}）
                </span>
                <input
                  type="range"
                  min={15}
                  max={85}
                  value={Math.round(themeSettings.overlayOpacity * 100)}
                  onChange={(e) =>
                    onUpdateTheme((prev) => ({
                      ...prev,
                      overlayOpacity: Number(e.target.value) / 100,
                    }))
                  }
                  aria-label="背景遮罩暗度"
                  className="w-full accent-[#2557D6] cursor-pointer"
                />
                <span className="text-xs font-mono tabular-nums text-[#5B6270] w-9 text-right shrink-0">
                  {Math.round(themeSettings.overlayOpacity * 100)}%
                </span>
              </div>
            )}
          </div>
        </div>

        {/* 3. Local Backup & Restore */}
        <div className="bg-white border border-[#E2E5EA] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#F6F7F8] text-[#111318] border border-[#E2E5EA] flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-[#111318]">
                本地备份与迁移
              </h2>
              <p className="mt-1 text-xs text-[#5B6270] leading-relaxed tabular-nums">
                当前本地库已保存 {vinylCount} 张唱片、{logsCount} 条聆听记录、{archivesCount} 份艺人/系列档案。支持导出完整 JSON 备份或跨设备导入恢复。
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenBackup}
            className="min-h-[44px] px-4 py-2 rounded-lg border border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] text-sm font-medium text-[#111318] inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer transition-colors"
          >
            <Database className="w-4 h-4 text-[#5B6270]" />
            <span>备份与恢复</span>
          </button>
        </div>

        {/* 4. Install PWA to Home Screen */}
        <div className="bg-white border border-[#E2E5EA] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#F6F7F8] text-[#2557D6] border border-[#E2E5EA] flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-[#111318]">
                添加到桌面 App
              </h2>
              <p className="mt-1 text-xs text-[#5B6270] leading-relaxed">
                将 GrooveLog 安装至手机主屏幕或桌面，支持独立全屏启动及离线浏览已缓存的藏品架与 Checklist。
              </p>
            </div>
          </div>

          <div className="shrink-0">
            <PWAInstallButton />
          </div>
        </div>
      </div>

      {/* Custom Theme File Specification & Copy/Export Modal */}
      {isSpecModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="custom-spec-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsSpecModalOpen(false);
          }}
        >
          <div className="w-full max-w-lg max-h-[88dvh] bg-white border border-[#E2E5EA] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E5EA] flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h2
                  id="custom-spec-modal-title"
                  className="font-display text-base font-bold text-[#111318]"
                >
                  自定义主题与文件参数标准
                </h2>
                <p className="text-[11px] text-[#5B6270] mt-0.5">
                  可直接复制参数说明 / 示例模板，或导出为本地文件进行编辑
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsSpecModalOpen(false)}
                aria-label="关闭参数说明弹窗"
                className="w-9 h-9 rounded-full bg-[#F6F7F8] hover:bg-[#EBEDF0] text-[#5B6270] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-xs text-[#5B6270] leading-relaxed">
              <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#E2E5EA] space-y-2 break-words">
                <p className="font-semibold text-[#111318]">1. 背景图片标准</p>
                <p>
                  支持 <span className="font-mono">.jpg / .jpeg / .png / .webp</span>，建议分辨率{" "}
                  <span className="font-mono">≥ 1920 × 1080</span>（横竖屏壁纸自适应居中裁切），单文件{" "}
                  <span className="font-mono">≤ 2 MB</span>；导入后可通过「背景暗度遮罩」确保文字高对比清晰可读。
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#E2E5EA] space-y-2 break-words">
                <p className="font-semibold text-[#111318]">2. 背景音乐标准</p>
                <p>
                  支持 <span className="font-mono">.mp3 / .wav / .ogg</span>，建议码率{" "}
                  <span className="font-mono">128–192 kbps</span>、无缝循环环境音，单文件{" "}
                  <span className="font-mono">≤ 3 MB</span>；导入后自动替换内置轻音乐并保持原速循环播放。
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#E2E5EA] space-y-2 break-words">
                <p className="font-semibold text-[#111318]">3. 风格配置 JSON 字段规范（≤ 256 KB）</p>
                <ul className="space-y-1 text-[11px] list-disc pl-4 break-words">
                  <li>
                    <span className="font-mono text-[#111318]">name</span>：风格名称（字符串，最多 40 字）
                  </li>
                  <li>
                    <span className="font-mono text-[#111318]">colorMode</span>：昼夜模式（light / dark / system）
                  </li>
                  <li>
                    <span className="font-mono text-[#111318]">accentColor</span>：主题强调色（HEX，如 #D97706）
                  </li>
                  <li>
                    <span className="font-mono text-[#111318]">canvasTint / surfaceTint / inkColor</span>：页面底色、卡片底色与主文字色（HEX）
                  </li>
                  <li>
                    <span className="font-mono text-[#111318]">effectType</span>：特效（none / snow / embers / petals / fireflies / leaves）
                  </li>
                  <li>
                    <span className="font-mono text-[#111318]">fontFamily / fontSize</span>：字体（sans / serif / mono）与字号（sm / md / lg / xl）
                  </li>
                </ul>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#111318]">
                    4. 可直接导入的 JSON 示例模板
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(sampleJsonText, "json")}
                    className="min-h-[28px] px-2.5 py-1 rounded-md border border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] text-[11px] font-medium text-[#111318] inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedWhich === "json" ? (
                      <>
                        <Check className="w-3 h-3 text-[#16A34A]" />
                        <span>已复制 JSON</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>复制 JSON</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-3 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] text-[11px] font-mono text-[#111318] whitespace-pre-wrap break-all select-all">
                  {sampleJsonText}
                </pre>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#E2E5EA] bg-[#F9FAFB] flex items-center justify-between gap-2 flex-wrap shrink-0">
              <button
                type="button"
                onClick={() => void handleCopyText(customSpecGuideText, "spec")}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] text-xs font-medium text-[#111318] inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedWhich === "spec" ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                    <span>已复制全部规范</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[#2557D6]" />
                    <span>复制全部规范文本</span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      customSpecGuideText,
                      "groovelog-custom-theme-spec.txt"
                    )
                  }
                  className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] text-xs font-medium text-[#111318] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>导出规范 (.txt)</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadThemeJson(
                      buildSampleThemeTemplateJson(),
                      "groovelog-theme-template.json"
                    )
                  }
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>导出模板 (.json)</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
