import {
  BarChart3,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Disc3,
  Droplets,
  GitMerge,
  ImagePlus,
  Loader2,
  MapPin,
  Pencil,
  Play,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  buildClientAmbientContext,
  getGeoPromptStatus,
  loadCachedGeoCoords,
  requestBrowserCoordinates,
  setGeoPromptStatus,
} from "../lib/ambientContext";
import type { GeoPromptStatus } from "../lib/ambientContext";
import { apiFetch, safeReadJsonResponse } from "../lib/apiClient";
import {
  computeStylusUsage,
  loadStylusConfig,
  saveStylusConfig,
} from "../lib/careLedger";
import type { StylusConfig } from "../lib/careLedger";
import { normalizeArtistKey } from "../lib/db";
import { DEFAULT_DISC_COLOR_ID, getDiscColorPreset } from "../lib/discColors";
import type { PosterGridSize } from "../lib/posterGenerator";
import { useThemeRuntime } from "../lib/themeContext";
import type { ListeningLog, VinylRecord, WishlistItem } from "../types/vinyl";
import { CoverImage } from "./CoverImage";
import { PosterExportModal } from "./PosterExportModal";
import { SpinBurst } from "./SpinBurst";
import { VinylDiscGraphic } from "./VinylDiscPreview";

export interface AmbientPickState {
  vinylId: string;
  blurb: string;
}

interface StatsViewProps {
  vinyls: VinylRecord[];
  logs: ListeningLog[];
  wishlist: WishlistItem[];
  ambientPick: AmbientPickState | null;
  onAmbientPickChange: (next: AmbientPickState | null) => void;
  onSelectVinyl: (vinyl: VinylRecord) => void;
  onSpinVinyl?: (vinyl: VinylRecord) => void;
  onUpdateGenres: (sourceGenres: string[], targetGenre: string) => Promise<number>;
}

