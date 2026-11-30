import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Columns3,
  Database,
  Disc3,
  KeyRound,
  Layers,
  LayoutList,
  Play,
  Rows3,
  Search,
  Trash2,
  User,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { EMPTY_SLEEVE_IMAGE } from "../lib/sampleData";
import type { VinylRecord } from "../types/vinyl";
import { CoverImage } from "./CoverImage";
import { PWAInstallButton } from "./PWAInstallButton";
import { isCompilationVinyl } from "./SeriesCatalogView";
import type { SeriesTarget } from "./SeriesCatalogView";

interface VinylShelfViewProps {
  vinyls: VinylRecord[];
  onSpinVinyl: (vinyl: VinylRecord) => void;
  onSelectVinyl: (vinyl: VinylRecord) => void;
  onDeleteVinyl: (vinylId: string) => Promise<void>;
  onSelectArtist: (artistName: string) => void;
  onSelectSeries: (target: SeriesTarget) => void;
  onOpenCapture: () => void;
  onLoadSampleCollection: () => void;
  onOpenBackup: () => void;
  onOpenApiSettings: () => void;
  hasCustomApi: boolean;
}

type SortMode = "recent" | "most_played" | "last_played" | "year_asc";
type ShelfLayout = "waterfall" | "list" | "grid2" | "grid3";
type PageSizeOption = 20 | 50 | 100 | 0; // 0 = 全部

const LAYOUT_STORAGE_KEY = "groovelog_shelf_layout";
const PAGE_SIZE_STORAGE_KEY = "groovelog_shelf_page_size";

