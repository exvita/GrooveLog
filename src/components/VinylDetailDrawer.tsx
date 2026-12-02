import {
  Check,
  Clock,
  Disc3,
  Edit3,
  ExternalLink,
  ImagePlus,
  Layers,
  Loader2,
  Music,
  Play,
  RefreshCw,
  Sparkles,
  Trash2,
  User,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { apiFetch } from "../lib/apiClient";
import { isVariousArtists } from "../lib/db";
import { compressImageFile, convertDataUrlToSquareWebp } from "../lib/imageUtils";
import type {
  ListeningLog,
  MusicPlatformLinks,
  TrackItem,
  VinylRecord,
} from "../types/vinyl";
import { CoverImage } from "./CoverImage";
import { isCompilationVinyl } from "./SeriesCatalogView";
import type { SeriesTarget } from "./SeriesCatalogView";
import { StarRating } from "./StarRating";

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
  const [editIsCompilation, setEditIsCompilation] = useState(false);
  const [editSeriesName, setEditSeriesName] = useState("");
  const [editCoverImage, setEditCoverImage] = useState("");
  const [editNeteaseUrl, setEditNeteaseUrl] = useState("");
  const [editQqUrl, setEditQqUrl] = useState("");
  const [editAppleUrl, setEditAppleUrl] = useState("");
  const [editTracklistText, setEditTracklistText] = useState("");

  useEffect(() => {
    if (!vinyl) return;
    setIsEditing(false);
    setConfirmDelete(false);
    setIsRefreshingCover(false);
    setCoverFeedback(null);
    setEnrichFeedback(null);
    setSpinNote("");
    setEditTitle(vinyl.title);
    setEditArtist(vinyl.artist);
    setEditYear(vinyl.year);
    setEditGenre(vinyl.genre);
    setEditLabel(vinyl.label);
    setEditFormat(vinyl.format);
    setEditNotes(vinyl.notes || "");
    setEditRating(vinyl.rating);
    setEditIsCompilation(isCompilationVinyl(vinyl));
    setEditSeriesName(vinyl.seriesName || "");
    setEditCoverImage(vinyl.coverImage || "");
    setEditNeteaseUrl(vinyl.musicLinks?.netease || "");
    setEditQqUrl(vinyl.musicLinks?.qqMusic || "");
    setEditAppleUrl(vinyl.musicLinks?.appleMusic || "");
    setEditTracklistText(formatTracklistText(vinyl.tracklist));
  }, [vinyl?.id]);

  // Automatically fetch & locally cache streaming links + tracklist if missing for this disc
  useEffect(() => {
    if (!vinyl || !vinyl.title.trim()) return;
    const hasLinks = Boolean(
      vinyl.musicLinks?.netease || vinyl.musicLinks?.qqMusic || vinyl.musicLinks?.appleMusic
    );
    const hasTracks = Boolean(vinyl.tracklist && vinyl.tracklist.length > 0);
    if ((hasLinks && hasTracks) || autoEnrichedIdsRef.current.has(vinyl.id)) {
      return;
    }
    autoEnrichedIdsRef.current.add(vinyl.id);
    void enrichMetadataForVinyl(vinyl, true);
  }, [vinyl?.id]);

  if (!vinyl) return null;

  const albumLogs = logs.filter((l) => l.vinylId === vinyl.id);

  async function enrichMetadataForVinyl(target: VinylRecord, silent = false) {
    setIsEnriching(true);
    if (!silent) setEnrichFeedback(null);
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
        }),
      });
      const payload = (await res.json()) as {
        musicLinks?: MusicPlatformLinks;
        tracklist?: TrackItem[];
        error?: string;
      };
      if (!res.ok) {
        if (!silent) throw new Error(payload.error || "匹配平台链接与歌单失败。");
        return;
      }

      const nextLinks: MusicPlatformLinks = {
        netease: payload.musicLinks?.netease || target.musicLinks?.netease,
        qqMusic: payload.musicLinks?.qqMusic || target.musicLinks?.qqMusic,
        appleMusic: payload.musicLinks?.appleMusic || target.musicLinks?.appleMusic,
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
        setEnrichFeedback(
          nextTracklist.length > 0
            ? `已匹配 3 大平台链接，并本地缓存 ${nextTracklist.length} 首完整曲目单`
            : "已更新平台直达链接（暂未检索到完整曲目表，可在编辑中手动补充）"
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
    await onSpinVinyl(vinyl, spinNote.trim() || undefined);
    setSpinNote("");
  }

  async function handleRatingChange(nextRating: number | undefined) {
    if (!vinyl) return;
    setEditRating(nextRating);
    await onPatchVinyl(vinyl.id, { rating: nextRating }, true);
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!vinyl || !editTitle.trim() || !editArtist.trim()) return;
    const nextIsComp =
      editIsCompilation || Boolean(editSeriesName.trim()) || isVariousArtists(editArtist);

    const parsedTracklist = parseTracklistText(editTracklistText);
    const nextMusicLinks: MusicPlatformLinks = {
      netease: editNeteaseUrl.trim() || undefined,
      qqMusic: editQqUrl.trim() || undefined,
      appleMusic: editAppleUrl.trim() || undefined,
    };
    const hasAnyLink = Boolean(
      nextMusicLinks.netease || nextMusicLinks.qqMusic || nextMusicLinks.appleMusic
    );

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
      coverImage: editCoverImage,
      musicLinks: hasAnyLink ? nextMusicLinks : undefined,
      tracklist: parsedTracklist.length > 0 ? parsedTracklist : undefined,
      isCompilation: nextIsComp,
      seriesName: editSeriesName.trim() || undefined,
    });
    setIsEditing(false);
  }

  async function handleReplaceWithOfficialCover(inEditForm = false) {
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
          referenceImageBase64: refDataUrl,
        }),
      });
      const payload = (await res.json()) as {
        coverImage?: string;
        source?: string;
        rejectedReason?: string;
        error?: string;
      };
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
      if (inEditForm) {
        setEditCoverImage(payload.coverImage);
        setCoverFeedback(
          `已匹配高清官方封面${payload.source ? `（${payload.source}）` : ""}，点击底部「保存修改」生效`
        );
      } else {
        await onPatchVinyl(
          vinyl.id,
          { coverImage: payload.coverImage },
          true
        );
        setCoverFeedback(
          `已替换为同版高清官方封面${payload.source ? `（${payload.source}）` : ""}`
        );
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

  const cleanSearchFallback = encodeURIComponent(
    `${vinyl.title} ${isVariousArtists(vinyl.artist) ? "" : vinyl.artist}`.trim()
  );
  const neteaseLink =
    vinyl.musicLinks?.netease ||
    `https://music.163.com/#/search/m/?s=${cleanSearchFallback}&type=10`;
  const qqMusicLink =
    vinyl.musicLinks?.qqMusic ||
    `https://y.qq.com/n/ryqq/search?w=${cleanSearchFallback}&t=album`;
  const appleMusicLink =
    vinyl.musicLinks?.appleMusic ||
    `https://music.apple.com/search?term=${cleanSearchFallback}`;

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end bg-black/50 backdrop-blur-xs">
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
        <div className="p-5 overflow-y-auto flex-1 space-y-6 pb-safe">
          {!isEditing ? (
            <>
              {/* Album Cover & Core Metadata */}
              <div className="flex flex-col sm:flex-row gap-4 items-start">
                <div className="w-36 h-36 shrink-0 rounded-xl overflow-hidden border border-[#E2E5EA] bg-[#EBEDF0]">
                  <CoverImage
                    src={vinyl.coverImage}
                    alt={`${vinyl.title} 封面`}
                    title={vinyl.title}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0">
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
                    {[vinyl.genre, vinyl.year, vinyl.label, vinyl.format]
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
                      onClick={() => void handleReplaceWithOfficialCover(false)}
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
                    <p className="mt-1.5 text-xs text-[#2557D6]">{coverFeedback}</p>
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
                    className="min-h-[44px] px-4 py-2 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] text-white text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer active:scale-[0.98]"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>记录本次聆听</span>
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

              {/* Streaming Platform Links (NetEase, QQ Music, Apple Music) */}
              <div className="border-t border-[#E2E5EA] pt-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#111318] flex items-center gap-1.5">
                    <Music className="w-4 h-4 text-[#2557D6]" />
                    <span>音乐平台直达</span>
                  </h3>
                  <button
                    type="button"
                    disabled={isEnriching}
                    onClick={() => void enrichMetadataForVinyl(vinyl, false)}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] disabled:opacity-50 text-xs font-medium text-[#111318] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isEnriching ? "animate-spin text-[#2557D6]" : ""}`} />
                    <span>{isEnriching ? "匹配中..." : "匹配链接与歌单"}</span>
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <a
                    href={neteaseLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-2.5 py-2 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#FEF2F2] hover:border-[#FECACA] text-xs font-medium text-[#111318] flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span className="truncate">网易云音乐</span>
                    <ExternalLink className="w-3 h-3 shrink-0 text-[#DC2626]" />
                  </a>
                  <a
                    href={qqMusicLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-2.5 py-2 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#ECFDF5] hover:border-[#A7F3D0] text-xs font-medium text-[#111318] flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span className="truncate">QQ 音乐</span>
                    <ExternalLink className="w-3 h-3 shrink-0 text-[#15803D]" />
                  </a>
                  <a
                    href={appleMusicLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-2.5 py-2 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EEF4FF] hover:border-[#D4E2FC] text-xs font-medium text-[#111318] flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span className="truncate">Apple Music</span>
                    <ExternalLink className="w-3 h-3 shrink-0 text-[#2557D6]" />
                  </a>
                </div>
                {enrichFeedback && (
                  <p className="text-xs text-[#2557D6]">{enrichFeedback}</p>
                )}
              </div>

              {/* Cached Full Tracklist */}
              <div className="border-t border-[#E2E5EA] pt-4">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <h3 className="text-sm font-semibold text-[#111318] flex items-center gap-1.5">
                    <Disc3 className="w-4 h-4 text-[#5B6270]" />
                    <span>
                      专辑完整歌单
                      {vinyl.tracklist && vinyl.tracklist.length > 0
                        ? `（已本地缓存 ${vinyl.tracklist.length} 首）`
                        : ""}
                    </span>
                  </h3>
                </div>

                {vinyl.tracklist && vinyl.tracklist.length > 0 ? (
                  <ol className="rounded-xl border border-[#E2E5EA] bg-[#F9FAFB] divide-y divide-[#E2E5EA] max-h-72 overflow-y-auto">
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
                      : "暂未缓存完整歌单，可点击上方「匹配链接与歌单」或在编辑中手动补充。"}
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

              {/* Listening History Timeline */}
              <div className="border-t border-[#E2E5EA] pt-4">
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

              {/* Editable Streaming Links */}
              <div className="space-y-2.5 pt-1">
                <p className="text-xs font-semibold text-[#111318]">流媒体平台链接</p>
                <div>
                  <label className="block text-[11px] font-medium text-[#5B6270] mb-1">
                    网易云音乐链接
                  </label>
                  <input
                    type="url"
                    value={editNeteaseUrl}
                    onChange={(e) => setEditNeteaseUrl(e.target.value)}
                    placeholder="https://music.163.com/album?id=..."
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#5B6270] mb-1">
                    QQ 音乐链接
                  </label>
                  <input
                    type="url"
                    value={editQqUrl}
                    onChange={(e) => setEditQqUrl(e.target.value)}
                    placeholder="https://y.qq.com/n/ryqq/albumDetail/..."
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#5B6270] mb-1">
                    Apple Music 链接
                  </label>
                  <input
                    type="url"
                    value={editAppleUrl}
                    onChange={(e) => setEditAppleUrl(e.target.value)}
                    placeholder="https://music.apple.com/..."
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] text-xs"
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
    </div>
  );
}
