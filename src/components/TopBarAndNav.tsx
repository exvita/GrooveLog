import { BarChart3, Camera, Disc3, Sparkles, Users } from "lucide-react";
import type { NavTab } from "../types/vinyl";

interface TopBarAndNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenCapture: () => void;
}

const NAV_ITEMS: Array<{ id: NavTab; desktopLabel: string; mobileLabel: string; icon: typeof Disc3 }> = [
  { id: "shelf", desktopLabel: "藏品库", mobileLabel: "藏品", icon: Disc3 },
  { id: "artists", desktopLabel: "艺人·系列", mobileLabel: "艺人/系列", icon: Users },
  { id: "stats", desktopLabel: "听歌统计", mobileLabel: "统计", icon: BarChart3 },
  { id: "discover", desktopLabel: "猜你喜欢", mobileLabel: "推荐", icon: Sparkles },
];

export function TopBarAndNav({ activeTab, onSelectTab, onOpenCapture }: TopBarAndNavProps) {
  return (
    <>
      {/* Desktop Top Bar (3-zone contract: Wordmark — 4 Nav Links — 1 Primary CTA) */}
      <header className="hidden md:block sticky top-0 z-30 bg-[#F6F7F8]/92 backdrop-blur-md border-b border-[#E2E5EA]">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => onSelectTab("shelf")}
            className="font-display text-lg font-bold tracking-tight text-[#111318] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2557D6]"
          >
            GrooveLog
          </button>

          <nav aria-label="主导航" className="flex items-center gap-7">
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

          <div className="shrink-0">
            <button
              type="button"
              onClick={onOpenCapture}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] text-white text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer active:scale-[0.98]"
            >
              <Camera className="w-4 h-4 shrink-0" />
              <span>拍照加碟</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Compact Top Header (52px) */}
      <header className="md:hidden sticky top-0 z-30 h-[52px] bg-[#F6F7F8]/92 backdrop-blur-md border-b border-[#E2E5EA] px-4 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => onSelectTab("shelf")}
          className="font-display text-base font-bold tracking-tight text-[#111318] whitespace-nowrap shrink-0 min-h-[44px] flex items-center"
        >
          GrooveLog
        </button>

        <button
          type="button"
          onClick={onOpenCapture}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-lg bg-[#2557D6] active:bg-[#1D46B3] text-white text-xs font-medium whitespace-nowrap shrink-0 transition-transform active:scale-[0.98]"
        >
          <Camera className="w-4 h-4 shrink-0" />
          <span>拍照加碟</span>
        </button>
      </header>

      {/* Mobile Fixed Bottom Tab Bar (64px) — combined sticky height < 15% of viewport */}
      <nav
        aria-label="移动端底部导航"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E2E5EA] pb-safe"
      >
        <div className="grid grid-cols-4 h-16 items-center">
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
