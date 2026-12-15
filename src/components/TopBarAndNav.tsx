import { BarChart3, Camera, Disc3, Edit3, ImagePlus, Settings, Sparkles, Users } from "lucide-react";
import { useRef } from "react";
import type { ChangeEvent } from "react";
import { useThemeRuntime } from "../lib/themeContext";
import type { NavTab } from "../types/vinyl";

interface TopBarAndNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenManualCapture: () => void;
  onDirectImageFile: (file: File) => void;
}

const NAV_ITEMS: Array<{ id: NavTab; desktopLabel: string; mobileLabel: string; icon: typeof Disc3 }> = [
  { id: "shelf", desktopLabel: "藏品库", mobileLabel: "藏品", icon: Disc3 },
  { id: "artists", desktopLabel: "艺人·系列", mobileLabel: "艺人/系列", icon: Users },
  { id: "stats", desktopLabel: "听歌统计", mobileLabel: "统计", icon: BarChart3 },
  { id: "discover", desktopLabel: "猜你喜欢", mobileLabel: "推荐", icon: Sparkles },
  { id: "settings", desktopLabel: "设置", mobileLabel: "设置", icon: Settings },
];

export function TopBarAndNav({
  activeTab,
  onSelectTab,
  onOpenManualCapture,
  onDirectImageFile,
}: TopBarAndNavProps) {
  const directCameraInputRef = useRef<HTMLInputElement>(null);
  const directAlbumInputRef = useRef<HTMLInputElement>(null);
  const { preset, effectsEnabled } = useThemeRuntime();

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) {
      onDirectImageFile(file);
    }
  }

  function renderBrandBadge() {
    if (preset === "cny") {
      return (
        <span
          aria-label="丙午马年"
          title="丙午马年 · 天马听歌时"
          className="gl-cny-seal ml-1.5 px-1.5 py-0.5 rounded-[4px] text-[10px] font-bold leading-none tracking-wider shrink-0"
        >
          丙午
        </span>
      );
    }
    if (preset === "christmas") {
      return (
        <span
          aria-hidden="true"
          title="Winter Vinyl · 冬夜暖炉"
          className="ml-1.5 text-[11px] font-medium text-[#2557D6] tracking-wide shrink-0"
        >
          ❄
        </span>
      );
    }
    return null;
  }

  function renderHeaderTrim() {
    if (preset === "christmas") {
      return (
        <div
          aria-hidden="true"
          className={`gl-christmas-lights ${effectsEnabled ? "gl-christmas-lights-twinkle" : ""}`}
        />
      );
    }
    if (preset === "cny") {
      return <div aria-hidden="true" className="gl-cny-trim" />;
    }
    return null;
  }

  return (
    <>
      {/* Direct Camera Capture Input */}
      <input
        ref={directCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Direct Album / File Picker Input (triggers native OS Photo Library / Camera / Files menu directly) */}
      <input
        ref={directAlbumInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Desktop Top Bar */}
      <header className="hidden md:block sticky top-0 z-30 bg-[#F6F7F8]/92 backdrop-blur-md border-b border-[#E2E5EA]">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => onSelectTab("shelf")}
            className="font-display text-lg font-bold tracking-tight text-[#111318] whitespace-nowrap shrink-0 cursor-pointer flex items-center focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2557D6]"
          >
            <span>GrooveLog</span>
            {renderBrandBadge()}
          </button>

          <nav aria-label="主导航" className="flex items-center gap-6">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2557D6] ${
                    isActive
                      ? "text-[#111318]"
                      : "text-[#5B6270] hover:text-[#111318]"
                  }`}
                >
                  {item.desktopLabel}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 right-0 -bottom-[1px] h-[2px] bg-[#2557D6]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenManualCapture}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] text-[#5B6270] hover:text-[#111318] text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5 shrink-0" />
              <span>手动录入</span>
            </button>

            <button
              type="button"
              onClick={() => directAlbumInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] text-[#111318] text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <ImagePlus className="w-4 h-4 text-[#5B6270] shrink-0" />
              <span>相册上传</span>
            </button>

            <button
              type="button"
              onClick={() => directCameraInputRef.current?.click()}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] text-white text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer active:scale-[0.98]"
            >
              <Camera className="w-4 h-4 shrink-0" />
              <span>拍照加碟</span>
            </button>
          </div>
        </div>
        {renderHeaderTrim()}
      </header>

      {/* Mobile Compact Top Header (52px) */}
      <header className="md:hidden sticky top-0 z-30 bg-[#F6F7F8]/92 backdrop-blur-md border-b border-[#E2E5EA]">
        <div className="h-[52px] px-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onSelectTab("shelf")}
            className="font-display text-base font-bold tracking-tight text-[#111318] whitespace-nowrap shrink-0 min-h-[44px] flex items-center"
          >
            <span>GrooveLog</span>
            {renderBrandBadge()}
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => directAlbumInputRef.current?.click()}
              aria-label="从相册或文件选择封面"
              className="inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#E2E5EA] bg-white active:bg-[#EBEDF0] text-[#111318] text-xs font-medium whitespace-nowrap shrink-0"
            >
              <ImagePlus className="w-3.5 h-3.5 text-[#5B6270] shrink-0" />
              <span>相册</span>
            </button>

            <button
              type="button"
              onClick={() => directCameraInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg bg-[#2557D6] active:bg-[#1D46B3] text-white text-xs font-medium whitespace-nowrap shrink-0 transition-transform active:scale-[0.98]"
            >
              <Camera className="w-3.5 h-3.5 shrink-0" />
              <span>拍照加碟</span>
            </button>
          </div>
        </div>
        {renderHeaderTrim()}
      </header>

      {/* Mobile Fixed Bottom Tab Bar (5 tabs: Shelf / Artists / Stats / Discover / Settings) */}
      <nav
        aria-label="移动端底部导航"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E2E5EA] pb-safe"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`min-h-[44px] h-full flex flex-col items-center justify-center gap-1 transition-colors ${
                  isActive ? "text-[#2557D6]" : "text-[#5B6270]"
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={isActive ? 2.2 : 1.75} />
                <span className="text-[11px] font-medium leading-none whitespace-nowrap">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
