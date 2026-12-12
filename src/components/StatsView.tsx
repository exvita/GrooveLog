import {
  BarChart3,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Disc3,
  GitMerge,
  Pencil,
  Play,
  Shuffle,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { normalizeArtistKey } from "../lib/db";
import { DEFAULT_DISC_COLOR_ID, getDiscColorPreset } from "../lib/discColors";
import type { ListeningLog, VinylRecord, WishlistItem } from "../types/vinyl";
import { CoverImage } from "./CoverImage";

interface StatsViewProps {
  vinyls: VinylRecord[];
  logs: ListeningLog[];
  wishlist: WishlistItem[];
  onSelectVinyl: (vinyl: VinylRecord) => void;
  onSpinVinyl?: (vinyl: VinylRecord) => void;
  onUpdateGenres: (sourceGenres: string[], targetGenre: string) => Promise<number>;
}

export function StatsView({
  vinyls,
  logs,
  wishlist,
  onSelectVinyl,
  onSpinVinyl,
  onUpdateGenres,
}: StatsViewProps) {
  const [renamingGenre, setRenamingGenre] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [isMergeMode, setIsMergeMode] = useState(false);
  const [selectedMergeGenres, setSelectedMergeGenres] = useState<string[]>([]);
  const [mergeTargetName, setMergeTargetName] = useState("");
  const [isUpdatingGenres, setIsUpdatingGenres] = useState(false);
  const [expandedColorId, setExpandedColorId] = useState<string | null>(null);
  const [pickedVinylId, setPickedVinylId] = useState<string | null>(() => {
    if (vinyls.length === 0) return null;
    return vinyls[Math.floor(Math.random() * vinyls.length)].id;
  });

  useEffect(() => {
    if (vinyls.length === 0) {
      if (pickedVinylId !== null) setPickedVinylId(null);
      return;
    }
    if (!pickedVinylId || !vinyls.some((v) => v.id === pickedVinylId)) {
      const next = vinyls[Math.floor(Math.random() * vinyls.length)];
      setPickedVinylId(next.id);
    }
  }, [vinyls, pickedVinylId]);

  const pickedVinyl = useMemo(() => {
    if (vinyls.length === 0) return null;
    return vinyls.find((v) => v.id === pickedVinylId) || vinyls[0];
  }, [vinyls, pickedVinylId]);

  function handleRollRandomVinyl() {
    if (vinyls.length === 0) return;
    if (vinyls.length === 1) {
      setPickedVinylId(vinyls[0].id);
      return;
    }
    const candidates = pickedVinyl
      ? vinyls.filter((v) => v.id !== pickedVinyl.id)
      : vinyls;
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    if (chosen) setPickedVinylId(chosen.id);
  }

  const totalSpins = useMemo(
    () => vinyls.reduce((sum, v) => sum + (v.playCount || 0), 0),
    [vinyls]
  );

  const uniqueArtists = useMemo(() => {
    return new Set(vinyls.map((v) => normalizeArtistKey(v.artist))).size;
  }, [vinyls]);

  const topVinyls = useMemo(() => {
    return [...vinyls]
      .sort(
        (a, b) =>
          b.playCount - a.playCount ||
          (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0)
      )
      .slice(0, 6);
  }, [vinyls]);

  const genreStats = useMemo(() => {
    const map = new Map<string, { count: number; spins: number }>();
    for (const v of vinyls) {
      const g = (v.genre || "Other").trim() || "Other";
      const prev = map.get(g) || { count: 0, spins: 0 };
      map.set(g, { count: prev.count + 1, spins: prev.spins + (v.playCount || 0) });
    }
    return Array.from(map.entries())
      .map(([genre, data]) => ({ genre, ...data }))
      .sort((a, b) => b.spins - a.spins || b.count - a.count || a.genre.localeCompare(b.genre));
  }, [vinyls]);

  const maxGenreMetric = Math.max(
    1,
    ...genreStats.map((g) => (g.spins > 0 ? g.spins : g.count))
  );

  const discColorStats = useMemo(() => {
    const map = new Map<
      string,
      {
        preset: ReturnType<typeof getDiscColorPreset>;
        count: number;
        spins: number;
        records: VinylRecord[];
      }
    >();
    for (const v of vinyls) {
      const preset = getDiscColorPreset(v.discColor || DEFAULT_DISC_COLOR_ID);
      const prev = map.get(preset.id);
      if (prev) {
        prev.count += 1;
        prev.spins += v.playCount || 0;
        prev.records.push(v);
      } else {
        map.set(preset.id, {
          preset,
          count: 1,
          spins: v.playCount || 0,
          records: [v],
        });
      }
    }
    return Array.from(map.values())
      .filter((item) => item.count > 0)
      .map((item) => ({
        ...item,
        records: [...item.records].sort(
          (a, b) =>
            (b.playCount || 0) - (a.playCount || 0) || b.createdAt - a.createdAt
        ),
      }))
      .sort((a, b) => b.count - a.count || b.spins - a.spins);
  }, [vinyls]);

  const maxColorCount = Math.max(1, ...discColorStats.map((c) => c.count));

  const recentLogs = useMemo(() => {
    const vinylMap = new Map(vinyls.map((v) => [v.id, v]));
    return logs
      .map((l) => ({ log: l, vinyl: vinylMap.get(l.vinylId) }))
      .filter((x): x is { log: ListeningLog; vinyl: VinylRecord } => Boolean(x.vinyl))
      .slice(0, 12);
  }, [logs, vinyls]);

  const affectedMergeCount = useMemo(() => {
    if (selectedMergeGenres.length === 0) return 0;
    const set = new Set(selectedMergeGenres);
    return vinyls.filter((v) => set.has((v.genre || "Other").trim() || "Other")).length;
  }, [vinyls, selectedMergeGenres]);

  function startRenameGenre(genreName: string) {
    setIsMergeMode(false);
    setSelectedMergeGenres([]);
    setMergeTargetName("");
    setRenamingGenre(genreName);
    setRenameValue(genreName);
  }

  async function handleConfirmRename(e: FormEvent) {
    e.preventDefault();
    if (!renamingGenre || !renameValue.trim() || isUpdatingGenres) return;
    if (renameValue.trim() === renamingGenre) {
      setRenamingGenre(null);
      return;
    }
    setIsUpdatingGenres(true);
    try {
      await onUpdateGenres([renamingGenre], renameValue.trim());
      setRenamingGenre(null);
      setRenameValue("");
    } finally {
      setIsUpdatingGenres(false);
    }
  }

  function toggleMergeGenre(genreName: string) {
    setSelectedMergeGenres((prev) => {
      const exists = prev.includes(genreName);
      const next = exists ? prev.filter((g) => g !== genreName) : [...prev, genreName];
      if (!exists && !mergeTargetName.trim()) {
        setMergeTargetName(genreName);
      } else if (exists && mergeTargetName === genreName) {
        setMergeTargetName(next[0] || "");
      }
      return next;
    });
  }

  async function handleConfirmMerge(e: FormEvent) {
    e.preventDefault();
    if (
      selectedMergeGenres.length < 2 ||
      !mergeTargetName.trim() ||
      isUpdatingGenres
    ) {
      return;
    }
    setIsUpdatingGenres(true);
    try {
      await onUpdateGenres(selectedMergeGenres, mergeTargetName.trim());
      setIsMergeMode(false);
      setSelectedMergeGenres([]);
      setMergeTargetName("");
    } finally {
      setIsUpdatingGenres(false);
    }
  }

  if (vinyls.length === 0) {
    return (
      <section className="max-w-5xl mx-auto px-4 md:px-6 py-10">
        <div className="bg-white border border-[#E2E5EA] rounded-2xl p-10 text-center">
          <BarChart3 className="w-10 h-10 text-[#8D95A5] mx-auto mb-3" />
          <h1 className="font-display text-xl font-semibold text-[#111318]">
            暂无聆听统计数据
          </h1>
          <p className="text-sm text-[#5B6270] mt-1">
            收藏黑胶并点击「聆听 +1」后，这里会自动统计你的常听榜单与流派偏好
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="w-full max-w-7xl mx-auto px-4 md:px-6 py-5 md:py-8 space-y-6 overflow-x-hidden">
      <div className="pb-5 border-b border-[#E2E5EA]">
        <h1 className="font-display text-2xl md:text-3xl font-bold text-[#111318] tracking-tight">
          聆听统计与放碟轨迹
        </h1>
        <p className="mt-1 text-sm text-[#5B6270]">
          记录黑胶转盘上的每一次转动、流派分布与盘面色彩档案
        </p>
      </div>

      {/* Local Zero-AI Random Vinyl Picker */}
      {pickedVinyl && (
        <div className="bg-white border border-[#E2E5EA] rounded-2xl p-4 md:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onSelectVinyl(pickedVinyl)}
            className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer group"
          >
            <div className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-xl overflow-hidden border border-[#E2E5EA] bg-[#EBEDF0] shrink-0">
              <CoverImage
                src={pickedVinyl.coverImage}
                alt={pickedVinyl.title}
                title={pickedVinyl.title}
                compact
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#2557D6]">
                <Disc3 className="w-3.5 h-3.5 shrink-0" />
                <span>随机挑一张碟 · 本地手气推歌</span>
              </div>
              <h2 className="font-display text-base md:text-lg font-bold text-[#111318] group-hover:text-[#2557D6] truncate mt-0.5 transition-colors">
                {pickedVinyl.title}
              </h2>
              <p className="text-xs text-[#5B6270] truncate mt-0.5 tabular-nums">
                {[
                  pickedVinyl.artist,
                  pickedVinyl.genre,
                  pickedVinyl.year,
                  `已听 ${pickedVinyl.playCount || 0} 次`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
            <button
              type="button"
              onClick={handleRollRandomVinyl}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] text-xs font-medium text-[#111318] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5 text-[#2557D6]" />
              <span>换一张</span>
            </button>

            {onSpinVinyl && (
              <button
                type="button"
                onClick={() => onSpinVinyl(pickedVinyl)}
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>聆听 +1</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onSelectVinyl(pickedVinyl)}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#F6F7F8] text-xs font-medium text-[#111318] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <span>详情</span>
              <ChevronRight className="w-3.5 h-3.5 text-[#8D95A5]" />
            </button>
          </div>
        </div>
      )}

      {/* 4-Column Tabular KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 md:gap-4">
        <div className="bg-white border border-[#E2E5EA] rounded-2xl p-4 md:p-5 min-w-0">
          <span className="text-xs text-[#5B6270] block">藏品总数</span>
          <span className="mt-1.5 block font-mono text-2xl md:text-3xl font-bold tabular-nums text-[#111318]">
            {vinyls.length}
          </span>
        </div>
        <div className="bg-white border border-[#E2E5EA] rounded-2xl p-4 md:p-5 min-w-0">
          <span className="text-xs text-[#5B6270] block">累计聆听次数</span>
          <span className="mt-1.5 block font-mono text-2xl md:text-3xl font-bold tabular-nums text-[#2557D6]">
            {totalSpins}
          </span>
        </div>
        <div className="bg-white border border-[#E2E5EA] rounded-2xl p-4 md:p-5 min-w-0">
          <span className="text-xs text-[#5B6270] block">收藏艺术家</span>
          <span className="mt-1.5 block font-mono text-2xl md:text-3xl font-bold tabular-nums text-[#111318]">
            {uniqueArtists}
          </span>
        </div>
        <div className="bg-white border border-[#E2E5EA] rounded-2xl p-4 md:p-5 min-w-0">
          <span className="text-xs text-[#5B6270] block">想收清单</span>
          <span className="mt-1.5 block font-mono text-2xl md:text-3xl font-bold tabular-nums text-[#111318]">
            {wishlist.length}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Top Played Records + Disc Color Stats */}
        <div className="lg:col-span-7 min-w-0 space-y-6">
          <div className="bg-white border border-[#E2E5EA] rounded-2xl overflow-hidden">
            <div className="px-4 sm:px-5 py-4 border-b border-[#E2E5EA]">
              <h2 className="font-display text-base font-semibold text-[#111318]">
                最常转动唱片榜
              </h2>
            </div>
            <ul className="divide-y divide-[#E2E5EA]">
              {topVinyls.map((vinyl, index) => (
                <li key={vinyl.id} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onSelectVinyl(vinyl)}
                    className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#F6F7F8] transition-colors text-left cursor-pointer min-w-0"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1 overflow-hidden">
                      <span className="font-mono text-sm font-semibold tabular-nums text-[#8D95A5] w-5 shrink-0">
                        0{index + 1}
                      </span>
                      <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-lg overflow-hidden border border-[#E2E5EA] shrink-0">
                        <CoverImage
                          src={vinyl.coverImage}
                          alt={vinyl.title}
                          title={vinyl.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1 overflow-hidden">
                        <p className="text-sm font-semibold text-[#111318] truncate">
                          {vinyl.title}
                        </p>
                        <p className="text-xs text-[#5B6270] truncate">
                          {vinyl.artist} · {vinyl.genre}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-sm font-semibold tabular-nums text-[#2557D6] shrink-0">
                      {vinyl.playCount} 次
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Disc Color Statistics (only collected colors shown; clickable to expand albums) */}
          <div className="bg-white border border-[#E2E5EA] rounded-2xl p-4 sm:p-5 overflow-hidden">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="font-display text-base font-semibold text-[#111318] flex items-center gap-1.5">
                  <Disc3 className="w-4 h-4 text-[#2557D6] shrink-0" />
                  <span>盘面颜色分布</span>
                </h2>
                <p className="text-[11px] text-[#8D95A5] mt-0.5">
                  点击任意盘色即可展开查看该分类下的全部专辑
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-[#5B6270] shrink-0">
                已收 {discColorStats.length} 种盘色
              </span>
            </div>

            <div className="space-y-2.5">
              {discColorStats.map(({ preset, count, spins, records }) => {
                const widthPct = Math.max(8, Math.round((count / maxColorCount) * 100));
                const sharePct = Math.round((count / vinyls.length) * 100);
                const isExpanded = expandedColorId === preset.id;

                return (
                  <div
                    key={preset.id}
                    className={`min-w-0 rounded-xl border transition-colors ${
                      isExpanded
                        ? "border-[#C7D7FE] bg-[#F8FAFF]"
                        : "border-transparent hover:bg-[#F6F7F8]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedColorId((prev) =>
                          prev === preset.id ? null : preset.id
                        )
                      }
                      aria-expanded={isExpanded}
                      className="w-full p-2 text-left cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs mb-1.5 min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            aria-hidden="true"
                            className="w-4 h-4 rounded-full border border-[#CBD5E1] shrink-0 relative inline-flex items-center justify-center"
                            style={{
                              backgroundColor: preset.baseHex,
                              opacity: preset.translucent ? 0.78 : 1,
                            }}
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-white/85" />
                          </span>
                          <span className="font-medium text-[#111318] truncate">
                            {preset.shortLabel}
                          </span>
                          <span className="text-[11px] text-[#8D95A5] shrink-0">
                            {preset.translucent ? "半透明" : "实色"}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono tabular-nums text-[#5B6270]">
                            {count} 张 ({sharePct}%) · {spins} 次聆听
                          </span>
                          <ChevronDown
                            className={`w-3.5 h-3.5 text-[#8D95A5] transition-transform ${
                              isExpanded ? "rotate-180 text-[#2557D6]" : ""
                            }`}
                          />
                        </div>
                      </div>
                      <div className="h-2 w-full rounded-full bg-[#EBEDF0] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${widthPct}%`,
                            backgroundColor:
                              preset.id === "white-solid" ||
                              preset.id === "white-translucent" ||
                              preset.id === "clear"
                                ? "#94A3B8"
                                : preset.baseHex,
                            opacity: preset.translucent ? 0.78 : 0.92,
                          }}
                        />
                      </div>
                    </button>

                    {isExpanded && (
                      <ul className="mx-2 mb-2 mt-1 rounded-xl border border-[#E2E5EA] bg-white divide-y divide-[#E2E5EA] max-h-64 overflow-y-auto">
                        {records.map((album) => (
                          <li key={album.id} className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onSelectVinyl(album)}
                              className="w-full px-3 py-2 flex items-center justify-between gap-2.5 hover:bg-[#F6F7F8] transition-colors text-left cursor-pointer min-w-0"
                            >
                              <div className="flex items-center gap-2.5 min-w-0 flex-1 overflow-hidden">
                                <div className="w-9 h-9 rounded-lg overflow-hidden border border-[#E2E5EA] shrink-0">
                                  <CoverImage
                                    src={album.coverImage}
                                    alt={album.title}
                                    title={album.title}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                                <div className="min-w-0 flex-1 overflow-hidden">
                                  <p className="text-xs font-semibold text-[#111318] truncate">
                                    {album.title}
                                  </p>
                                  <p className="text-[11px] text-[#5B6270] truncate">
                                    {[album.artist, album.genre, album.year]
                                      .filter(Boolean)
                                      .join(" · ")}
                                  </p>
                                </div>
                              </div>
                              <span className="font-mono text-[11px] font-medium tabular-nums text-[#2557D6] shrink-0">
                                {album.playCount} 次
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column: Genre Breakdown (with Rename & Merge) + Recent Logs */}
        <div className="lg:col-span-5 min-w-0 space-y-6">
          <div className="bg-white border border-[#E2E5EA] rounded-2xl p-4 sm:p-5 overflow-hidden">
            <div className="flex items-center justify-between gap-2 mb-4 flex-wrap">
              <h2 className="font-display text-base font-semibold text-[#111318]">
                流派聆听分布
              </h2>

              {genreStats.length >= 2 && (
                <button
                  type="button"
                  onClick={() => {
                    setRenamingGenre(null);
                    setRenameValue("");
                    setIsMergeMode((v) => !v);
                    setSelectedMergeGenres([]);
                    setMergeTargetName("");
                  }}
                  className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0 ${
                    isMergeMode
                      ? "border-[#2557D6] bg-[#EFF4FF] text-[#2557D6]"
                      : "border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] text-[#5B6270] hover:text-[#111318]"
                  }`}
                >
                  <GitMerge className="w-3.5 h-3.5" />
                  <span>{isMergeMode ? "退出合并" : "合并流派"}</span>
                </button>
              )}
            </div>

            {isMergeMode && (
              <form
                onSubmit={handleConfirmMerge}
                className="mb-4 p-3 rounded-xl border border-[#C7D7FE] bg-[#F5F8FF] space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#111318]">
                    勾选 2 个及以上需要合并的流派（已选 {selectedMergeGenres.length} 个）
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMergeMode(false);
                      setSelectedMergeGenres([]);
                      setMergeTargetName("");
                    }}
                    className="text-xs text-[#5B6270] hover:text-[#111318] cursor-pointer"
                  >
                    取消
                  </button>
                </div>

                {selectedMergeGenres.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedMergeGenres.map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setMergeTargetName(g)}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-medium border cursor-pointer ${
                          mergeTargetName === g
                            ? "border-[#2557D6] bg-[#2557D6] text-white"
                            : "border-[#C7D7FE] bg-white text-[#2557D6]"
                        }`}
                      >
                        设为「{g}」
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={mergeTargetName}
                    onChange={(e) => setMergeTargetName(e.target.value)}
                    placeholder="输入合并后的流派名称"
                    className="flex-1 min-w-0 min-h-[38px] px-3 rounded-lg border border-[#E2E5EA] bg-white text-xs text-[#111318] focus:outline-none focus:border-[#2557D6]"
                  />
                  <button
                    type="submit"
                    disabled={
                      selectedMergeGenres.length < 2 ||
                      !mergeTargetName.trim() ||
                      isUpdatingGenres
                    }
                    className="min-h-[38px] px-3.5 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] disabled:opacity-50 text-white text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>
                      {isUpdatingGenres
                        ? "合并中..."
                        : `确认合并 (${affectedMergeCount} 张)`}
                    </span>
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-3.5">
              {genreStats.map((g) => {
                const metric = g.spins > 0 ? g.spins : g.count;
                const widthPct = Math.max(8, Math.round((metric / maxGenreMetric) * 100));
                const isRenamingThis = renamingGenre === g.genre;
                const isCheckedForMerge = selectedMergeGenres.includes(g.genre);

                return (
                  <div
                    key={g.genre}
                    className={`min-w-0 ${
                      isMergeMode
                        ? `p-2 -mx-2 rounded-xl transition-colors ${
                            isCheckedForMerge ? "bg-[#EFF4FF]" : "hover:bg-[#F6F7F8]"
                          }`
                        : ""
                    }`}
                  >
                    {isRenamingThis ? (
                      <form onSubmit={handleConfirmRename} className="space-y-2 mb-1.5">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            autoFocus
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            placeholder="输入新流派名称"
                            className="flex-1 min-w-0 min-h-[34px] px-2.5 rounded-lg border border-[#2557D6] bg-white text-xs text-[#111318] focus:outline-none"
                          />
                          <button
                            type="submit"
                            disabled={!renameValue.trim() || isUpdatingGenres}
                            className="min-h-[34px] px-2.5 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] disabled:opacity-50 text-white text-xs font-medium cursor-pointer shrink-0"
                          >
                            保存
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingGenre(null);
                              setRenameValue("");
                            }}
                            aria-label="取消更名"
                            className="min-w-[34px] min-h-[34px] rounded-lg border border-[#E2E5EA] text-[#5B6270] hover:text-[#111318] flex items-center justify-center cursor-pointer shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="flex items-center justify-between gap-2 text-xs mb-1.5 min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
                          {isMergeMode ? (
                            <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={isCheckedForMerge}
                                onChange={() => toggleMergeGenre(g.genre)}
                                className="w-4 h-4 rounded border-[#CBD5E1] text-[#2557D6] focus:ring-[#2557D6] shrink-0 cursor-pointer"
                              />
                              <span className="font-medium text-[#111318] truncate">
                                {g.genre}
                              </span>
                            </label>
                          ) : (
                            <span className="font-medium text-[#111318] truncate">
                              {g.genre}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono tabular-nums text-[#5B6270]">
                            {g.count} 张 · {g.spins} 次聆听
                          </span>
                          {!isMergeMode && (
                            <button
                              type="button"
                              onClick={() => startRenameGenre(g.genre)}
                              aria-label={`重命名流派 ${g.genre}`}
                              className="min-h-[26px] px-2 py-0.5 rounded-md border border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] text-[11px] font-medium text-[#5B6270] hover:text-[#111318] inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <Pencil className="w-2.5 h-2.5" />
                              <span>更名</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="h-2 w-full rounded-full bg-[#EBEDF0] overflow-hidden">
                      <div
                        className="h-full bg-[#2557D6] rounded-full"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white border border-[#E2E5EA] rounded-2xl p-4 sm:p-5 overflow-hidden">
            <h2 className="font-display text-base font-semibold text-[#111318] mb-3 flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-[#5B6270] shrink-0" />
              <span>近期放碟动态</span>
            </h2>
            {recentLogs.length === 0 ? (
              <p className="text-xs text-[#5B6270]">暂无具体时间记录，点击「聆听 +1」即可生成。</p>
            ) : (
              <ul className="divide-y divide-[#E2E5EA]">
                {recentLogs.map(({ log, vinyl }) => (
                  <li
                    key={log.id}
                    className="py-2.5 flex items-start justify-between gap-3 min-w-0"
                  >
                    <div className="min-w-0 flex-1 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => onSelectVinyl(vinyl)}
                        title={vinyl.title}
                        className="w-full max-w-full text-sm font-medium text-[#111318] hover:text-[#2557D6] truncate block text-left cursor-pointer"
                      >
                        {vinyl.title}
                      </button>
                      {log.note && (
                        <p className="text-xs text-[#5B6270] mt-0.5 line-clamp-1 break-words">
                          {log.note}
                        </p>
                      )}
                    </div>
                    <span className="font-mono text-xs tabular-nums text-[#8D95A5] shrink-0 pt-0.5">
                      {new Date(log.playedAt).toLocaleDateString("zh-CN", {
                        month: "2-digit",
                        day: "2-digit",
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
