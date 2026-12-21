import { Download, Loader2, Maximize2, RefreshCw, Share2, Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useScrollLock } from "../hooks/useScrollLock";
import { buildApiUrl } from "../lib/apiClient";
import {
  generateGrid3x3Poster,
  generateSingleVinylPoster,
} from "../lib/posterGenerator";
import type {
  PosterGridSize,
  PosterOutput,
  PosterTheme,
} from "../lib/posterGenerator";
import { useThemeRuntime } from "../lib/themeContext";
import type { VinylRecord } from "../types/vinyl";

type GridSelectionMode = "most_played" | "recent" | "random";

function getDefaultTitleForGridSize(size: PosterGridSize): string {
  if (size === "2x2") return "我的黑胶四宫格";
  if (size === "4x4") return "我的黑胶十六宫格";
  return "我的黑胶九宫格";
}

function getGridSizeDisplayLabel(size: PosterGridSize): string {
  if (size === "2x2") return "2×2";
  if (size === "4x4") return "4×4";
  return "3×3";
}

interface PosterExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: "grid3x3" | "single";
  vinyls: VinylRecord[];
  singleVinyl?: VinylRecord | null;
  initialGridSize?: PosterGridSize;
}

function detectIosLikeDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (/iPad|iPhone|iPod/i.test(ua)) return true;
  return navigator.platform === "MacIntel" && (navigator.maxTouchPoints || 0) > 1;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("读取图片数据失败"));
    };
    reader.onerror = () => reject(new Error("读取图片数据失败"));
    reader.readAsDataURL(blob);
  });
}

