import {
  Check,
  Clock,
  Copy,
  Disc3,
  Droplets,
  Edit3,
  ExternalLink,
  ImagePlus,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { useScrollLock } from "../hooks/useScrollLock";
import { apiFetch, safeReadJsonResponse } from "../lib/apiClient";
import { formatCareDateLabel } from "../lib/careLedger";
import { isVariousArtists } from "../lib/db";
import { compressImageFile, convertDataUrlToSquareWebp } from "../lib/imageUtils";
import { DEFAULT_DISC_COLOR_ID, getDiscColorPreset } from "../lib/discColors";
import type {
  AlbumSearchSummary,
  DatabaseTier,
  ListeningLog,
  MusicPlatformLinks,
  TrackItem,
  VinylRecord,
} from "../types/vinyl";
import { CoverImage } from "./CoverImage";
import { PosterExportModal } from "./PosterExportModal";
import { isCompilationVinyl } from "./SeriesCatalogView";
import type { SeriesTarget } from "./SeriesCatalogView";
import { SpinBurst } from "./SpinBurst";
import { StarRating } from "./StarRating";
import { CoverWithHalfVinyl, DiscColorSelectorGrid } from "./VinylDiscPreview";

interface VinylDetailDrawerProps {
  vinyl: VinylRecord | null;
  logs: ListeningLog[];
  onClose: () => void;
  onSpinVinyl: (vinyl: VinylRecord, note?: string) => Promise<void>;
  onUpdateVinyl: (updated: VinylRecord) => Promise<void>;
  onPatchVinyl: (
    vinylId: string,
    patch: Partial<VinylRecord>,
    silent?: boolean
  ) => Promise<void>;
  onDeleteVinyl: (vinylId: string) => Promise<void>;
  onDeleteLog: (logId: string, vinylId: string) => Promise<void>;
  onOpenArtistProfile: (artistName: string) => void;
  onOpenSeriesCatalog: (target: SeriesTarget) => void;
}

function formatTracklistText(tracks: TrackItem[] | undefined): string {
  if (!tracks || tracks.length === 0) return "";
  return tracks
    .map((t) => (t.duration ? `${t.title} | ${t.duration}` : t.title))
    .join("\n");
}

function parseTracklistText(raw: string): TrackItem[] {
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, idx) => {
      const parts = line.split("|");
      const title = parts[0].trim();
      const duration = parts[1]?.trim() || "";
      return {
        disc: 1,
        number: idx + 1,
        title,
        duration: duration || undefined,
      };
    });
}

