import { Share, Smartphone, X } from "lucide-react";
import { useState } from "react";
import { useOnlineStatus, usePWAInstall } from "../hooks/usePWAInstall";
import { useScrollLock } from "../hooks/useScrollLock";

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useScrollLock(showGuide);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] text-sm font-medium text-[#111318] inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
      >
        <Smartphone className="w-4 h-4 text-[#2557D6]" />
        <span>安装到手机桌面</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] text-sm font-medium text-[#111318] inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
      >
        <Smartphone className="w-4 h-4 text-[#2557D6]" />
        <span>添加到桌面 App</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/50 backdrop-blur-xs p-0 md:p-4 overscroll-contain">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="添加到桌面 App 指南"
            className="w-full md:max-w-md bg-white rounded-t-3xl md:rounded-2xl border border-[#E2E5EA] p-5 space-y-4 pb-safe"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#111318]">
                作为独立 App 安装到桌面
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="关闭"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[#5B6270] hover:text-[#111318] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <div className="text-sm text-[#272B33] space-y-2.5 leading-relaxed">
                <p>在 iPhone / iPad 的 Safari 浏览器中按以下两步操作即可像原生 App 一样从桌面全屏秒开：</p>
                <p>
                  1. 点击 Safari 底部工具栏的 <strong>分享按钮</strong>（<Share className="w-3.5 h-3.5 inline -mt-0.5 text-[#2557D6]" />）。
                </p>
                <p>
                  2. 向下滑动菜单并选择 <strong>「添加到主屏幕」</strong>，确认添加即可。
                </p>
              </div>
            ) : (
              <div className="text-sm text-[#272B33] space-y-2.5 leading-relaxed">
                <p>本应用支持 PWA 独立安装模式，安装后可隐藏浏览器地址栏并离线查看已缓存的唱片、艺术家生平与 Checklist：</p>
                <p>1. 点击浏览器右上角菜单，选择 <strong>「安装应用」</strong> 或 <strong>「添加到主屏幕」</strong>。</p>
                <p>2. 若当前正处于嵌套预览框内，请先用浏览器新标签页直接打开网页后再安装。</p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[44px] py-2 rounded-lg bg-[#2557D6] text-white text-sm font-medium cursor-pointer"
            >
              知道了
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineBanner() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="bg-[#FFFBEB] border-b border-[#FDE68A] text-[#92400E] px-4 py-2 text-xs text-center font-medium"
    >
      当前处于离线模式 — 藏品架、已缓存的艺术家档案与清单均可正常浏览，拍照识图需联网使用
    </div>
  );
}