export function StatsView({
  vinyls,
  logs,
  wishlist,
  ambientPick,
  onAmbientPickChange,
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
  const [posterGridSize, setPosterGridSize] = useState<PosterGridSize>("3x3");
  const [isPosterModalOpen, setIsPosterModalOpen] = useState(false);

  // b3: AI Ambient Vinyl Picker (default blank; only picks when user clicks 「换一张」)
  const [geoPromptStatus, setGeoPromptStatusState] = useState<GeoPromptStatus>(() =>
    getGeoPromptStatus()
  );
  const [isAmbientPicking, setIsAmbientPicking] = useState(false);
  const [isAmbientSpinning, setIsAmbientSpinning] = useState(false);
  const [ambientBurstKey, setAmbientBurstKey] = useState(0);
  const { preset: themePreset } = useThemeRuntime();
  const recentPickIdsRef = useRef<string[]>([]);

  // b4: Stylus lifespan & care ledger state
  const [stylusConfig, setStylusConfig] = useState<StylusConfig>(() => loadStylusConfig());
  const [isEditingStylus, setIsEditingStylus] = useState(false);
  const [stylusNameInput, setStylusNameInput] = useState(stylusConfig.stylusName);
  const [stylusRatedInput, setStylusRatedInput] = useState(String(stylusConfig.ratedHours));
  const [stylusMinutesInput, setStylusMinutesInput] = useState(String(stylusConfig.avgSpinMinutes));
  const [stylusFeedback, setStylusFeedback] = useState<string | null>(null);

  const totalSpins = useMemo(
    () => vinyls.reduce((sum, v) => sum + (v.playCount || 0), 0),
    [vinyls]
  );

  const stylusSummary = useMemo(
    () => computeStylusUsage(stylusConfig, totalSpins),
    [stylusConfig, totalSpins]
  );

  const careOverview = useMemo(() => {
    const cleanedCount = vinyls.filter((v) => Boolean(v.lastCleanedAt)).length;
    const innerSleeveCount = vinyls.filter((v) => Boolean(v.innerSleeveChangedAt)).length;
    const staleThreshold = Date.now() - 180 * 24 * 60 * 60 * 1000;
    const needCleaning = vinyls
      .filter(
        (v) =>
          (v.playCount || 0) >= 4 &&
          (!v.lastCleanedAt || v.lastCleanedAt < staleThreshold)
      )
      .sort((a, b) => (b.playCount || 0) - (a.playCount || 0))
      .slice(0, 3);
    return { cleanedCount, innerSleeveCount, needCleaning };
  }, [vinyls]);

  const runAmbientPick = useCallback(
    async (explicitCoords?: { lat: number; lon: number } | null) => {
      if (vinyls.length === 0) return;
      setIsAmbientPicking(true);

      const excludeIds = recentPickIdsRef.current.slice(-Math.max(1, Math.min(6, vinyls.length - 1)));
      try {
        let coordsToSend = explicitCoords;
        if (coordsToSend === undefined && getGeoPromptStatus() === "granted") {
          const cached = loadCachedGeoCoords();
          if (cached) {
            coordsToSend = { lat: cached.lat, lon: cached.lon };
          } else {
            coordsToSend = await requestBrowserCoordinates(5000);
          }
        }

        const res = await apiFetch("/api/vinyl/ambient-pick", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            collection: vinyls.map((v) => ({
              id: v.id,
              title: v.title,
              artist: v.artist,
              year: v.year,
              genre: v.genre,
              moodTags: v.moodTags,
              playCount: v.playCount,
              lastPlayedAt: v.lastPlayedAt,
            })),
            excludeIds,
            coords: coordsToSend || null,
            clientContext: buildClientAmbientContext(),
          }),
        });

        const payload = await safeReadJsonResponse<{
          selectedId?: string;
          blurb?: string;
        }>(res);

        if (res.ok && payload.selectedId && vinyls.some((v) => v.id === payload.selectedId)) {
          recentPickIdsRef.current = [...recentPickIdsRef.current.slice(-8), payload.selectedId];
          onAmbientPickChange({
            vinylId: payload.selectedId,
            blurb:
              payload.blurb?.trim() ||
              "夜色渐缓时最适合把唱针轻轻落在这张唱片上。温润的模拟声底与舒缓律动会慢慢铺满房间，让此刻时间慢慢静下来。",
          });
          return;
        }
        throw new Error("fallback");
      } catch {
        const excludeSet = new Set(excludeIds);
        const pool = vinyls.filter((v) => !excludeSet.has(v.id));
        const finalPool = pool.length > 0 ? pool : vinyls;
        const chosen = finalPool[Math.floor(Math.random() * finalPool.length)];
        if (chosen) {
          recentPickIdsRef.current = [...recentPickIdsRef.current.slice(-8), chosen.id];
          onAmbientPickChange({
            vinylId: chosen.id,
            blurb:
              "此刻正好适合给转盘落针，听一段不赶时间的音乐。让黑胶沟槽里的温暖声响陪着你，把忙碌的思绪先搁在一旁。",
          });
        }
      } finally {
        setIsAmbientPicking(false);
      }
    },
    [vinyls, onAmbientPickChange]
  );

  useEffect(() => {
    if (vinyls.length === 0) {
      if (ambientPick !== null) onAmbientPickChange(null);
      return;
    }
    if (ambientPick && !vinyls.some((v) => v.id === ambientPick.vinylId)) {
      onAmbientPickChange(null);
    }
  }, [vinyls, ambientPick, onAmbientPickChange]);

  const ambientVinyl = useMemo(() => {
    if (!ambientPick || vinyls.length === 0) return null;
    return vinyls.find((v) => v.id === ambientPick.vinylId) || null;
  }, [vinyls, ambientPick]);

  async function handleAllowGeoForAmbientPick() {
    setIsAmbientPicking(true);
    try {
      const coords = await requestBrowserCoordinates();
      const nextStatus: GeoPromptStatus = coords ? "granted" : "declined";
      setGeoPromptStatus(nextStatus);
      setGeoPromptStatusState(nextStatus);
    } finally {
      setIsAmbientPicking(false);
    }
  }

  function handleSkipGeoForAmbientPick() {
    setGeoPromptStatus("declined");
    setGeoPromptStatusState("declined");
  }

  function handleSaveStylusConfig(e: FormEvent) {
    e.preventDefault();
    const nextRated = Math.max(50, Math.min(5000, Math.round(Number(stylusRatedInput) || 800)));
    const nextMinutes = Math.max(5, Math.min(180, Math.round(Number(stylusMinutesInput) || 40)));
    const next: StylusConfig = {
      ...stylusConfig,
      stylusName: stylusNameInput.trim() || "黑胶唱针",
      ratedHours: nextRated,
      avgSpinMinutes: nextMinutes,
    };
    saveStylusConfig(next);
    setStylusConfig(next);
    setIsEditingStylus(false);
    setStylusFeedback("唱针参数已更新");
    setTimeout(() => setStylusFeedback(null), 2400);
  }

  function handleResetNewStylus() {
    const next: StylusConfig = {
      ...stylusConfig,
      stylusName: stylusNameInput.trim() || stylusConfig.stylusName,
      ratedHours: Math.max(50, Math.min(5000, Math.round(Number(stylusRatedInput) || stylusConfig.ratedHours))),
      avgSpinMinutes: Math.max(5, Math.min(180, Math.round(Number(stylusMinutesInput) || stylusConfig.avgSpinMinutes))),
      installedAt: Date.now(),
      baselineSpins: totalSpins,
    };
    saveStylusConfig(next);
    setStylusConfig(next);
    setIsEditingStylus(false);
    setStylusFeedback("已记录更换新唱针，工时已从 0 重新累计");
    setTimeout(() => setStylusFeedback(null), 2800);
  }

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
      .slice(0, 5);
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
      .slice(0, 5);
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
      <div className="pb-5 border-b border-[#E2E5EA] space-y-4">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-[#111318] tracking-tight">
            聆听统计与放碟轨迹
          </h1>
          <p className="mt-1 text-sm text-[#5B6270]">
            {themePreset === "christmas"
              ? "Winter Vinyl · 冬夜暖炉与旋转的黑胶"
              : themePreset === "cny"
                ? "丙午岁新 · 天马听歌时，记录每一次转动"
                : "记录黑胶转盘上的每一次转动、流派分布与盘面色彩档案"}
          </p>
        </div>

        <div className="flex items-center justify-center gap-2 w-full">
          <div
            role="group"
            aria-label="海报宫格尺寸"
            className="flex items-center gap-0.5 p-1 bg-[#EBEDF0] rounded-xl"
          >
            {(["2x2", "3x3", "4x4"] as const).map((sz) => {
              const active = posterGridSize === sz;
              const label = sz === "2x2" ? "2×2" : sz === "3x3" ? "3×3" : "4×4";
              return (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setPosterGridSize(sz)}
                  aria-pressed={active}
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-mono font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    active
                      ? "bg-white text-[#111318] shadow-xs"
                      : "text-[#5B6270] hover:text-[#111318]"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setIsPosterModalOpen(true)}
            className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#E2E5EA] bg-white hover:bg-[#EEF4FF] hover:border-[#2557D6] text-xs font-medium text-[#111318] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
          >
            <ImagePlus className="w-4 h-4 text-[#2557D6]" />
            <span>生成海报</span>
          </button>
        </div>
      </div>

      {/* b3: AI Ambient Vinyl Picker (default blank; updates only when clicking 「换一张」) */}
      <div className="bg-white border border-[#E2E5EA] rounded-2xl p-4 md:p-5 space-y-4">
        {geoPromptStatus === "pending" ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#EEF4FF] text-[#2557D6] flex items-center justify-center shrink-0 mt-0.5">
                <MapPin className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#111318]">
                  开启位置参考以优化情绪/场景点歌推荐
                </p>
                <p className="text-xs text-[#5B6270] mt-0.5 leading-relaxed">
                  授权后将静默用于感知当地气候氛围，帮你从架上挑选更合拍的黑胶；暂不开启也可随时使用。
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 w-full sm:w-auto sm:min-w-[300px] shrink-0">
              <button
                type="button"
                disabled={isAmbientPicking}
                onClick={handleSkipGeoForAmbientPick}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] text-xs font-medium text-[#111318] inline-flex items-center justify-center whitespace-nowrap cursor-pointer"
              >
                暂不开启定位
              </button>
              <button
                type="button"
                disabled={isAmbientPicking}
                onClick={() => void handleAllowGeoForAmbientPick()}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                {isAmbientPicking ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <MapPin className="w-3.5 h-3.5" />
                )}
                <span>允许开启定位</span>
              </button>
            </div>
          </div>
        ) : !ambientVinyl ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F6F7F8] flex items-center justify-center shrink-0">
                <Disc3
                  className={`w-6 h-6 text-[#8D95A5] ${isAmbientPicking ? "animate-spin text-[#2557D6]" : ""}`}
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#2557D6]">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>此刻点碟</span>
                </div>
                <p className="text-sm font-medium text-[#111318] mt-1">
                  {isAmbientPicking
                    ? "正在结合此刻氛围为你挑选黑胶..."
                    : "此刻点碟默认留白"}
                </p>
                <p className="text-xs text-[#5B6270] mt-0.5 leading-relaxed">
                  {isAmbientPicking
                    ? "请稍候片刻，唱针马上就位。"
                    : "点击右侧「换一张」即可为你随机挑选一张与此时氛围合拍的黑胶唱片。"}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end shrink-0">
              <button
                type="button"
                disabled={isAmbientPicking}
                onClick={() => void runAmbientPick()}
                className="min-h-[40px] px-4 py-1.5 rounded-lg border border-[#2557D6] bg-[#EEF4FF] hover:bg-[#DDE9FF] disabled:opacity-50 text-xs font-medium text-[#1D46B3] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                {isAmbientPicking ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Shuffle className="w-3.5 h-3.5" />
                )}
                <span>换一张</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <button
              type="button"
              onClick={() => onSelectVinyl(ambientVinyl)}
              className="flex items-start gap-3.5 min-w-0 flex-1 text-left cursor-pointer group"
            >
              <div
                className={`relative w-16 h-16 sm:w-[76px] sm:h-[76px] shrink-0 mt-0.5 transition-all duration-300 ${
                  isAmbientSpinning ? "mr-4" : ""
                }`}
              >
                <div
                  aria-hidden="true"
                  className={`absolute top-1/2 -translate-y-1/2 right-0 w-14 h-14 sm:w-16 sm:h-16 transition-all duration-300 pointer-events-none ${
                    isAmbientSpinning
                      ? "opacity-100 translate-x-5"
                      : "opacity-0 translate-x-0 group-hover:opacity-100 group-hover:translate-x-2"
                  }`}
                >
                  <div className={`w-full h-full ${isAmbientSpinning ? "animate-vinyl-spin" : ""}`}>
                    <VinylDiscGraphic
                      preset={getDiscColorPreset(ambientVinyl.discColor)}
                      size={64}
                      className="w-full h-full drop-shadow-xs"
                    />
                  </div>
                </div>
                <div
                  className={`relative z-10 w-full h-full rounded-xl overflow-hidden border border-[#E2E5EA] bg-[#EBEDF0] gl-sleeve-frame transition-transform duration-300 ${
                    isAmbientSpinning ? "-translate-x-1" : ""
                  }`}
                >
                  <CoverImage
                    src={ambientVinyl.coverImage}
                    alt={ambientVinyl.title}
                    title={ambientVinyl.title}
                    compact
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#2557D6]">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>此刻点碟</span>
                </div>
                <h2 className="font-display text-base md:text-lg font-bold text-[#111318] group-hover:text-[#2557D6] truncate mt-0.5 transition-colors">
                  {ambientVinyl.title}
                </h2>
                <p className="text-xs text-[#5B6270] truncate mt-0.5 tabular-nums">
                  {[
                    ambientVinyl.artist,
                    ambientVinyl.genre,
                    ambientVinyl.year,
                    `已听 ${ambientVinyl.playCount || 0} 次`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <p className="text-xs text-[#374151] mt-2 leading-relaxed whitespace-pre-line">
                  {isAmbientPicking ? "正在为你挑选下一张唱片..." : ambientPick?.blurb}
                </p>
              </div>
            </button>

            <div className="flex items-center gap-2 w-full sm:w-auto shrink-0 pt-1">
              <button
                type="button"
                disabled={isAmbientPicking}
                onClick={() => void runAmbientPick()}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] disabled:opacity-50 text-xs font-medium text-[#111318] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                {isAmbientPicking ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2557D6]" />
                ) : (
                  <Shuffle className="w-3.5 h-3.5 text-[#2557D6]" />
                )}
                <span>换一张</span>
              </button>

              {onSpinVinyl && (
                <button
                  type="button"
                  onClick={() => {
                    setIsAmbientSpinning(true);
                    setAmbientBurstKey((k) => k + 1);
                    onSpinVinyl(ambientVinyl);
                    setTimeout(() => setIsAmbientSpinning(false), 2450);
                  }}
                  className="relative z-20 min-h-[38px] px-3 py-1.5 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {isAmbientSpinning && <SpinBurst burstKey={ambientBurstKey} />}
                  {isAmbientSpinning ? (
                    <Disc3 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current" />
                  )}
                  <span>{isAmbientSpinning ? "放碟中" : "聆听 +1"}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onSelectVinyl(ambientVinyl)}
                className="ml-auto sm:ml-0 min-h-[38px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#F6F7F8] text-xs font-medium text-[#111318] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <span>详情</span>
                <ChevronRight className="w-3.5 h-3.5 text-[#8D95A5]" />
              </button>
            </div>
          </div>
        )}
      </div>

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
        {/* Left Column: Recent Logs (Top 5) above Top Played Records (Top 5) + Disc Color Stats */}
        <div className="lg:col-span-7 min-w-0 space-y-6">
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
        </div>
      </div>

      {/* b4: Stylus Lifespan & Vinyl Care Ledger */}
      <div className="bg-white border border-[#E2E5EA] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h2 className="font-display text-base font-semibold text-[#111318] flex items-center gap-1.5">
              <Disc3 className="w-4 h-4 text-[#2557D6]" />
              <span>唱针工时与黑胶养护账本</span>
            </h2>
            <p className="text-xs text-[#5B6270] mt-0.5 tabular-nums">
              {stylusConfig.stylusName} · 启用日期{" "}
              {new Date(stylusConfig.installedAt).toLocaleDateString("zh-CN")} · 每张按{" "}
              {stylusConfig.avgSpinMinutes} 分钟估算
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setStylusNameInput(stylusConfig.stylusName);
              setStylusRatedInput(String(stylusConfig.ratedHours));
              setStylusMinutesInput(String(stylusConfig.avgSpinMinutes));
              setIsEditingStylus((v) => !v);
            }}
            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] text-xs font-medium text-[#111318] inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#5B6270]" />
            <span>{isEditingStylus ? "收起设置" : "校准唱针 / 换新"}</span>
          </button>
        </div>

        {stylusFeedback && (
          <p className="text-xs text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg px-3 py-2">
            {stylusFeedback}
          </p>
        )}

        {isEditingStylus && (
          <form
            onSubmit={handleSaveStylusConfig}
            className="p-3.5 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#5B6270] mb-1">
                  唱头 / 唱针型号
                </label>
                <input
                  type="text"
                  value={stylusNameInput}
                  onChange={(e) => setStylusNameInput(e.target.value)}
                  placeholder="例如：Ortofon 2M Red"
                  className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#E2E5EA] bg-white text-xs text-[#111318]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#5B6270] mb-1">
                  额定寿命（小时）
                </label>
                <input
                  type="number"
                  min={50}
                  max={5000}
                  value={stylusRatedInput}
                  onChange={(e) => setStylusRatedInput(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#E2E5EA] bg-white text-xs font-mono tabular-nums text-[#111318]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#5B6270] mb-1">
                  单张平均聆听（分钟）
                </label>
                <input
                  type="number"
                  min={5}
                  max={180}
                  value={stylusMinutesInput}
                  onChange={(e) => setStylusMinutesInput(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#E2E5EA] bg-white text-xs font-mono tabular-nums text-[#111318]"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleResetNewStylus}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] text-xs font-medium cursor-pointer"
              >
                刚换了新唱针（工时归零重计）
              </button>
              <button
                type="submit"
                className="min-h-[36px] px-4 py-1.5 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>保存参数</span>
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          <div className="md:col-span-7 space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-medium text-[#111318] tabular-nums">
                已累计{" "}
                <strong className="font-mono text-base text-[#2557D6]">
                  {stylusSummary.usedHours}
                </strong>{" "}
                / {stylusSummary.ratedHours} 小时（{stylusSummary.spinsSinceInstall} 次放碟）
              </span>
              <span
                className={`text-xs font-medium ${
                  stylusSummary.statusTone === "replace"
                    ? "text-[#DC2626]"
                    : stylusSummary.statusTone === "warning"
                      ? "text-[#B45309]"
                      : "text-[#15803D]"
                }`}
              >
                {stylusSummary.statusLabel}
              </span>
            </div>

            <div className="h-2.5 w-full rounded-full bg-[#EBEDF0] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  stylusSummary.statusTone === "replace"
                    ? "bg-[#DC2626]"
                    : stylusSummary.statusTone === "warning"
                      ? "bg-[#D97706]"
                      : "bg-[#2557D6]"
                }`}
                style={{ width: `${Math.max(4, stylusSummary.usagePercent)}%` }}
              />
            </div>

            <p className="text-xs text-[#5B6270] tabular-nums">
              已消耗约 {stylusSummary.usagePercent}% 寿命 · 预计还可聆听约{" "}
              {stylusSummary.remainingHours} 小时
            </p>
          </div>

          <div className="md:col-span-5 p-3.5 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#5B6270] inline-flex items-center gap-1">
                <Droplets className="w-3.5 h-3.5 text-[#2557D6]" />
                <span>洗碟打卡进度</span>
              </span>
              <span className="font-mono font-semibold text-[#111318] tabular-nums">
                {careOverview.cleanedCount} / {vinyls.length} 张
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#5B6270]">已换防静电内袋</span>
              <span className="font-mono font-semibold text-[#111318] tabular-nums">
                {careOverview.innerSleeveCount} / {vinyls.length} 张
              </span>
            </div>

            {careOverview.needCleaning.length > 0 && (
              <div className="pt-2 border-t border-[#E2E5EA]">
                <span className="text-[11px] text-[#5B6270] block mb-1">
                  常听待洗碟推荐：
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {careOverview.needCleaning.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectVinyl(item)}
                      className="text-[11px] font-medium text-[#2557D6] hover:underline truncate max-w-[160px] cursor-pointer"
                    >
                      《{item.title}》
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <PosterExportModal
        isOpen={isPosterModalOpen}
        onClose={() => setIsPosterModalOpen(false)}
        mode="grid3x3"
        vinyls={vinyls}
        initialGridSize={posterGridSize}
      />
    </section>
  );
}