export function PosterExportModal({
  isOpen,
  onClose,
  mode,
  vinyls,
  singleVinyl,
  initialGridSize = "3x3",
}: PosterExportModalProps) {
  const { preset: activeSiteTheme } = useThemeRuntime();
  const [theme, setTheme] = useState<PosterTheme>("editorial");
  const [gridSize, setGridSize] = useState<PosterGridSize>(initialGridSize);
  const [gridMode, setGridMode] = useState<GridSelectionMode>("most_played");
  const [gridTitle, setGridTitle] = useState(() =>
    getDefaultTitleForGridSize(initialGridSize)
  );
  const [showCaptions, setShowCaptions] = useState(true);
  const [randomSeed, setRandomSeed] = useState(0);
  const [posterOutput, setPosterOutput] = useState<PosterOutput | null>(null);
  const [preparedDownloadUrl, setPreparedDownloadUrl] = useState<string | null>(null);
  const [isPreparingHttpFile, setIsPreparingHttpFile] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isFullscreenPreview, setIsFullscreenPreview] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);
  const prevOpenRef = useRef(false);

  useScrollLock(isOpen);

  const cellCount = gridSize === "2x2" ? 4 : gridSize === "4x4" ? 16 : 9;

  function applyGridSizeChange(nextSize: PosterGridSize) {
    setGridSize(nextSize);
    setGridTitle((prev) => {
      if (
        prev === "我的黑胶四宫格" ||
        prev === "我的黑胶九宫格" ||
        prev === "我的黑胶十六宫格"
      ) {
        return getDefaultTitleForGridSize(nextSize);
      }
      return prev;
    });
  }

  useEffect(() => {
    if (isOpen && !prevOpenRef.current) {
      if (activeSiteTheme === "christmas") {
        setTheme("christmas");
      } else if (activeSiteTheme === "cny") {
        setTheme("cny");
      }
      applyGridSizeChange(initialGridSize);
    }
    prevOpenRef.current = isOpen;
  }, [isOpen, activeSiteTheme, initialGridSize]);

  const isIos = useMemo(() => detectIosLikeDevice(), []);

  const totalSpins = useMemo(
    () => vinyls.reduce((acc, v) => acc + (v.playCount || 0), 0),
    [vinyls]
  );

  const gridItems = useMemo(() => {
    if (mode !== "grid3x3") return [];
    const list = [...vinyls];
    if (gridMode === "most_played") {
      return list
        .sort((a, b) => (b.playCount || 0) - (a.playCount || 0) || b.createdAt - a.createdAt)
        .slice(0, cellCount);
    }
    if (gridMode === "recent") {
      return list.sort((a, b) => b.createdAt - a.createdAt).slice(0, cellCount);
    }
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list.slice(0, cellCount);
  }, [mode, vinyls, gridMode, randomSeed, cellCount]);

  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename =
    mode === "single" && singleVinyl
      ? `groovelog-${singleVinyl.title.replace(/[^\p{L}\p{N}_-]+/gu, "-") || "vinyl"}-${dateStamp}.png`
      : `groovelog-${gridSize}-${dateStamp}.png`;

  useEffect(() => {
    return () => {
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
        activeObjectUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setIsFullscreenPreview(false);
      return;
    }
    let active = true;
    setIsGenerating(true);
    setErrorMessage(null);
    setSaveNotice(null);
    setPreparedDownloadUrl(null);

    const run = async () => {
      try {
        const output =
          mode === "single" && singleVinyl
            ? await generateSingleVinylPoster(singleVinyl, { theme })
            : await generateGrid3x3Poster(gridItems, {
                title: gridTitle,
                totalCollectionCount: vinyls.length,
                totalSpins,
                theme,
                showCaptions,
                gridSize,
              });
        if (!active) {
          URL.revokeObjectURL(output.objectUrl);
          return;
        }
        const prevUrl = activeObjectUrlRef.current;
        activeObjectUrlRef.current = output.objectUrl;
        setPosterOutput(output);
        if (prevUrl && prevUrl !== output.objectUrl) {
          setTimeout(() => URL.revokeObjectURL(prevUrl), 1000);
        }
      } catch (err) {
        if (active) {
          setErrorMessage(
            err instanceof Error ? err.message : "海报生成失败，请重试。"
          );
        }
      } finally {
        if (active) setIsGenerating(false);
      }
    };

    void run();
    return () => {
      active = false;
    };
  }, [
    isOpen,
    mode,
    singleVinyl,
    gridItems,
    gridTitle,
    gridSize,
    vinyls.length,
    totalSpins,
    theme,
    showCaptions,
  ]);

  // Pre-register a temporary HTTP GET PNG link so iOS Safari's native [显示]/[下载] sheet
  // receives a real HTTP image stream instead of a memory-bound blob: URL.
  useEffect(() => {
    if (!isOpen || !posterOutput) {
      setPreparedDownloadUrl(null);
      return;
    }
    let cancelled = false;
    let refreshTimer: number | null = null;

    const prepareHttpDownload = async () => {
      setIsPreparingHttpFile(true);
      try {
        const imageBase64 = await blobToDataUrl(posterOutput.blob);
        if (cancelled) return;
        const res = await fetch(buildApiUrl("/api/poster/prepare"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageBase64, filename }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { downloadUrl?: string };
        if (!cancelled && data.downloadUrl) {
          setPreparedDownloadUrl(data.downloadUrl);
          refreshTimer = window.setTimeout(() => {
            if (!cancelled) void prepareHttpDownload();
          }, 95_000);
        }
      } catch {
        // Offline or unreachable: fallback to blob / fullscreen long-press
      } finally {
        if (!cancelled) setIsPreparingHttpFile(false);
      }
    };

    void prepareHttpDownload();
    return () => {
      cancelled = true;
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
    };
  }, [isOpen, posterOutput, filename]);

  if (!isOpen) return null;

  const canShareFiles = (() => {
    if (!posterOutput || typeof navigator === "undefined" || typeof navigator.share !== "function") {
      return false;
    }
    try {
      const testFile = new File([posterOutput.blob], filename, { type: "image/png" });
      return typeof navigator.canShare === "function" && navigator.canShare({ files: [testFile] });
    } catch {
      return false;
    }
  })();

  const effectiveDownloadHref = preparedDownloadUrl || posterOutput?.objectUrl || "#";

  async function handleNativeSharePng() {
    if (!posterOutput) return;
    setSaveNotice(null);
    try {
      const file = new File([posterOutput.blob], filename, { type: "image/png" });
      await navigator.share({
        files: [file],
        title: mode === "single" && singleVinyl ? singleVinyl.title : gridTitle || "我的黑胶九宫格",
      });
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      setIsFullscreenPreview(true);
      setSaveNotice("系统分享暂不可用，已为您打开高清大图，长按图片即可「存储到“照片”」。");
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end md:items-center justify-center bg-black/55 backdrop-blur-xs overscroll-contain">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={
          mode === "single"
            ? "生成单张晒碟海报"
            : `生成 ${getGridSizeDisplayLabel(gridSize)} 黑胶海报`
        }
        className="w-full md:max-w-2xl bg-white rounded-t-3xl md:rounded-2xl border border-[#E2E5EA] max-h-[92dvh] flex flex-col overflow-hidden"
      >
        <div className="md:hidden w-10 h-1.5 bg-[#D1D5DB] rounded-full mx-auto mt-3 shrink-0" />

        <div className="px-5 py-4 border-b border-[#E2E5EA] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[#2557D6] shrink-0" />
            <h2 className="font-display text-base md:text-lg font-semibold text-[#111318] truncate">
              {mode === "single"
                ? "单张黑胶纪念海报"
                : `${getGridSizeDisplayLabel(gridSize)} 黑胶晒碟海报`}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[#5B6270] hover:text-[#111318] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto overscroll-contain flex-1 space-y-4 pb-safe">
          {/* Controls */}
          <div className="p-3.5 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-medium text-[#111318]">海报风格</span>
              <div className="flex items-center gap-1 p-1 bg-[#EBEDF0] rounded-lg flex-wrap">
                {(
                  [
                    { id: "editorial", label: "刊物浅色风" },
                    { id: "obsidian", label: "黑胶暗房风" },
                    { id: "christmas", label: "圣诞雪夜限定" },
                    { id: "cny", label: "丙午新春限定" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTheme(opt.id)}
                    className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                      theme === opt.id
                        ? "bg-white text-[#111318] shadow-xs"
                        : "text-[#5B6270]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {mode === "grid3x3" && (
              <>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-medium text-[#111318]">宫格排布</span>
                  <div className="flex items-center gap-1 p-1 bg-[#EBEDF0] rounded-lg">
                    {(["2x2", "3x3", "4x4"] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => applyGridSizeChange(sz)}
                        className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-mono font-medium cursor-pointer ${
                          gridSize === sz
                            ? "bg-white text-[#111318] shadow-xs"
                            : "text-[#5B6270]"
                        }`}
                      >
                        {getGridSizeDisplayLabel(sz)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-medium text-[#111318]">选碟方式</span>
                  <div className="flex items-center gap-1 p-1 bg-[#EBEDF0] rounded-lg flex-wrap">
                    {(
                      [
                        { id: "most_played", label: "聆听最多" },
                        { id: "recent", label: "最近入库" },
                        { id: "random", label: `随机 ${cellCount} 张` },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setGridMode(opt.id);
                          if (opt.id === "random") setRandomSeed((s) => s + 1);
                        }}
                        className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                          gridMode === opt.id
                            ? "bg-white text-[#111318] shadow-xs"
                            : "text-[#5B6270]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                    {gridMode === "random" && (
                      <button
                        type="button"
                        onClick={() => setRandomSeed((s) => s + 1)}
                        className="min-h-[34px] px-2.5 py-1 rounded-md text-xs font-medium text-[#2557D6] hover:bg-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>换一批</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
                  <input
                    type="text"
                    value={gridTitle}
                    onChange={(e) => setGridTitle(e.target.value)}
                    placeholder="海报标题（如：2026 年度黑胶墙）"
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white text-xs text-[#111318] focus:outline-none focus:border-[#2557D6]"
                  />
                  <label className="flex items-center gap-2 text-xs text-[#111318] cursor-pointer select-none px-1">
                    <input
                      type="checkbox"
                      checked={showCaptions}
                      onChange={(e) => setShowCaptions(e.target.checked)}
                      className="w-4 h-4 rounded border-[#CBD5E1] text-[#2557D6]"
                    />
                    <span>在封套下方显示专辑名与艺人</span>
                  </label>
                </div>
              </>
            )}
          </div>

          {errorMessage && (
            <p className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-3">
              {errorMessage}
            </p>
          )}

          {/* Live PNG Preview */}
          <div className="relative rounded-xl border border-[#E2E5EA] bg-[#F9FAFB] p-3 flex flex-col items-center justify-center min-h-[280px] gap-2">
            {isGenerating && !posterOutput ? (
              <div className="py-16 flex flex-col items-center gap-2 text-xs text-[#5B6270]">
                <Loader2 className="w-5 h-5 animate-spin text-[#2557D6]" />
                <span>正在本地合成高清 PNG 海报...</span>
              </div>
            ) : posterOutput ? (
              <>
                <button
                  type="button"
                  onClick={() => setIsFullscreenPreview(true)}
                  className="group relative rounded-lg overflow-hidden cursor-zoom-in focus-visible:outline-2 focus-visible:outline-[#2557D6]"
                  title="点击全屏查看大图"
                >
                  <img
                    src={posterOutput.objectUrl}
                    alt="晒碟海报预览"
                    className="max-h-[46dvh] w-auto rounded-lg border border-[#E2E5EA] shadow-sm object-contain"
                  />
                  <span className="hidden sm:inline-flex items-center gap-1 absolute bottom-2 right-2 px-2 py-1 rounded-md bg-black/65 text-white text-[11px] opacity-0 group-hover:opacity-100 transition-opacity">
                    <Maximize2 className="w-3 h-3" />
                    <span>全屏看图</span>
                  </span>
                </button>
                <span className="text-[11px] text-[#8D95A5] text-center">
                  {isIos
                    ? "iPhone 推荐点「全屏大图」后长按图片「存储到“照片”」，或直接点下方下载"
                    : "点击图片可全屏放大，手机端可直接长按图片「存储图像」"}
                </span>
              </>
            ) : null}

            {isGenerating && posterOutput && (
              <div className="absolute top-3 right-3 px-2.5 py-1 rounded-md bg-white/90 border border-[#E2E5EA] text-[11px] text-[#5B6270] inline-flex items-center gap-1.5">
                <Loader2 className="w-3 h-3 animate-spin text-[#2557D6]" />
                <span>更新中...</span>
              </div>
            )}
          </div>

          {saveNotice && (
            <p className="text-xs text-[#2557D6] bg-[#EEF4FF] border border-[#C7D7FE] rounded-xl px-3 py-2">
              {saveNotice}
            </p>
          )}

          <div className="flex items-center justify-between gap-2.5 flex-wrap pt-1">
            <span className="text-xs text-[#5B6270]">
              纯本地画布合成高清 PNG
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              {canShareFiles && (
                <button
                  type="button"
                  disabled={!posterOutput || isGenerating}
                  onClick={() => void handleNativeSharePng()}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#2557D6] bg-[#EEF4FF] hover:bg-[#DDE9FF] disabled:opacity-50 text-[#1D46B3] text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  <span>存到相册 / 分享</span>
                </button>
              )}
              <button
                type="button"
                disabled={!posterOutput || isGenerating}
                onClick={() => setIsFullscreenPreview(true)}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] disabled:opacity-50 text-[#111318] text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Maximize2 className="w-4 h-4 text-[#2557D6]" />
                <span>全屏大图 · 长按存相册</span>
              </button>
              {posterOutput && !isGenerating ? (
                <a
                  href={effectiveDownloadHref}
                  download={filename}
                  onClick={() => {
                    if (isIos && !preparedDownloadUrl) {
                      setSaveNotice(
                        "若 Safari 下载弹窗无法预览，请点「全屏大图 · 长按存相册」直接保存。"
                      );
                    } else if (isIos) {
                      setSaveNotice(
                        "在 Safari 弹出窗口中点「显示」可预览大图，点「下载」可存到手机「文件 -> 下载」目录。"
                      );
                    } else {
                      setSaveNotice("已开始下载 PNG 海报文件。");
                    }
                  }}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#2557D6] hover:bg-[#1D46B3] text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
                >
                  {isIos && isPreparingHttpFile ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>下载 PNG 文件</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#2557D6] opacity-50 text-white text-sm font-medium inline-flex items-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>下载 PNG 文件</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Fullscreen High-Res Long-Press Viewer (100% reliable on iOS Safari / PWA / WeChat) */}
      {isFullscreenPreview && posterOutput && (
        <div
          className="fixed inset-0 z-[80] bg-black/92 flex flex-col items-center justify-between p-4 pb-safe overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-label="高清海报大图"
        >
          <div className="w-full max-w-2xl flex items-center justify-between gap-3 pt-1">
            <span className="text-xs text-white/85 font-medium">
              长按下方图片，选择「存储到“照片”」或「保存图片」
            </span>
            <button
              type="button"
              onClick={() => setIsFullscreenPreview(false)}
              aria-label="退出全屏预览"
              className="min-w-[44px] min-h-[44px] rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 w-full flex items-center justify-center overflow-auto overscroll-contain py-3">
            <img
              src={posterOutput.objectUrl}
              alt="黑胶纪念海报高清原图"
              className="max-w-full max-h-[80dvh] w-auto h-auto rounded-xl shadow-2xl object-contain select-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setIsFullscreenPreview(false)}
            className="min-h-[44px] px-6 py-2 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-medium cursor-pointer"
          >
            返回海报编辑
          </button>
        </div>
      )}
    </div>
  );
}