export function VinylDetailDrawer({
  vinyl,
  logs,
  onClose,
  onSpinVinyl,
  onUpdateVinyl,
  onPatchVinyl,
  onDeleteVinyl,
  onDeleteLog,
  onOpenArtistProfile,
  onOpenSeriesCatalog,
}: VinylDetailDrawerProps) {
  const [spinNote, setSpinNote] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isRefreshingCover, setIsRefreshingCover] = useState(false);
  const [coverFeedback, setCoverFeedback] = useState<string | null>(null);
  const [isEnriching, setIsEnriching] = useState(false);
  const [enrichFeedback, setEnrichFeedback] = useState<string | null>(null);
  const coverUploadRef = useRef<HTMLInputElement>(null);
  const editCoverUploadRef = useRef<HTMLInputElement>(null);
  const autoEnrichedIdsRef = useRef<Set<string>>(new Set());

  const [editTitle, setEditTitle] = useState("");
  const [editArtist, setEditArtist] = useState("");
  const [editYear, setEditYear] = useState("");
  const [editGenre, setEditGenre] = useState("");
  const [editLabel, setEditLabel] = useState("");
  const [editFormat, setEditFormat] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editRating, setEditRating] = useState<number | undefined>(undefined);
  const [editDiscColor, setEditDiscColor] = useState<string>(DEFAULT_DISC_COLOR_ID);
  const [editIsCompilation, setEditIsCompilation] = useState(false);
  const [editSeriesName, setEditSeriesName] = useState("");
  const [editCoverImage, setEditCoverImage] = useState("");
  const [editTracklistText, setEditTracklistText] = useState("");
  const [coverTriedTier, setCoverTriedTier] = useState<DatabaseTier>("top1");
  const [enrichTriedTier, setEnrichTriedTier] = useState<DatabaseTier>("top1");
  const [isLoadingSummary, setIsLoadingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [doubaoCopiedMsg, setDoubaoCopiedMsg] = useState<string | null>(null);
  const [careNoteInput, setCareNoteInput] = useState("");
  const [careFeedback, setCareFeedback] = useState<string | null>(null);
  const [isPosterOpen, setIsPosterOpen] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const [spinAnimKey, setSpinAnimKey] = useState(0);
  const spinTimerRef = useRef<number | null>(null);

  useScrollLock(Boolean(vinyl));

  useEffect(() => {
    return () => {
      if (spinTimerRef.current !== null) {
        window.clearTimeout(spinTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!vinyl) return;
    if (spinTimerRef.current !== null) {
      window.clearTimeout(spinTimerRef.current);
      spinTimerRef.current = null;
    }
    setIsSpinning(false);
    setIsEditing(false);
    setConfirmDelete(false);
    setIsRefreshingCover(false);
    setCoverFeedback(null);
    setEnrichFeedback(null);
    setSummaryError(null);
    setDoubaoCopiedMsg(null);
    setCoverTriedTier("top1");
    setEnrichTriedTier("top1");
    setSpinNote("");
    setEditTitle(vinyl.title);
    setEditArtist(vinyl.artist);
    setEditYear(vinyl.year);
    setEditGenre(vinyl.genre);
    setEditLabel(vinyl.label);
    setEditFormat(vinyl.format);
    setEditNotes(vinyl.notes || "");
    setEditRating(vinyl.rating);
    setEditDiscColor(vinyl.discColor || DEFAULT_DISC_COLOR_ID);
    setEditIsCompilation(isCompilationVinyl(vinyl));
    setEditSeriesName(vinyl.seriesName || "");
    setEditCoverImage(vinyl.coverImage || "");
    setEditTracklistText(formatTracklistText(vinyl.tracklist));
    setCareNoteInput(vinyl.careNote || "");
    setCareFeedback(null);
    setIsPosterOpen(false);
  }, [vinyl?.id]);

  // Automatically fetch & locally cache Apple Music link + tracklist if missing for this disc
  useEffect(() => {
    if (!vinyl || !vinyl.title.trim()) return;
    const hasApple = Boolean(vinyl.musicLinks?.appleMusic);
    const hasTracks = Boolean(vinyl.tracklist && vinyl.tracklist.length > 0);
    if ((hasApple && hasTracks) || autoEnrichedIdsRef.current.has(vinyl.id)) {
      return;
    }
    autoEnrichedIdsRef.current.add(vinyl.id);
    void enrichMetadataForVinyl(vinyl, true);
  }, [vinyl?.id]);

  const singleVinylList = useMemo(() => (vinyl ? [vinyl] : []), [vinyl]);

  if (!vinyl) return null;

  const albumLogs = logs.filter((l) => l.vinylId === vinyl.id);

  async function enrichMetadataForVinyl(
    target: VinylRecord,
    silent = false,
    databaseTier: DatabaseTier = "top1"
  ) {
    setIsEnriching(true);
    if (!silent) {
      setEnrichFeedback(null);
      setEnrichTriedTier(databaseTier);
    }
    try {
      const res = await apiFetch("/api/vinyl/enrich", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: target.title,
          artist: target.artist,
          year: target.year,
          isCompilation: isCompilationVinyl(target),
          seriesName: target.seriesName || "",
          databaseTier,
        }),
      });
      const payload = await safeReadJsonResponse<{
        musicLinks?: MusicPlatformLinks;
        tracklist?: TrackItem[];
        matchedDatabaseLabel?: string;
        trackSource?: string;
        error?: string;
      }>(res, "匹配平台链接与歌单失败。");
      if (!res.ok) {
        if (!silent) throw new Error(payload.error || "匹配平台链接与歌单失败。");
        return;
      }

      const pickLink = (incoming?: string, existing?: string) => {
        if (!incoming) return existing;
        const isSearchFallback =
          incoming.includes("search?term=") ||
          incoming.includes("/search/m/") ||
          incoming.includes("/ryqq/search");
        if (isSearchFallback && existing && !existing.includes("search")) {
          return existing;
        }
        return incoming;
      };

      const nextLinks: MusicPlatformLinks = {
        netease: pickLink(payload.musicLinks?.netease, target.musicLinks?.netease),
        qqMusic: pickLink(payload.musicLinks?.qqMusic, target.musicLinks?.qqMusic),
        appleMusic: pickLink(payload.musicLinks?.appleMusic, target.musicLinks?.appleMusic),
      };
      const nextTracklist =
        Array.isArray(payload.tracklist) && payload.tracklist.length > 0
          ? payload.tracklist
          : target.tracklist || [];

      await onPatchVinyl(
        target.id,
        {
          musicLinks: nextLinks,
          tracklist: nextTracklist.length > 0 ? nextTracklist : undefined,
        },
        silent
      );

      if (!silent) {
        const dbName = payload.matchedDatabaseLabel || databaseTier.toUpperCase();
        setEnrichFeedback(
          Array.isArray(payload.tracklist) && payload.tracklist.length > 0
            ? `${dbName} 已匹配并缓存 ${payload.tracklist.length} 首完整曲目单`
            : `${dbName} 暂未检索到完整曲目表，可点击下方切换 Top 2 / Top 3 数据库重试`
        );
      }
    } catch (err) {
      if (!silent) {
        setEnrichFeedback(
          err instanceof Error ? err.message : "匹配失败，请检查网络连接后重试。"
        );
      }
    } finally {
      setIsEnriching(false);
    }
  }

  async function handleLogSpin() {
    if (!vinyl) return;
    if (spinTimerRef.current !== null) {
      window.clearTimeout(spinTimerRef.current);
    }
    setIsSpinning(false);
    requestAnimationFrame(() => {
      setSpinAnimKey((k) => k + 1);
      setIsSpinning(true);
    });
    spinTimerRef.current = window.setTimeout(() => {
      setIsSpinning(false);
      spinTimerRef.current = null;
    }, 2450);
    await onSpinVinyl(vinyl, spinNote.trim() || undefined);
    setSpinNote("");
  }

  async function handleRatingChange(nextRating: number | undefined) {
    if (!vinyl) return;
    setEditRating(nextRating);
    await onPatchVinyl(vinyl.id, { rating: nextRating }, true);
  }

  async function handleDiscColorChange(nextColorId: string) {
    if (!vinyl) return;
    setEditDiscColor(nextColorId);
    await onPatchVinyl(vinyl.id, { discColor: nextColorId }, true);
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!vinyl || !editTitle.trim() || !editArtist.trim()) return;
    const nextIsComp =
      editIsCompilation || Boolean(editSeriesName.trim()) || isVariousArtists(editArtist);

    const parsedTracklist = parseTracklistText(editTracklistText);

    await onUpdateVinyl({
      ...vinyl,
      title: editTitle.trim(),
      artist: editArtist.trim(),
      year: editYear.trim(),
      genre: editGenre.trim(),
      label: editLabel.trim(),
      format: editFormat.trim(),
      notes: editNotes.trim(),
      rating: editRating,
      discColor: editDiscColor || DEFAULT_DISC_COLOR_ID,
      coverImage: editCoverImage,
      tracklist: parsedTracklist.length > 0 ? parsedTracklist : undefined,
      isCompilation: nextIsComp,
      seriesName: editSeriesName.trim() || undefined,
    });
    setIsEditing(false);
  }

  async function handleGenerateSearchSummary(target: VinylRecord) {
    if (!target.title.trim() || isLoadingSummary) return;
    setIsLoadingSummary(true);
    setSummaryError(null);
    try {
      const res = await apiFetch("/api/vinyl/search-summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: target.title,
          artist: isVariousArtists(target.artist) ? "" : target.artist,
          year: target.year,
          label: target.label,
          genre: target.genre,
        }),
      });
      const payload = await safeReadJsonResponse<AlbumSearchSummary & { error?: string }>(
        res,
        "生成站内检索摘要失败，请稍后重试。"
      );
      if (!res.ok) {
        throw new Error(payload.error || "生成站内检索摘要失败，请稍后重试。");
      }
      await onPatchVinyl(target.id, { searchSummary: payload }, true);
    } catch (err) {
      setSummaryError(
        err instanceof Error ? err.message : "无法生成站内检索摘要，请检查网络连接。"
      );
    } finally {
      setIsLoadingSummary(false);
    }
  }

  function handleCopyDoubaoQuery(target: VinylRecord) {
    const artistPart = isVariousArtists(target.artist) ? "" : ` - ${target.artist}`;
    const prompt = `请详细介绍黑胶专辑《${target.title}》${artistPart} 的发行背景、历史评价、压片版本看点与代表曲目。`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(prompt).then(
        () => {
          setDoubaoCopiedMsg(
            `已复制「${target.title}」检索词，前往豆包 App / 网页可直接粘贴搜索`
          );
          setTimeout(() => setDoubaoCopiedMsg(null), 4000);
        },
        () => {
          setDoubaoCopiedMsg(`请手动搜索：《${target.title}》${artistPart}`);
          setTimeout(() => setDoubaoCopiedMsg(null), 4000);
        }
      );
    }
  }

  async function handleReplaceWithOfficialCover(
    inEditForm = false,
    databaseTier: DatabaseTier = "top1"
  ) {
    if (!vinyl) return;
    const targetTitle = inEditForm ? editTitle.trim() : vinyl.title;
    const targetArtist = inEditForm ? editArtist.trim() : vinyl.artist;
    const targetYear = inEditForm ? editYear.trim() : vinyl.year;
    const targetSeries = inEditForm ? editSeriesName.trim() : vinyl.seriesName || "";
    const targetComp = inEditForm ? editIsCompilation : isCompilationVinyl(vinyl);
    const currentCover = inEditForm ? editCoverImage : vinyl.coverImage;

    if (!targetTitle) return;
    setIsRefreshingCover(true);
    setCoverFeedback(null);
    setCoverTriedTier(databaseTier);
    try {
      const refDataUrl = currentCover?.startsWith("data:image") ? currentCover : undefined;
      const res = await apiFetch("/api/vinyl/official-cover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: targetTitle,
          artist: targetArtist,
          year: targetYear,
          isCompilation: targetComp,
          seriesName: targetSeries,
          databaseTier,
          referenceImageBase64: refDataUrl,
        }),
      });
      const payload = await safeReadJsonResponse<{
        coverImage?: string;
        source?: string;
        matchedDatabaseLabel?: string;
        rejectedReason?: string;
        error?: string;
      }>(res, "官方封面匹配失败。");
      if (!res.ok) {
        throw new Error(payload.error || "官方封面匹配失败。");
      }
      if (!payload.coverImage) {
        setCoverFeedback(
          payload.rejectedReason ||
            "暂未找到完全同版一致的高清官方封面，未替换当前封面。"
        );
        return;
      }
      const dbLabel = payload.matchedDatabaseLabel || payload.source || "";
      if (inEditForm) {
        setEditCoverImage(payload.coverImage);
        setCoverFeedback(
          `已从 ${dbLabel} 匹配高清官方封面，点击底部「保存修改」生效`
        );
      } else {
        await onPatchVinyl(
          vinyl.id,
          { coverImage: payload.coverImage },
          true
        );
        setCoverFeedback(`已替换为同版高清官方封面（${dbLabel}）`);
      }
    } catch (err) {
      setCoverFeedback(
        err instanceof Error ? err.message : "官方封面匹配失败，请稍后重试。"
      );
    } finally {
      setIsRefreshingCover(false);
    }
  }

  async function handleUploadCustomWebpCover(
    e: ChangeEvent<HTMLInputElement>,
    inEditForm = false
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !vinyl) return;

    setIsRefreshingCover(true);
    setCoverFeedback(null);
    try {
      const compressed = await compressImageFile(file);
      const webpCover = await convertDataUrlToSquareWebp(compressed.dataUrl, 800, 0.84);
      if (inEditForm) {
        setEditCoverImage(webpCover);
        setCoverFeedback("已载入新主图（800×800 WebP），点击「保存修改」即可生效");
      } else {
        await onPatchVinyl(vinyl.id, { coverImage: webpCover }, true);
        setCoverFeedback("已保存为 800×800 WebP 本地封面");
      }
    } catch (err) {
      setCoverFeedback(
        err instanceof Error ? err.message : "图片处理失败，请更换一张照片。"
      );
    } finally {
      setIsRefreshingCover(false);
    }
  }

  const cleanQueryText = `${vinyl.title} ${isVariousArtists(vinyl.artist) ? "" : vinyl.artist}`.trim();
  const cleanSearchFallback = encodeURIComponent(cleanQueryText);
  const appleMusicSearchUrl = `https://music.apple.com/search?term=${cleanSearchFallback}`;
  const doubaoHomeUrl = "https://www.doubao.com/";
  const googleSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(`${cleanQueryText} vinyl album`)}`;

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end bg-black/50 backdrop-blur-xs overscroll-contain">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${vinyl.title} 详情`}
        className="w-full md:max-w-lg bg-white rounded-t-3xl md:rounded-none md:border-l border-[#E2E5EA] max-h-[92dvh] md:max-h-full flex flex-col overflow-hidden"
      >
        <div className="md:hidden w-10 h-1.5 bg-[#D1D5DB] rounded-full mx-auto mt-3 shrink-0" />

        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E2E5EA] flex items-center justify-between gap-3 shrink-0">
          <span className="text-sm font-semibold text-[#111318] truncate">
            {isEditing ? "编辑唱片档案与主图" : "唱片档案详情"}
          </span>
          <div className="flex items-center gap-1">
            {!isEditing && (
              <button
                type="button"
                onClick={() => setIsPosterOpen(true)}
                aria-label="生成晒碟海报"
                title="生成晒碟海报"
                className="min-h-[44px] px-2.5 flex items-center justify-center gap-1.5 rounded-lg text-[#5B6270] hover:text-[#2557D6] hover:bg-[#EEF4FF] text-xs font-medium cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                <span className="hidden sm:inline">生成海报</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setCoverFeedback(null);
                setIsEditing((v) => !v);
              }}
              aria-label="编辑信息"
              className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg cursor-pointer ${
                isEditing
                  ? "bg-[#EEF4FF] text-[#2557D6]"
                  : "text-[#5B6270] hover:text-[#111318] hover:bg-[#F6F7F8]"
              }`}
            >
              <Edit3 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭详情"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[#5B6270] hover:text-[#111318] hover:bg-[#F6F7F8] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 overflow-y-auto overscroll-contain flex-1 space-y-6 pb-safe">
          {!isEditing ? (
            <>
              {/* Album Cover with Peeking Half-Vinyl Disc & Core Metadata */}
              <div className="space-y-4">
                <CoverWithHalfVinyl
                  key={`${vinyl.id}-${spinAnimKey}`}
                  coverImage={vinyl.coverImage}
                  alt={`${vinyl.title} 封面`}
                  title={vinyl.title}
                  discColor={vinyl.discColor}
                  spinning={isSpinning}
                  onChangeColor={(nextColor) => void handleDiscColorChange(nextColor)}
                />

                <div className="min-w-0">
                  <h2 className="font-display text-xl font-bold text-[#111318] leading-snug">
                    {vinyl.title}
                  </h2>

                  {isCompilationVinyl(vinyl) ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenSeriesCatalog({
                          seriesName: vinyl.seriesName || "",
                          albumTitle: vinyl.title,
                          coverImage: vinyl.coverImage,
                          vinylId: vinyl.id,
                        });
                      }}
                      className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-medium text-[#2557D6] hover:underline cursor-pointer text-left"
                    >
                      <Layers className="w-4 h-4 shrink-0" />
                      <span>
                        {vinyl.seriesName
                          ? `合辑系列：${vinyl.seriesName}（查看全套收录表）`
                          : `${vinyl.artist}（通过封面生成全系列收集表）`}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenArtistProfile(vinyl.artist);
                      }}
                      className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-medium text-[#2557D6] hover:underline cursor-pointer text-left"
                    >
                      <User className="w-4 h-4 shrink-0" />
                      <span>{vinyl.artist}（查看生平与全碟 Checklist）</span>
                    </button>
                  )}

                  <p className="mt-2 text-xs text-[#5B6270] leading-relaxed tabular-nums">
                    {[
                      vinyl.genre,
                      vinyl.year,
                      vinyl.label,
                      vinyl.format,
                      `盘色：${getDiscColorPreset(vinyl.discColor).shortLabel}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>

                  {vinyl.moodTags && vinyl.moodTags.length > 0 && (
                    <p className="mt-2 text-xs text-[#5B6270]">
                      风格关键词：{vinyl.moodTags.join(" / ")}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <input
                      ref={coverUploadRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleUploadCustomWebpCover(e, false)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => void handleReplaceWithOfficialCover(false, "top1")}
                      disabled={isRefreshingCover}
                      className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] disabled:opacity-50 text-xs font-medium text-[#111318] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {isRefreshingCover ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2557D6]" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-[#2557D6]" />
                      )}
                      <span>{vinyl.coverImage ? "匹配官方封面" : "获取官方封面"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => coverUploadRef.current?.click()}
                      disabled={isRefreshingCover}
                      className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#F6F7F8] disabled:opacity-50 text-xs font-medium text-[#5B6270] hover:text-[#111318] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>替换主图</span>
                    </button>
                  </div>
                  {coverFeedback && (
                    <div className="mt-2 space-y-1.5">
                      <p className="text-xs text-[#2557D6]">{coverFeedback}</p>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={isRefreshingCover}
                          onClick={() => void handleReplaceWithOfficialCover(false, "top2")}
                          className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer ${
                            coverTriedTier === "top2"
                              ? "border-[#2557D6] bg-[#EEF4FF] text-[#1D46B3]"
                              : "border-[#E2E5EA] bg-white hover:bg-[#F6F7F8] text-[#111318]"
                          }`}
                        >
                          用 Top 2（Deezer）重匹配
                        </button>
                        <button
                          type="button"
                          disabled={isRefreshingCover}
                          onClick={() => void handleReplaceWithOfficialCover(false, "top3")}
                          className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer ${
                            coverTriedTier === "top3"
                              ? "border-[#2557D6] bg-[#EEF4FF] text-[#1D46B3]"
                              : "border-[#E2E5EA] bg-white hover:bg-[#F6F7F8] text-[#111318]"
                          }`}
                        >
                          用 Top 3（MusicBrainz 实体库）重匹配
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Quick Spin Action */}
              <div className="p-4 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-xs text-[#5B6270] block">累计放碟聆听</span>
                    <span className="font-mono text-2xl font-bold tabular-nums text-[#111318]">
                      {vinyl.playCount} 次
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleLogSpin}
                    className={`relative z-20 min-h-[44px] px-4 py-2 rounded-lg text-white text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer active:scale-[0.98] ${
                      isSpinning
                        ? "bg-[#1D46B3]"
                        : "bg-[#2557D6] hover:bg-[#1D46B3]"
                    }`}
                  >
                    {isSpinning && <SpinBurst burstKey={spinAnimKey} />}
                    {isSpinning ? (
                      <Disc3 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Play className="w-4 h-4 fill-current" />
                    )}
                    <span>{isSpinning ? "放碟旋转中..." : "记录本次聆听"}</span>
                  </button>
                </div>

                <input
                  type="text"
                  value={spinNote}
                  onChange={(e) => setSpinNote(e.target.value)}
                  placeholder="可选：记一句本次听感（如：周六雨夜单品手冲咖啡）"
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white text-xs text-[#111318] focus:outline-none focus:border-[#2557D6]"
                />

                <div className="pt-2.5 border-t border-[#E2E5EA] flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-medium text-[#5B6270]">唱片评分</span>
                  <StarRating
                    value={vinyl.rating}
                    onChange={(next) => void handleRatingChange(next)}
                    size="sm"
                    showText
                  />
                </div>
              </div>

              {/* Search Results (Apple Music, Doubao App, Google) + In-app AI Search Summary */}
              <div className="border-t border-[#E2E5EA] pt-4 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="text-sm font-semibold text-[#111318] flex items-center gap-1.5">
                    <Search className="w-4 h-4 text-[#2557D6]" />
                    <span>专辑全网检索结果</span>
                  </h3>
                  <button
                    type="button"
                    disabled={isLoadingSummary}
                    onClick={() => void handleGenerateSearchSummary(vinyl)}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] disabled:opacity-50 text-xs font-medium text-[#111318] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {isLoadingSummary ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2557D6]" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-[#2557D6]" />
                    )}
                    <span>
                      {isLoadingSummary
                        ? "检索摘要生成中..."
                        : vinyl.searchSummary
                          ? "刷新站内摘要"
                          : "生成站内摘要"}
                    </span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <a
                    href={appleMusicSearchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-3 py-2 rounded-xl border border-[#E2E5EA] bg-white hover:bg-[#EEF4FF] hover:border-[#C7D7FE] text-left flex items-center justify-between gap-2 transition-colors"
                  >
                    <div className="min-w-0">
                      <span className="block text-xs font-semibold text-[#111318] truncate">
                        Apple Music 搜索结果
                      </span>
                      <span className="block text-[10px] text-[#5B6270] truncate">
                        专辑页 / 曲目与发行信息
                      </span>
                    </div>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0 text-[#2557D6]" />
                  </a>

                  <a
                    href={doubaoHomeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => handleCopyDoubaoQuery(vinyl)}
                    className="min-h-[44px] px-3 py-2 rounded-xl border border-[#E2E5EA] bg-white hover:bg-[#F5F3FF] hover:border-[#DDD6FE] text-left flex items-center justify-between gap-2 transition-colors"
                  >
                    <div className="min-w-0">
                      <span className="block text-xs font-semibold text-[#111318] truncate">
                        在豆包 App 搜索
                      </span>
                      <span className="block text-[10px] text-[#5B6270] truncate">
                        点击复制专辑检索词直达
                      </span>
                    </div>
                    <Copy className="w-3.5 h-3.5 shrink-0 text-[#6D28D9]" />
                  </a>

                  <a
                    href={googleSearchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-3 py-2 rounded-xl border border-[#E2E5EA] bg-white hover:bg-[#F0FDF4] hover:border-[#BBF7D0] text-left flex items-center justify-between gap-2 transition-colors"
                  >
                    <div className="min-w-0">
                      <span className="block text-xs font-semibold text-[#111318] truncate">
                        Google 搜索结果
                      </span>
                      <span className="block text-[10px] text-[#5B6270] truncate">
                        版本考证 / 乐评与压片史
                      </span>
                    </div>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0 text-[#15803D]" />
                  </a>
                </div>

                {doubaoCopiedMsg && (
                  <p className="text-xs text-[#6D28D9] bg-[#F5F3FF] border border-[#DDD6FE] rounded-lg px-3 py-2">
                    {doubaoCopiedMsg}
                  </p>
                )}

                {summaryError && (
                  <p className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
                    {summaryError}
                  </p>
                )}

                {vinyl.searchSummary ? (
                  <div className="p-3.5 rounded-xl bg-[#F8FAFF] border border-[#D4E2FC] space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-[#111318] leading-snug">
                        {vinyl.searchSummary.headline}
                      </p>
                      <span className="text-[10px] text-[#2557D6] font-mono shrink-0">
                        站内检索摘要
                      </span>
                    </div>
                    {vinyl.searchSummary.overview && (
                      <p className="text-xs text-[#374151] leading-relaxed">
                        {vinyl.searchSummary.overview}
                      </p>
                    )}
                    {vinyl.searchSummary.pressingNotes && (
                      <p className="text-xs text-[#5B6270] leading-relaxed">
                        <span className="font-semibold text-[#111318]">版别与音质：</span>
                        {vinyl.searchSummary.pressingNotes}
                      </p>
                    )}
                    {vinyl.searchSummary.listeningGuide && (
                      <p className="text-xs text-[#5B6270] leading-relaxed">
                        <span className="font-semibold text-[#111318]">聆听切入：</span>
                        {vinyl.searchSummary.listeningGuide}
                      </p>
                    )}
                    {Array.isArray(vinyl.searchSummary.sources) &&
                      vinyl.searchSummary.sources.length > 0 && (
                        <div className="pt-2 border-t border-[#E2E5EA] flex flex-wrap items-center gap-3">
                          <span className="text-[11px] text-[#8D95A5]">参考入口：</span>
                          {vinyl.searchSummary.sources.map((src) => (
                            <a
                              key={src.name}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] font-medium text-[#2557D6] hover:underline inline-flex items-center gap-1"
                            >
                              <span>{src.name}</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          ))}
                        </div>
                      )}
                  </div>
                ) : (
                  <p className="text-xs text-[#5B6270]">
                    点击上方「生成站内摘要」可快速汇总该黑胶的发行背景、压片版本看点与聆听指南并缓存在本地。
                  </p>
                )}
              </div>

              {/* Cached Full Tracklist */}
              <div className="border-t border-[#E2E5EA] pt-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="text-sm font-semibold text-[#111318] flex items-center gap-1.5">
                    <Disc3 className="w-4 h-4 text-[#5B6270]" />
                    <span>
                      专辑完整歌单
                      {vinyl.tracklist && vinyl.tracklist.length > 0
                        ? `（已本地缓存 ${vinyl.tracklist.length} 首）`
                        : ""}
                    </span>
                  </h3>
                  <button
                    type="button"
                    disabled={isEnriching}
                    onClick={() => void enrichMetadataForVinyl(vinyl, false, "top1")}
                    className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] disabled:opacity-50 text-xs font-medium text-[#111318] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isEnriching ? "animate-spin text-[#2557D6]" : ""}`}
                    />
                    <span>{isEnriching ? "匹配中..." : "匹配完整歌单"}</span>
                  </button>
                </div>

                {enrichFeedback && (
                  <div className="space-y-1.5">
                    <p className="text-xs text-[#2557D6]">{enrichFeedback}</p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={isEnriching}
                        onClick={() => void enrichMetadataForVinyl(vinyl, false, "top2")}
                        className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer ${
                          enrichTriedTier === "top2"
                            ? "border-[#2557D6] bg-[#EEF4FF] text-[#1D46B3]"
                            : "border-[#E2E5EA] bg-white hover:bg-[#F6F7F8] text-[#111318]"
                        }`}
                      >
                        改用 Top 2（Deezer）查歌单
                      </button>
                      <button
                        type="button"
                        disabled={isEnriching}
                        onClick={() => void enrichMetadataForVinyl(vinyl, false, "top3")}
                        className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer ${
                          enrichTriedTier === "top3"
                            ? "border-[#2557D6] bg-[#EEF4FF] text-[#1D46B3]"
                            : "border-[#E2E5EA] bg-white hover:bg-[#F6F7F8] text-[#111318]"
                        }`}
                      >
                        改用 Top 3（MusicBrainz）查歌单
                      </button>
                    </div>
                  </div>
                )}

                {vinyl.tracklist && vinyl.tracklist.length > 0 ? (
                  <ol className="rounded-xl border border-[#E2E5EA] bg-[#F9FAFB] divide-y divide-[#E2E5EA] max-h-72 overflow-y-auto overscroll-contain">
                    {vinyl.tracklist.map((track, idx) => (
                      <li
                        key={`${idx}-${track.title}`}
                        className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex items-baseline gap-2.5 min-w-0">
                          <span className="font-mono tabular-nums text-[#8D95A5] w-6 shrink-0">
                            {track.disc && track.disc > 1
                              ? `${track.disc}-${track.number || idx + 1}`
                              : String(track.number || idx + 1).padStart(2, "0")}
                          </span>
                          <span className="text-[#111318] font-medium truncate">
                            {track.title}
                          </span>
                        </div>
                        {track.duration && (
                          <span className="font-mono tabular-nums text-[#5B6270] shrink-0">
                            {track.duration}
                          </span>
                        )}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-xs text-[#5B6270]">
                    {isEnriching
                      ? "正在自动检索并本地缓存曲目单..."
                      : "暂未缓存完整歌单，可点击上方「匹配完整歌单」或在编辑中手动补充。"}
                  </p>
                )}
              </div>

              {/* Key Tracks & Notes */}
              {(vinyl.keyTracks?.length > 0 || vinyl.notes) && (
                <div className="space-y-3 border-t border-[#E2E5EA] pt-4">
                  {vinyl.keyTracks?.length > 0 && (
                    <div>
                      <h3 className="text-xs font-semibold text-[#5B6270] mb-1.5">代表曲目</h3>
                      <p className="text-sm text-[#111318]">
                        {vinyl.keyTracks.join(" · ")}
                      </p>
                    </div>
                  )}
                  {vinyl.notes && (
                    <div>
                      <h3 className="text-xs font-semibold text-[#5B6270] mb-1.5">收藏备注</h3>
                      <p className="text-sm text-[#111318] leading-relaxed">{vinyl.notes}</p>
                    </div>
                  )}
                </div>
              )}

              {/* Vinyl Care & Sleeve Ledger */}
              <div className="border-t border-[#E2E5EA] pt-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#111318] flex items-center gap-1.5">
                    <Droplets className="w-4 h-4 text-[#2557D6]" />
                    <span>黑胶养护记录</span>
                  </h3>
                  {careFeedback && (
                    <span className="text-xs font-medium text-[#15803D]">{careFeedback}</span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[11px] text-[#5B6270] block">上次洗碟</span>
                      <span className="text-xs font-medium text-[#111318] tabular-nums truncate block mt-0.5">
                        {formatCareDateLabel(vinyl.lastCleanedAt)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void onPatchVinyl(vinyl.id, { lastCleanedAt: Date.now() }, true);
                        setCareFeedback("已记录本次洗碟");
                        setTimeout(() => setCareFeedback(null), 2200);
                      }}
                      className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#EEF4FF] border border-[#E2E5EA] hover:border-[#2557D6] text-xs font-medium text-[#111318] shrink-0 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Droplets className="w-3.5 h-3.5 text-[#2557D6]" />
                      <span>洗碟打卡</span>
                    </button>
                  </div>

                  <div className="p-3 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[11px] text-[#5B6270] block">更换内袋</span>
                      <span className="text-xs font-medium text-[#111318] tabular-nums truncate block mt-0.5">
                        {formatCareDateLabel(vinyl.innerSleeveChangedAt)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void onPatchVinyl(vinyl.id, { innerSleeveChangedAt: Date.now() }, true);
                        setCareFeedback("已记录更换防静电内袋");
                        setTimeout(() => setCareFeedback(null), 2200);
                      }}
                      className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#EEF4FF] border border-[#E2E5EA] hover:border-[#2557D6] text-xs font-medium text-[#111318] shrink-0 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-[#2557D6]" />
                      <span>换内袋</span>
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={careNoteInput}
                    onChange={(e) => setCareNoteInput(e.target.value)}
                    placeholder="养护备注（如：超声波洗碟 / 换日本抗静电内袋）"
                    className="flex-1 min-w-0 min-h-[38px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white text-xs text-[#111318] focus:outline-none focus:border-[#2557D6]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void onPatchVinyl(
                        vinyl.id,
                        { careNote: careNoteInput.trim() || undefined },
                        true
                      );
                      setCareFeedback("养护备注已保存");
                      setTimeout(() => setCareFeedback(null), 2200);
                    }}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] text-xs font-medium text-[#111318] shrink-0 cursor-pointer"
                  >
                    保存
                  </button>
                </div>
              </div>

              {/* Listening History Timeline */}
              <div className="border-t border-[#E2E5EA] pt-5">
                <h3 className="text-sm font-semibold text-[#111318] mb-3 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-[#5B6270]" />
                  <span>聆听时间线（{albumLogs.length} 条记录）</span>
                </h3>
                {albumLogs.length === 0 ? (
                  <p className="text-xs text-[#5B6270]">
                    还没有单独的时间线记录，点击上方「记录本次聆听」开始打卡吧。
                  </p>
                ) : (
                  <ul className="divide-y divide-[#E2E5EA]">
                    {albumLogs.map((log) => (
                      <li key={log.id} className="py-2.5 flex items-start justify-between gap-3">
                        <div>
                          <span className="text-xs font-mono tabular-nums text-[#5B6270]">
                            {new Date(log.playedAt).toLocaleString("zh-CN", {
                              year: "numeric",
                              month: "2-digit",
                              day: "2-digit",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                          {log.note && (
                            <p className="text-sm text-[#111318] mt-0.5">{log.note}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteLog(log.id, vinyl.id)}
                          aria-label="删除此条聆听记录"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-md text-[#8D95A5] hover:text-[#DC2626] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Danger Zone */}
              <div className="border-t border-[#E2E5EA] pt-4 flex items-center justify-between">
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="min-h-[44px] px-3 py-2 text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>从唱片架移除</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2 w-full justify-between bg-[#FEF2F2] p-3 rounded-xl border border-[#FECACA]">
                    <span className="text-xs text-[#991B1B] font-medium">
                      确认移除这张黑胶及聆听记录？
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="min-h-[36px] px-3 py-1 rounded-md bg-white border border-[#E2E5EA] text-xs font-medium text-[#111318] cursor-pointer"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteVinyl(vinyl.id)}
                        className="min-h-[36px] px-3 py-1 rounded-md bg-[#DC2626] text-white text-xs font-medium cursor-pointer"
                      >
                        确认删除
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <form onSubmit={handleSaveEdit} className="space-y-4">
              {/* Editable Main Cover Image */}
              <div className="p-3.5 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] flex items-start gap-3.5">
                <div className="w-24 h-24 shrink-0 rounded-xl overflow-hidden border border-[#E2E5EA] bg-[#EBEDF0]">
                  <CoverImage
                    src={editCoverImage}
                    alt={`${editTitle || vinyl.title} 主图预览`}
                    title={editTitle || vinyl.title}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0 space-y-2">
                  <p className="text-xs font-semibold text-[#111318]">主图封面</p>
                  <input
                    ref={editCoverUploadRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleUploadCustomWebpCover(e, true)}
                    className="hidden"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={isRefreshingCover}
                      onClick={() => void handleReplaceWithOfficialCover(true)}
                      className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] disabled:opacity-50 text-xs font-medium text-[#111318] inline-flex items-center gap-1 cursor-pointer"
                    >
                      {isRefreshingCover ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2557D6]" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-[#2557D6]" />
                      )}
                      <span>匹配官方封面</span>
                    </button>
                    <button
                      type="button"
                      disabled={isRefreshingCover}
                      onClick={() => editCoverUploadRef.current?.click()}
                      className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] disabled:opacity-50 text-xs font-medium text-[#111318] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>上传替换主图</span>
                    </button>
                    {editCoverImage && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditCoverImage("");
                          setCoverFeedback("已清空主图预览，保存后生效");
                        }}
                        className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-xs font-medium text-[#DC2626] cursor-pointer"
                      >
                        移除主图
                      </button>
                    )}
                  </div>
                  {coverFeedback && (
                    <p className="text-[11px] text-[#2557D6] leading-relaxed">{coverFeedback}</p>
                  )}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] flex items-center justify-between gap-3 flex-wrap">
                <span className="text-xs font-medium text-[#111318]">我的评分</span>
                <StarRating value={editRating} onChange={setEditRating} size="sm" showText />
              </div>

              <DiscColorSelectorGrid
                value={editDiscColor}
                onChange={setEditDiscColor}
              />

              <div>
                <label className="block text-xs font-medium text-[#5B6270] mb-1">专辑名称 *</label>
                <input
                  required
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#E2E5EA] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5B6270] mb-1">艺术家 *</label>
                <input
                  required
                  type="text"
                  value={editArtist}
                  onChange={(e) => setEditArtist(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#E2E5EA] text-sm"
                />
              </div>
              <div className="p-3 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] space-y-2.5">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={editIsCompilation}
                    onChange={(e) => setEditIsCompilation(e.target.checked)}
                    className="w-4 h-4 rounded border-[#CBD5E1] text-[#2557D6]"
                  />
                  <span className="text-xs font-medium text-[#111318]">
                    合辑 / 系列唱片（Various Artists）
                  </span>
                </label>
                {(editIsCompilation || editSeriesName.trim().length > 0 || isVariousArtists(editArtist)) && (
                  <div>
                    <label className="block text-xs font-medium text-[#5B6270] mb-1">
                      所属系列总名称
                    </label>
                    <input
                      type="text"
                      value={editSeriesName}
                      onChange={(e) => setEditSeriesName(e.target.value)}
                      placeholder="例如：Pacific Breeze / Late Night Tales"
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white text-sm"
                    />
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#5B6270] mb-1">发行年份</label>
                  <input
                    type="text"
                    value={editYear}
                    onChange={(e) => setEditYear(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#E2E5EA] text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5B6270] mb-1">流派</label>
                  <input
                    type="text"
                    value={editGenre}
                    onChange={(e) => setEditGenre(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#E2E5EA] text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#5B6270] mb-1">厂牌</label>
                  <input
                    type="text"
                    value={editLabel}
                    onChange={(e) => setEditLabel(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#E2E5EA] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5B6270] mb-1">规格与转速</label>
                  <input
                    type="text"
                    value={editFormat}
                    onChange={(e) => setEditFormat(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#E2E5EA] text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5B6270] mb-1">
                  本地缓存歌单（每行一首，可选用「| 时长」分隔）
                </label>
                <textarea
                  rows={4}
                  value={editTracklistText}
                  onChange={(e) => setEditTracklistText(e.target.value)}
                  placeholder={"So What | 9:22\nFreddie Freeloader | 9:46"}
                  className="w-full px-3 py-2 rounded-lg border border-[#E2E5EA] text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5B6270] mb-1">个人备注</label>
                <textarea
                  rows={3}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E2E5EA] text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="min-h-[44px] px-4 py-2 rounded-lg border border-[#E2E5EA] text-sm font-medium cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-lg bg-[#2557D6] text-white text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>保存修改</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      <PosterExportModal
        isOpen={isPosterOpen}
        onClose={() => setIsPosterOpen(false)}
        mode="single"
        vinyls={singleVinylList}
        singleVinyl={vinyl}
      />
    </div>
  );
}