function readInitialLayout(): ShelfLayout {
  try {
    const saved = localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (saved === "waterfall" || saved === "list" || saved === "grid2" || saved === "grid3") {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return "waterfall";
}

function readInitialPageSize(): PageSizeOption {
  try {
    const saved = Number(localStorage.getItem(PAGE_SIZE_STORAGE_KEY));
    if (saved === 20 || saved === 50 || saved === 100 || saved === 0) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 20;
}

export function VinylShelfView({
  vinyls,
  onSpinVinyl,
  onSelectVinyl,
  onDeleteVinyl,
  onSelectArtist,
  onSelectSeries,
  onOpenCapture,
  onLoadSampleCollection,
  onOpenBackup,
  onOpenApiSettings,
  hasCustomApi,
}: VinylShelfViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedGenre, setSelectedGenre] = useState("全部");
  const [sortMode, setSortMode] = useState<SortMode>("recent");
  const [layout, setLayout] = useState<ShelfLayout>(readInitialLayout);
  const [pageSize, setPageSize] = useState<PageSizeOption>(readInitialPageSize);
  const [currentPage, setCurrentPage] = useState(1);
  const [spinningId, setSpinningId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, layout);
    } catch {
      // Ignore storage errors
    }
  }, [layout]);

  useEffect(() => {
    try {
      localStorage.setItem(PAGE_SIZE_STORAGE_KEY, String(pageSize));
    } catch {
      // Ignore storage errors
    }
  }, [pageSize]);

  const genres = useMemo(() => {
    const counts = new Map<string, number>();
    for (const v of vinyls) {
      const g = v.genre || "Other";
      counts.set(g, (counts.get(g) || 0) + 1);
    }
    return ["全部", ...Array.from(counts.keys()).sort()];
  }, [vinyls]);

  const totalSpins = useMemo(
    () => vinyls.reduce((acc, item) => acc + (item.playCount || 0), 0),
    [vinyls]
  );

  const filteredVinyls = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = vinyls.filter((item) => {
      if (selectedGenre !== "全部" && item.genre !== selectedGenre) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.artist.toLowerCase().includes(q) ||
        (item.seriesName || "").toLowerCase().includes(q) ||
        (item.label || "").toLowerCase().includes(q) ||
        (item.moodTags || []).some((tag) => tag.toLowerCase().includes(q))
      );
    });

    switch (sortMode) {
      case "most_played":
        return [...list].sort((a, b) => b.playCount - a.playCount || b.createdAt - a.createdAt);
      case "last_played":
        return [...list].sort(
          (a, b) => (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0) || b.createdAt - a.createdAt
        );
      case "year_asc":
        return [...list].sort((a, b) => (a.year || "9999").localeCompare(b.year || "9999"));
      default:
        return [...list].sort((a, b) => b.createdAt - a.createdAt);
    }
  }, [vinyls, searchQuery, selectedGenre, sortMode]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, selectedGenre, sortMode, pageSize]);

  const totalPages = useMemo(() => {
    if (pageSize === 0 || filteredVinyls.length === 0) return 1;
    return Math.max(1, Math.ceil(filteredVinyls.length / pageSize));
  }, [filteredVinyls.length, pageSize]);

  const safePage = Math.min(currentPage, totalPages);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const pagedVinyls = useMemo(() => {
    if (pageSize === 0) return filteredVinyls;
    const start = (safePage - 1) * pageSize;
    return filteredVinyls.slice(start, start + pageSize);
  }, [filteredVinyls, pageSize, safePage]);

  const rangeStart = filteredVinyls.length === 0 ? 0 : pageSize === 0 ? 1 : (safePage - 1) * pageSize + 1;
  const rangeEnd =
    filteredVinyls.length === 0
      ? 0
      : pageSize === 0
        ? filteredVinyls.length
        : Math.min(safePage * pageSize, filteredVinyls.length);

  function handleQuickSpin(vinyl: VinylRecord) {
    setSpinningId(vinyl.id);
    onSpinVinyl(vinyl);
    setTimeout(() => {
      setSpinningId((prev) => (prev === vinyl.id ? null : prev));
    }, 950);
  }

  function handlePageChange(nextPage: number) {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    setCurrentPage(clamped);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderArtistOrSeriesLink(vinyl: VinylRecord, compact = false) {
    if (isCompilationVinyl(vinyl)) {
      return (
        <button
          type="button"
          onClick={() =>
            onSelectSeries({
              seriesName: vinyl.seriesName || "",
              albumTitle: vinyl.title,
              coverImage: vinyl.coverImage,
              vinylId: vinyl.id,
            })
          }
          className={`mt-0.5 inline-flex items-center gap-1 text-[#2557D6] hover:text-[#1D46B3] transition-colors cursor-pointer text-left max-w-full ${
            compact ? "text-[11px]" : "text-sm mt-1"
          }`}
        >
          <Layers className={compact ? "w-3 h-3 shrink-0" : "w-3.5 h-3.5 shrink-0"} />
          <span className="truncate underline-offset-2 hover:underline">
            {vinyl.seriesName
              ? compact
                ? vinyl.seriesName
                : `系列 · ${vinyl.seriesName}`
              : compact
                ? vinyl.artist
                : `${vinyl.artist} · 封面查系列表`}
          </span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={() => onSelectArtist(vinyl.artist)}
        className={`mt-0.5 inline-flex items-center gap-1 text-[#5B6270] hover:text-[#2557D6] transition-colors cursor-pointer text-left max-w-full ${
          compact ? "text-[11px]" : "text-sm mt-1"
        }`}
      >
        <User className={compact ? "w-3 h-3 shrink-0" : "w-3.5 h-3.5 shrink-0"} />
        <span className="truncate underline-offset-2 hover:underline">{vinyl.artist}</span>
      </button>
    );
  }

  if (vinyls.length === 0) {
    return (
      <section className="max-w-5xl mx-auto px-4 md:px-6 py-8 md:py-14">
        <div className="bg-white border border-[#E2E5EA] rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-6 p-6 md:p-10 flex flex-col justify-center">
            <h1 className="font-display text-2xl md:text-4xl font-bold text-[#111318] tracking-tight leading-tight">
              你的随身黑胶唱片档案室
            </h1>
            <p className="mt-4 text-[15px] text-[#5B6270] leading-relaxed">
              无需注册登录，所有藏品与聆听次数直接保存在当前设备本地。拿起手机拍一张专辑封面，即可自动识别归档、查看艺术家生平与全碟收录 Checklist。
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onOpenCapture}
                className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] text-white text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>拍照添加第一张唱片</span>
              </button>
              <button
                type="button"
                onClick={onLoadSampleCollection}
                className="min-h-[44px] px-4 py-2.5 rounded-lg border border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] text-[#111318] text-sm font-medium transition-colors cursor-pointer"
              >
                加载示例唱片体验
              </button>
              <button
                type="button"
                onClick={onOpenBackup}
                className="min-h-[44px] px-3 py-2 text-sm font-medium text-[#5B6270] hover:text-[#111318] cursor-pointer"
              >
                导入已有备份
              </button>
              <button
                type="button"
                onClick={onOpenApiSettings}
                className={`min-h-[44px] px-3.5 py-2 rounded-lg border text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  hasCustomApi
                    ? "border-[#2557D6] bg-white text-[#2557D6]"
                    : "border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] text-[#111318]"
                }`}
              >
                <KeyRound className="w-4 h-4" />
                <span>{hasCustomApi ? "API 接口 · 已配置" : "API 接口"}</span>
              </button>
              <PWAInstallButton />
            </div>
          </div>

          <div className="lg:col-span-6 min-h-[240px] lg:min-h-[380px] bg-[#EBEDF0]">
            <CoverImage
              src={EMPTY_SLEEVE_IMAGE}
              alt="黑胶唱片与白色档案封套"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-7xl mx-auto px-4 md:px-6 py-5 md:py-8">
      {/* Shelf Header & Workspace Toolbar */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[#E2E5EA]">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-[#111318] tracking-tight">
            黑胶藏品架
          </h1>
          <p className="mt-1 text-sm text-[#5B6270] tabular-nums">
            共收录 {vinyls.length} 张唱片 · 累计聆听 {totalSpins} 次 · 本地离线保存
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onOpenApiSettings}
            className={`min-h-[44px] px-3.5 py-2 rounded-lg border text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer ${
              hasCustomApi
                ? "border-[#2557D6] bg-white hover:bg-[#F6F7F8] text-[#2557D6]"
                : "border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] text-[#111318]"
            }`}
          >
            <KeyRound className={`w-4 h-4 ${hasCustomApi ? "text-[#2557D6]" : "text-[#5B6270]"}`} />
            <span>{hasCustomApi ? "API 接口 · 已配置" : "API 接口"}</span>
          </button>
          <button
            type="button"
            onClick={onOpenBackup}
            className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] text-sm font-medium text-[#111318] inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Database className="w-4 h-4 text-[#5B6270]" />
            <span>本地备份</span>
          </button>
        </div>
      </div>

      {/* Search, Genre Filter Tabs, View Mode & Sort Row */}
      <div className="mt-5 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#5B6270] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索专辑名、艺术家、厂牌或风格..."
              className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-lg border border-[#E2E5EA] bg-white text-sm text-[#111318] placeholder:text-[#8D95A5] focus:outline-none focus:border-[#2557D6]"
            />
          </div>

          <div className="flex items-center justify-between gap-2.5 flex-wrap">
            {/* View Layout Switcher: Waterfall / List / 2-Col / 3-Col */}
            <div
              role="group"
              aria-label="视图切换"
              className="flex items-center gap-1 p-1 bg-[#EBEDF0] rounded-lg"
            >
              {(
                [
                  { id: "waterfall", label: "瀑布流", icon: Rows3 },
                  { id: "list", label: "列表", icon: LayoutList },
                  { id: "grid2", label: "双列", icon: Columns2 },
                  { id: "grid3", label: "三列", icon: Columns3 },
                ] as const
              ).map((mode) => {
                const Icon = mode.icon;
                const active = layout === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setLayout(mode.id)}
                    aria-pressed={active}
                    className={`min-h-[36px] px-2.5 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? "bg-white text-[#111318] shadow-xs"
                        : "text-[#5B6270] hover:text-[#111318]"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{mode.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="每页显示数量"
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value) as PageSizeOption)}
                className="min-h-[44px] px-2.5 py-2 rounded-lg border border-[#E2E5EA] bg-white text-xs sm:text-sm text-[#111318] focus:outline-none focus:border-[#2557D6] cursor-pointer"
              >
                <option value={20}>20 张/页</option>
                <option value={50}>50 张/页</option>
                <option value={100}>100 张/页</option>
                <option value={0}>全部显示</option>
              </select>

              <select
                aria-label="排序方式"
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                className="min-h-[44px] px-2.5 py-2 rounded-lg border border-[#E2E5EA] bg-white text-xs sm:text-sm text-[#111318] focus:outline-none focus:border-[#2557D6] cursor-pointer"
              >
                <option value="recent">最近入库</option>
                <option value="most_played">聆听最多</option>
                <option value="last_played">最近播放</option>
                <option value="year_asc">年份升序</option>
              </select>
            </div>
          </div>
        </div>

        {/* Interactive Genre Filter Tabs */}
        <div className="flex items-center gap-1 p-1 bg-[#EBEDF0] rounded-lg overflow-x-auto max-w-full w-fit">
          {genres.map((g) => {
            const active = selectedGenre === g;
            return (
              <button
                key={g}
                type="button"
                onClick={() => setSelectedGenre(g)}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? "bg-white text-[#111318] shadow-xs"
                    : "text-[#5B6270] hover:text-[#111318]"
                }`}
              >
                {g}
              </button>
            );
          })}
        </div>
      </div>

      {/* Record Collection Content */}
      {filteredVinyls.length === 0 ? (
        <div className="mt-10 py-14 text-center bg-white border border-[#E2E5EA] rounded-2xl">
          <Disc3 className="w-10 h-10 text-[#8D95A5] mx-auto mb-3" />
          <p className="text-base font-semibold text-[#111318]">没有匹配的藏品</p>
          <p className="text-sm text-[#5B6270] mt-1">试试调整搜索关键词或流派筛选条件</p>
        </div>
      ) : (
        <>
          {/* 1. List View */}
          {layout === "list" && (
            <div className="mt-5 bg-white border border-[#E2E5EA] rounded-2xl overflow-hidden divide-y divide-[#E2E5EA]">
              {pagedVinyls.map((vinyl) => {
                const isSpinning = spinningId === vinyl.id;
                return (
                  <article key={vinyl.id} className="p-3.5 sm:px-5 sm:py-4 hover:bg-[#F9FAFB] transition-colors">
                    <div className="flex items-center gap-3.5">
                      <button
                        type="button"
                        onClick={() => onSelectVinyl(vinyl)}
                        className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden bg-[#EBEDF0] border border-[#E2E5EA] shrink-0 cursor-pointer"
                      >
                        <CoverImage
                          src={vinyl.coverImage}
                          alt={`${vinyl.title} 封面`}
                          title={vinyl.title}
                          className={`w-full h-full object-cover ${isSpinning ? "animate-vinyl-spin" : ""}`}
                        />
                      </button>

                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => onSelectVinyl(vinyl)}
                          className="text-left w-full cursor-pointer group"
                        >
                          <h2 className="font-display text-sm sm:text-base font-semibold text-[#111318] truncate group-hover:text-[#2557D6] transition-colors">
                            {vinyl.title}
                          </h2>
                        </button>
                        {renderArtistOrSeriesLink(vinyl)}
                        <p className="mt-1 text-xs text-[#5B6270] truncate tabular-nums">
                          {[vinyl.genre, vinyl.year, vinyl.label, `已听 ${vinyl.playCount} 次`]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(vinyl.id)}
                          aria-label={`从唱片架删除 ${vinyl.title}`}
                          className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-[#8D95A5] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickSpin(vinyl)}
                          className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#F6F7F8] hover:bg-[#2557D6] hover:text-white text-[#111318] border border-[#E2E5EA] hover:border-[#2557D6] text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span className="hidden sm:inline">聆听 +1</span>
                          <span className="sm:hidden">+1</span>
                        </button>
                      </div>
                    </div>

                    {confirmDeleteId === vinyl.id && (
                      <div className="mt-3 pt-2.5 border-t border-[#E2E5EA] flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[#991B1B]">确认移除此专辑？</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#E2E5EA] bg-white text-xs font-medium text-[#111318] cursor-pointer"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              void onDeleteVinyl(vinyl.id);
                            }}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#DC2626] text-white text-xs font-medium cursor-pointer"
                          >
                            删除
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {/* 2. Waterfall (Single-Col Mobile / Multi-Col Masonry Desktop) */}
          {layout === "waterfall" && (
            <div className="mt-6 columns-1 sm:columns-2 lg:columns-3 xl:columns-4 gap-5 space-y-5">
              {pagedVinyls.map((vinyl) => {
                const isSpinning = spinningId === vinyl.id;
                return (
                  <article
                    key={vinyl.id}
                    className="break-inside-avoid bg-white border border-[#E2E5EA] rounded-2xl overflow-hidden flex flex-col transition-transform duration-150 hover:-translate-y-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectVinyl(vinyl)}
                      className="relative aspect-square w-full overflow-hidden bg-[#EBEDF0] text-left cursor-pointer group focus-visible:outline-2 focus-visible:outline-[#2557D6]"
                    >
                      <CoverImage
                        src={vinyl.coverImage}
                        alt={`${vinyl.title} 封面`}
                        title={vinyl.title}
                        className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${
                          isSpinning ? "animate-vinyl-spin" : ""
                        }`}
                      />
                    </button>

                    <div className="p-4 flex flex-col gap-3">
                      <div>
                        <button
                          type="button"
                          onClick={() => onSelectVinyl(vinyl)}
                          className="text-left w-full cursor-pointer group"
                        >
                          <h2 className="font-display text-base font-semibold text-[#111318] group-hover:text-[#2557D6] transition-colors">
                            {vinyl.title}
                          </h2>
                        </button>

                        {renderArtistOrSeriesLink(vinyl)}

                        <p className="mt-1.5 text-xs text-[#5B6270] tabular-nums">
                          {[vinyl.genre, vinyl.year, vinyl.label].filter(Boolean).join(" · ")}
                        </p>

                        {vinyl.moodTags && vinyl.moodTags.length > 0 && (
                          <p className="mt-1.5 text-xs text-[#5B6270]">
                            {vinyl.moodTags.join(" / ")}
                          </p>
                        )}

                        {vinyl.notes && (
                          <p className="mt-2 text-xs text-[#374151] leading-relaxed line-clamp-3">
                            {vinyl.notes}
                          </p>
                        )}
                      </div>

                      {confirmDeleteId === vinyl.id ? (
                        <div className="pt-3 border-t border-[#E2E5EA] flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[#991B1B]">确认移除此专辑？</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[#E2E5EA] bg-white text-xs font-medium text-[#111318] cursor-pointer"
                            >
                              取消
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteId(null);
                                void onDeleteVinyl(vinyl.id);
                              }}
                              className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-medium cursor-pointer"
                            >
                              删除
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="pt-3 border-t border-[#E2E5EA] flex items-center justify-between gap-2">
                          <span className="text-xs font-mono tabular-nums text-[#5B6270]">
                            已听 <strong className="text-[#111318] font-semibold">{vinyl.playCount}</strong> 次
                            {vinyl.tracklist && vinyl.tracklist.length > 0
                              ? ` · ${vinyl.tracklist.length} 首`
                              : ""}
                          </span>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(vinyl.id)}
                              aria-label={`从唱片架删除 ${vinyl.title}`}
                              title="从唱片架删除"
                              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-[#8D95A5] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleQuickSpin(vinyl)}
                              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#F6F7F8] hover:bg-[#2557D6] hover:text-white text-[#111318] border border-[#E2E5EA] hover:border-[#2557D6] text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer active:scale-[0.97]"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>聆听 +1</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* 3. 2-Column Grid (Mobile 2-Col / Desktop 4-Col) */}
          {layout === "grid2" && (
            <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
              {pagedVinyls.map((vinyl) => {
                const isSpinning = spinningId === vinyl.id;
                return (
                  <article
                    key={vinyl.id}
                    className="bg-white border border-[#E2E5EA] rounded-xl sm:rounded-2xl overflow-hidden flex flex-col transition-transform duration-150 hover:-translate-y-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectVinyl(vinyl)}
                      className="relative aspect-square w-full overflow-hidden bg-[#EBEDF0] text-left cursor-pointer group focus-visible:outline-2 focus-visible:outline-[#2557D6]"
                    >
                      <CoverImage
                        src={vinyl.coverImage}
                        alt={`${vinyl.title} 封面`}
                        title={vinyl.title}
                        className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${
                          isSpinning ? "animate-vinyl-spin" : ""
                        }`}
                      />
                    </button>

                    <div className="p-2.5 sm:p-4 flex-1 flex flex-col justify-between gap-2 sm:gap-3">
                      <div>
                        <button
                          type="button"
                          onClick={() => onSelectVinyl(vinyl)}
                          className="text-left w-full cursor-pointer group"
                        >
                          <h2 className="font-display text-sm sm:text-base font-semibold text-[#111318] line-clamp-1 group-hover:text-[#2557D6] transition-colors">
                            {vinyl.title}
                          </h2>
                        </button>
                        {renderArtistOrSeriesLink(vinyl, true)}
                        <p className="mt-1 text-[11px] sm:text-xs text-[#5B6270] truncate tabular-nums">
                          {[vinyl.genre, vinyl.year].filter(Boolean).join(" · ")}
                        </p>
                      </div>

                      {confirmDeleteId === vinyl.id ? (
                        <div className="pt-2 border-t border-[#E2E5EA] flex items-center justify-between gap-1">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[32px] px-2 py-1 rounded border border-[#E2E5EA] bg-white text-[11px] text-[#111318] cursor-pointer"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              void onDeleteVinyl(vinyl.id);
                            }}
                            className="min-h-[32px] px-2 py-1 rounded bg-[#DC2626] text-white text-[11px] font-medium cursor-pointer"
                          >
                            确认删除
                          </button>
                        </div>
                      ) : (
                        <div className="pt-2 border-t border-[#E2E5EA] flex items-center justify-between gap-1">
                          <span className="text-[11px] sm:text-xs font-mono tabular-nums text-[#5B6270]">
                            <strong className="text-[#111318] font-semibold">{vinyl.playCount}</strong> 次
                          </span>

                          <div className="flex items-center gap-0.5 sm:gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(vinyl.id)}
                              aria-label={`从唱片架删除 ${vinyl.title}`}
                              className="min-w-[34px] min-h-[34px] sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center rounded-lg text-[#8D95A5] hover:text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickSpin(vinyl)}
                              className="min-h-[34px] sm:min-h-[40px] px-2 sm:px-3 py-1 rounded-lg bg-[#F6F7F8] hover:bg-[#2557D6] hover:text-white text-[#111318] border border-[#E2E5EA] hover:border-[#2557D6] text-[11px] sm:text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span className="hidden sm:inline">聆听 +1</span>
                              <span className="sm:hidden">+1</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* 4. 3-Column Grid (Mobile 3-Col / Desktop 5-6 Col) */}
          {layout === "grid3" && (
            <div className="mt-6 grid grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-4">
              {pagedVinyls.map((vinyl) => {
                const isSpinning = spinningId === vinyl.id;
                return (
                  <article
                    key={vinyl.id}
                    className="bg-white border border-[#E2E5EA] rounded-xl overflow-hidden flex flex-col transition-transform duration-150 hover:-translate-y-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectVinyl(vinyl)}
                      className="relative aspect-square w-full overflow-hidden bg-[#EBEDF0] text-left cursor-pointer group focus-visible:outline-2 focus-visible:outline-[#2557D6]"
                    >
                      <CoverImage
                        src={vinyl.coverImage}
                        alt={`${vinyl.title} 封面`}
                        title={vinyl.title}
                        className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${
                          isSpinning ? "animate-vinyl-spin" : ""
                        }`}
                      />
                    </button>

                    <div className="p-2 sm:p-3 flex-1 flex flex-col justify-between gap-1.5">
                      <div>
                        <button
                          type="button"
                          onClick={() => onSelectVinyl(vinyl)}
                          className="text-left w-full cursor-pointer group"
                        >
                          <h2 className="font-display text-xs sm:text-sm font-semibold text-[#111318] line-clamp-1 group-hover:text-[#2557D6] transition-colors">
                            {vinyl.title}
                          </h2>
                        </button>
                        <p className="mt-0.5 text-[11px] text-[#5B6270] truncate">
                          {vinyl.artist}
                        </p>
                      </div>

                      <div className="pt-1.5 border-t border-[#E2E5EA] flex items-center justify-between gap-1">
                        <span className="text-[11px] font-mono tabular-nums text-[#5B6270]">
                          {vinyl.playCount}次
                        </span>
                        <button
                          type="button"
                          onClick={() => handleQuickSpin(vinyl)}
                          aria-label={`记录聆听 ${vinyl.title}`}
                          className="min-h-[30px] min-w-[30px] px-1.5 py-0.5 rounded-md bg-[#F6F7F8] hover:bg-[#2557D6] hover:text-white text-[#111318] border border-[#E2E5EA] text-[11px] font-medium inline-flex items-center justify-center gap-0.5 cursor-pointer"
                        >
                          <Play className="w-2.5 h-2.5 fill-current" />
                          <span>+1</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Pagination Footer */}
          <div className="mt-6 pt-4 border-t border-[#E2E5EA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-[#5B6270] tabular-nums">
              {pageSize === 0
                ? `当前展示全部 ${filteredVinyls.length} 张唱片`
                : `第 ${safePage} / ${totalPages} 页 · 显示第 ${rangeStart}–${rangeEnd} 张（共 ${filteredVinyls.length} 张）`}
            </p>

            {pageSize !== 0 && totalPages > 1 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => handlePageChange(safePage - 1)}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] disabled:opacity-40 text-xs font-medium text-[#111318] inline-flex items-center gap-1 cursor-pointer disabled:cursor-default"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>上一页</span>
                </button>

                <span className="px-2.5 text-xs font-mono tabular-nums text-[#111318]">
                  {safePage} / {totalPages}
                </span>

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => handlePageChange(safePage + 1)}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] disabled:opacity-40 text-xs font-medium text-[#111318] inline-flex items-center gap-1 cursor-pointer disabled:cursor-default"
                >
                  <span>下一页</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
