import {
  AlertCircle,
  Check,
  Edit3,
  ImagePlus,
  Loader2,
  RotateCcw,
  RotateCw,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { apiFetch } from "../lib/apiClient";
import { isVariousArtists } from "../lib/db";
import {
  compressImageFile,
  convertDataUrlToSquareWebp,
  rotateImageDataUrl,
} from "../lib/imageUtils";
import type {
  IdentifiedAlbum,
  MusicPlatformLinks,
  TrackItem,
  VinylRecord,
} from "../types/vinyl";
import { CoverImage } from "./CoverImage";
import { StarRating } from "./StarRating";

interface CaptureDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveVinyl: (record: Omit<VinylRecord, "id" | "createdAt">) => Promise<void>;
  initialFile?: File | null;
  onConsumeInitialFile?: () => void;
  prefillAlbum?: {
    title?: string;
    artist?: string;
    year?: string;
    genre?: string;
    isCompilation?: boolean;
    seriesName?: string;
  } | null;
}

type CaptureStep = "choose" | "rotate" | "identifying" | "review";

interface ImageCandidate {
  dataUrl: string;
  base64: string;
  mimeType: string;
}

const COMMON_GENRES = [
  "Jazz",
  "City Pop",
  "Rock",
  "Soul / R&B",
  "Electronic",
  "Classical",
  "Folk",
  "Hip-Hop",
  "Soundtrack",
];

const COMMON_FORMATS = [
  '12" LP · 33⅓ RPM',
  '2×12" LP · 33⅓ RPM',
  '12" Single · 45 RPM',
  '7" Single · 45 RPM',
  '10" LP · 33⅓ RPM',
];

export function CaptureDrawer({
  isOpen,
  onClose,
  onSaveVinyl,
  initialFile,
  onConsumeInitialFile,
  prefillAlbum,
}: CaptureDrawerProps) {
  const [step, setStep] = useState<CaptureStep>("choose");
  const [rotateCandidate, setRotateCandidate] = useState<ImageCandidate | null>(null);
  const [isRotating, setIsRotating] = useState(false);

  // Ephemeral preview only while AI is scanning; discarded when official cover matches
  const [identifyingPreviewUrl, setIdentifyingPreviewUrl] = useState("");
  const [officialCoverImage, setOfficialCoverImage] = useState("");
  const [officialCoverSource, setOfficialCoverSource] = useState("");
  const [userWebpCover, setUserWebpCover] = useState("");
  const [isMatchingCover, setIsMatchingCover] = useState(false);
  const [coverMatchNotice, setCoverMatchNotice] = useState<string | null>(null);
  const [identifyError, setIdentifyError] = useState<string | null>(null);
  const [aiSummary, setAiSummary] = useState("");
  const [confidence, setConfidence] = useState<string>("");
  const [isSaving, setIsSaving] = useState(false);

  // Editable archive form state
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [year, setYear] = useState("");
  const [genre, setGenre] = useState("Jazz");
  const [label, setLabel] = useState("");
  const [format, setFormat] = useState(COMMON_FORMATS[0]);
  const [rating, setRating] = useState<number | undefined>(undefined);
  const [moodTagsText, setMoodTagsText] = useState("");
  const [keyTracksText, setKeyTracksText] = useState("");
  const [tracklist, setTracklist] = useState<TrackItem[]>([]);
  const [musicLinks, setMusicLinks] = useState<MusicPlatformLinks>({});
  const [notes, setNotes] = useState("");
  const [isCompilation, setIsCompilation] = useState(false);
  const [seriesName, setSeriesName] = useState("");

  const galleryInputRef = useRef<HTMLInputElement>(null);
  const pendingScanRef = useRef<ImageCandidate | null>(null);

  useEffect(() => {
    if (!isOpen) {
      pendingScanRef.current = null;
      setRotateCandidate(null);
      setIdentifyingPreviewUrl("");
      setUserWebpCover("");
      return;
    }

    pendingScanRef.current = null;
    setRotateCandidate(null);
    setIsRotating(false);
    setIdentifyingPreviewUrl("");
    setOfficialCoverImage("");
    setOfficialCoverSource("");
    setUserWebpCover("");
    setIsMatchingCover(false);
    setCoverMatchNotice(null);
    setIdentifyError(null);
    setAiSummary("");
    setConfidence("");
    setTitle(prefillAlbum?.title || "");
    setArtist(prefillAlbum?.artist || "");
    setYear(prefillAlbum?.year || "");
    setGenre(prefillAlbum?.genre || "Jazz");
    setLabel("");
    setFormat(COMMON_FORMATS[0]);
    setRating(undefined);
    setMoodTagsText("");
    setKeyTracksText("");
    setTracklist([]);
    setMusicLinks({});
    setNotes("");
    const prefillComp = Boolean(
      prefillAlbum?.isCompilation ||
        prefillAlbum?.seriesName ||
        (prefillAlbum?.artist && isVariousArtists(prefillAlbum.artist))
    );
    setIsCompilation(prefillComp);
    setSeriesName(prefillAlbum?.seriesName || "");

    if (initialFile) {
      const fileToProcess = initialFile;
      onConsumeInitialFile?.();
      void loadCandidateFile(fileToProcess);
    } else {
      setStep("choose");
    }
  }, [isOpen, prefillAlbum, initialFile]);

  useEffect(() => {
    return () => {
      pendingScanRef.current = null;
    };
  }, []);

  async function loadCandidateFile(file: File) {
    setIdentifyError(null);
    try {
      const compressed = await compressImageFile(file);
      const candidate: ImageCandidate = {
        dataUrl: compressed.dataUrl,
        base64: compressed.base64,
        mimeType: compressed.mimeType,
      };
      pendingScanRef.current = candidate;
      setRotateCandidate(candidate);
      setStep("rotate");
    } catch (err) {
      setIdentifyError(err instanceof Error ? err.message : "图片处理失败，请更换一张照片。");
      setStep("choose");
    }
  }

  async function handleFileSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await loadCandidateFile(file);
  }

  async function handleRotateCandidate(delta: 90 | -90) {
    if (!rotateCandidate || isRotating) return;
    setIsRotating(true);
    setIdentifyError(null);
    try {
      const rotated = await rotateImageDataUrl(rotateCandidate.dataUrl, delta);
      const next: ImageCandidate = {
        dataUrl: rotated.dataUrl,
        base64: rotated.base64,
        mimeType: rotated.mimeType,
      };
      pendingScanRef.current = next;
      setRotateCandidate(next);
    } catch (err) {
      setIdentifyError(err instanceof Error ? err.message : "图片旋转失败，请重试。");
    } finally {
      setIsRotating(false);
    }
  }

  async function runVisionIdentify(dataUrl: string, base64: string, mimeType: string) {
    pendingScanRef.current = { dataUrl, base64, mimeType };
    setIdentifyingPreviewUrl(dataUrl);
    setOfficialCoverImage("");
    setOfficialCoverSource("");
    setUserWebpCover("");
    setCoverMatchNotice(null);
    setStep("identifying");
    setIdentifyError(null);

    try {
      const hintParts: string[] = [];
      if (prefillAlbum?.seriesName) hintParts.push(`合辑系列参考: ${prefillAlbum.seriesName}`);
      if (prefillAlbum?.artist) hintParts.push(`艺人参考: ${prefillAlbum.artist}`);
      if (prefillAlbum?.title) hintParts.push(`专辑参考: ${prefillAlbum.title}`);

      const res = await apiFetch("/api/vinyl/identify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
          hint: hintParts.join("；") || undefined,
        }),
      });

      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload?.error || "封面识别失败，请手动补充信息。");
      }

      const result = payload as IdentifiedAlbum;
      const detectedArtist = result.artist || prefillAlbum?.artist || "";
      const detectedComp = Boolean(
        result.isCompilation ||
          result.seriesName ||
          prefillAlbum?.isCompilation ||
          isVariousArtists(detectedArtist)
      );
      setTitle(result.title || prefillAlbum?.title || "");
      setArtist(detectedArtist || (detectedComp ? "Various Artists" : ""));
      setYear(result.year || prefillAlbum?.year || "");
      setGenre(result.genre || prefillAlbum?.genre || "Jazz");
      setLabel(result.label || "");
      setFormat(result.format || COMMON_FORMATS[0]);
      setMoodTagsText((result.moodTags || []).join("，"));
      setKeyTracksText((result.keyTracks || []).join("\n"));
      setTracklist(Array.isArray(result.tracklist) ? result.tracklist : []);
      setMusicLinks(result.musicLinks || {});
      setAiSummary(result.summary || "");
      setConfidence(result.confidence || "");
      setIsCompilation(detectedComp);
      setSeriesName(result.seriesName || prefillAlbum?.seriesName || "");

      setIdentifyingPreviewUrl("");
      if (result.officialCoverImage) {
        setOfficialCoverImage(result.officialCoverImage);
        setOfficialCoverSource(result.officialCoverSource || "");
        setUserWebpCover("");
        setCoverMatchNotice(null);
      } else {
        setOfficialCoverImage("");
        setOfficialCoverSource("");
        const fallbackWebp = await convertDataUrlToSquareWebp(dataUrl, 800, 0.84);
        setUserWebpCover(fallbackWebp);
        setCoverMatchNotice(
          result.officialCoverRejectedReason
            ? `${result.officialCoverRejectedReason} 已将您的照片转为 800×800 WebP 封面保存。`
            : "未找到同版一致的官方原图，已将您的照片裁剪压缩为 800×800 WebP 作为封面保存。"
        );
      }
      setStep("review");
    } catch (err) {
      setIdentifyingPreviewUrl("");
      setOfficialCoverImage("");
      setOfficialCoverSource("");
      const fallbackWebp = await convertDataUrlToSquareWebp(dataUrl, 800, 0.84).catch(
        () => ""
      );
      setUserWebpCover(fallbackWebp);
      setIdentifyError(
        err instanceof Error
          ? `${err.message} 你仍可直接手动补全并保存这张唱片（封面已保留为 800×800 WebP）。`
          : "自动识别未成功，请手动填写专辑信息。"
      );
      setStep("review");
    }
  }

  async function handleMatchOfficialCover() {
    if (!title.trim()) {
      setCoverMatchNotice("请先填写专辑名称后再匹配官方封面。");
      return;
    }
    setIsMatchingCover(true);
    setCoverMatchNotice(null);
    try {
      const refScan = pendingScanRef.current;
      const bodyPayload = {
        title: title.trim(),
        artist: artist.trim(),
        year: year.trim(),
        isCompilation,
        seriesName: seriesName.trim(),
      };
      const [res, enrichRes] = await Promise.all([
        apiFetch("/api/vinyl/official-cover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...bodyPayload,
            referenceImageBase64: refScan?.base64,
            referenceMimeType: refScan?.mimeType,
          }),
        }),
        apiFetch("/api/vinyl/enrich", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(bodyPayload),
        }).catch(() => null),
      ]);

      if (enrichRes && enrichRes.ok) {
        const enrichPayload = (await enrichRes.json()) as {
          musicLinks?: MusicPlatformLinks;
          tracklist?: TrackItem[];
        };
        if (enrichPayload.musicLinks) {
          setMusicLinks(enrichPayload.musicLinks);
        }
        if (Array.isArray(enrichPayload.tracklist) && enrichPayload.tracklist.length > 0) {
          setTracklist(enrichPayload.tracklist);
        }
      }

      const payload = (await res.json()) as {
        coverImage?: string;
        source?: string;
        visualVerified?: boolean;
        rejectedReason?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error || "官方封面匹配失败，请稍后再试。");
      }
      if (payload.coverImage) {
        setOfficialCoverImage(payload.coverImage);
        setOfficialCoverSource(payload.source || "");
        setCoverMatchNotice(null);
      } else {
        setOfficialCoverImage("");
        setOfficialCoverSource("");
        if (!userWebpCover && refScan?.dataUrl) {
          const fallbackWebp = await convertDataUrlToSquareWebp(
            refScan.dataUrl,
            800,
            0.84
          ).catch(() => "");
          setUserWebpCover(fallbackWebp);
        }
        setCoverMatchNotice(
          payload.rejectedReason
            ? `${payload.rejectedReason}${userWebpCover || refScan ? " 当前将继续使用您的 800×800 WebP 封面。" : ""}`
            : userWebpCover || refScan
              ? "未找到同版一致的官方封面，将继续使用您的 800×800 WebP 封面。"
              : "暂未找到完全匹配的官方封面，可微调专辑名称或艺术家后重试。"
        );
      }
    } catch (err) {
      setCoverMatchNotice(
        err instanceof Error ? err.message : "官方封面检索失败，请稍后重试。"
      );
    } finally {
      setIsMatchingCover(false);
    }
  }

  function enterManualMode() {
    pendingScanRef.current = null;
    setRotateCandidate(null);
    setIdentifyingPreviewUrl("");
    setOfficialCoverImage("");
    setOfficialCoverSource("");
    setUserWebpCover("");
    setCoverMatchNotice(null);
    setIdentifyError(null);
    setStep("review");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const effectiveArtist = artist.trim() || (isCompilation ? "Various Artists" : "");
    if (!title.trim() || !effectiveArtist) return;

    setIsSaving(true);
    try {
      const moodTags = moodTagsText
        .split(/[,，、/]/)
        .map((t) => t.trim())
        .filter(Boolean);
      const keyTracks = keyTracksText
        .split(/\n|[,，]/)
        .map((t) => t.trim())
        .filter(Boolean);

      const finalIsCompilation =
        isCompilation || Boolean(seriesName.trim()) || isVariousArtists(effectiveArtist);

      await onSaveVinyl({
        title: title.trim(),
        artist: effectiveArtist,
        year: year.trim(),
        genre: genre.trim() || "Other",
        label: label.trim(),
        format: format.trim() || COMMON_FORMATS[0],
        moodTags,
        keyTracks,
        tracklist: tracklist.length > 0 ? tracklist : undefined,
        musicLinks:
          musicLinks.appleMusic || musicLinks.netease || musicLinks.qqMusic
            ? musicLinks
            : undefined,
        coverImage: officialCoverImage || userWebpCover,
        playCount: 0,
        lastPlayedAt: null,
        notes: notes.trim(),
        rating,
        isCompilation: finalIsCompilation,
        seriesName: seriesName.trim() || undefined,
      });
      pendingScanRef.current = null;
      setRotateCandidate(null);
      setUserWebpCover("");
      onClose();
    } finally {
      setIsSaving(false);
    }
  }

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/50 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="添加黑胶唱片"
        className="w-full md:max-w-2xl bg-white rounded-t-3xl md:rounded-2xl border border-[#E2E5EA] max-h-[92dvh] flex flex-col overflow-hidden"
      >
        {/* Mobile grab handle */}
        <div className="md:hidden w-10 h-1.5 bg-[#D1D5DB] rounded-full mx-auto mt-3 shrink-0" />

        {/* Drawer Header */}
        <div className="px-5 py-4 border-b border-[#E2E5EA] flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#111318]">
              {step === "choose" && "从相册上传或手动添加"}
              {step === "rotate" && "调整照片方向后开始识别"}
              {step === "identifying" && "正在识别专辑封面"}
              {step === "review" && "确认专辑档案并入库"}
            </h2>
            {prefillAlbum?.title && step === "choose" && (
              <p className="text-xs text-[#5B6270] mt-0.5">
                待收录参考：{prefillAlbum.artist} · {prefillAlbum.title}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭窗口"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[#5B6270] hover:text-[#111318] hover:bg-[#F6F7F8] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Hidden Gallery / File Input (no capture attribute so it preserves Photo Library & Choose File) */}
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileSelected}
          className="hidden"
        />

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1">
          {identifyError && (
            <div className="mb-4 p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-sm flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{identifyError}</span>
            </div>
          )}

          {step === "choose" && (
            <div className="space-y-3">
              <p className="text-sm text-[#5B6270] leading-relaxed mb-4">
                选择相册照片或图片文件后，可先检查并旋转摆正封面，再自动识别专辑并匹配同版高清官方封面；若无同版官方原图，则自动保存为 800×800 WebP 封面。
              </p>

              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="w-full min-h-[58px] px-4 py-3.5 rounded-xl bg-[#2557D6] hover:bg-[#1D46B3] text-white flex items-center justify-between gap-3 transition-colors cursor-pointer active:scale-[0.99]"
              >
                <span className="flex items-center gap-3 text-left">
                  <ImagePlus className="w-5 h-5 shrink-0" />
                  <span>
                    <span className="block text-sm font-semibold">从相册上传图片</span>
                    <span className="block text-xs text-white/80">
                      从照片图库或本地文件中选取已拍好的唱片封面
                    </span>
                  </span>
                </span>
                <span className="text-xs font-medium opacity-90">选图</span>
              </button>

              <div className="pt-3 border-t border-[#E2E5EA] flex justify-end">
                <button
                  type="button"
                  onClick={enterManualMode}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 text-sm font-medium text-[#5B6270] hover:text-[#111318] cursor-pointer"
                >
                  <Edit3 className="w-4 h-4" />
                  <span>跳过识图，手动录入专辑</span>
                </button>
              </div>
            </div>
          )}

          {step === "rotate" && rotateCandidate && (
            <div className="space-y-5 flex flex-col items-center">
              <div className="w-64 h-64 sm:w-72 sm:h-72 rounded-2xl overflow-hidden border border-[#E2E5EA] bg-[#F6F7F8] flex items-center justify-center">
                <img
                  src={rotateCandidate.dataUrl}
                  alt="黑胶封面方向校对预览"
                  className="w-full h-full object-contain"
                />
              </div>

              <div className="flex items-center justify-center gap-2.5 flex-wrap">
                <button
                  type="button"
                  disabled={isRotating}
                  onClick={() => void handleRotateCandidate(-90)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] disabled:opacity-50 text-sm font-medium text-[#111318] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>向左转 90°</span>
                </button>

                <button
                  type="button"
                  disabled={isRotating}
                  onClick={() => void handleRotateCandidate(90)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E2E5EA] bg-[#F6F7F8] hover:bg-[#EBEDF0] disabled:opacity-50 text-sm font-medium text-[#111318] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCw className="w-4 h-4" />
                  <span>向右转 90°</span>
                </button>
              </div>

              <div className="w-full pt-3 border-t border-[#E2E5EA] flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#F6F7F8] text-xs sm:text-sm font-medium text-[#5B6270] hover:text-[#111318] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ImagePlus className="w-4 h-4" />
                    <span>换一张</span>
                  </button>
                  <button
                    type="button"
                    onClick={enterManualMode}
                    className="min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-medium text-[#5B6270] hover:text-[#111318] cursor-pointer"
                  >
                    手动录入
                  </button>
                </div>

                <button
                  type="button"
                  disabled={isRotating}
                  onClick={() =>
                    void runVisionIdentify(
                      rotateCandidate.dataUrl,
                      rotateCandidate.base64,
                      rotateCandidate.mimeType
                    )
                  }
                  className="min-h-[44px] px-5 py-2 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>开始识图</span>
                </button>
              </div>
            </div>
          )}

          {step === "identifying" && (
            <div className="py-8 flex flex-col items-center text-center">
              {identifyingPreviewUrl && (
                <div className="w-44 h-44 rounded-xl overflow-hidden border border-[#E2E5EA] mb-5">
                  <img
                    src={identifyingPreviewUrl}
                    alt="待识别黑胶封面"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <Loader2 className="w-7 h-7 text-[#2557D6] animate-spin mb-3" />
              <p className="text-base font-semibold text-[#111318]">正在识别封面并匹配同版官方原图</p>
              <p className="text-sm text-[#5B6270] mt-1">
                若找到同版高清官方图将自动替换并丢弃原图；若无官方原图则保留 800×800 WebP 封面
              </p>
            </div>
          )}

          {step === "review" && (
            <form id="vinyl-save-form" onSubmit={handleSubmit} className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-4 items-start">
                <div className="w-32 h-32 sm:w-36 sm:h-36 shrink-0 rounded-xl overflow-hidden border border-[#E2E5EA] bg-[#F6F7F8] relative">
                  <CoverImage
                    src={officialCoverImage || userWebpCover}
                    alt={title ? `${title} 封面` : "专辑封面预览"}
                    title={title || "待匹配封面"}
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="flex-1 min-w-0 space-y-2">
                  {officialCoverImage ? (
                    <div className="text-xs text-[#1D46B3] bg-[#EEF4FF] border border-[#D4E2FC] rounded-lg px-3 py-2">
                      已匹配与拍摄版画面一致的高清官方封面
                      {officialCoverSource ? `（来源：${officialCoverSource}）` : ""}
                      ，拍照原图不会保存。
                    </div>
                  ) : userWebpCover ? (
                    <div className="text-xs text-[#374151] bg-[#F6F7F8] border border-[#E2E5EA] rounded-lg px-3 py-2">
                      {coverMatchNotice || "未找到同版官方原图，已将您的拍照压缩为 800×800 WebP 封面保存。"}
                    </div>
                  ) : (
                    <div className="text-xs text-[#5B6270] bg-[#F6F7F8] border border-[#E2E5EA] rounded-lg px-3 py-2">
                      {coverMatchNotice || "填写专辑名称与艺术家后可匹配官方封面。"}
                    </div>
                  )}

                  {aiSummary && (
                    <div className="p-3 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] text-xs text-[#374151] leading-relaxed">
                      <span className="font-semibold text-[#111318]">
                        AI 识别参考{confidence ? `（置信度：${confidence}）` : ""}：
                      </span>
                      {aiSummary}
                    </div>
                  )}

                  {(tracklist.length > 0 ||
                    musicLinks.appleMusic ||
                    musicLinks.netease ||
                    musicLinks.qqMusic) && (
                    <p className="text-xs text-[#15803D] font-medium tabular-nums">
                      ✓ 已匹配网易云 / QQ音乐 / Apple Music 链接
                      {tracklist.length > 0 ? ` · 并缓存 ${tracklist.length} 首完整曲目单` : ""}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleMatchOfficialCover()}
                      disabled={isMatchingCover || !title.trim()}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {isMatchingCover ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>{officialCoverImage ? "重新匹配官方封面" : "匹配官方封面"}</span>
                    </button>

                    {pendingScanRef.current && (
                      <button
                        type="button"
                        onClick={() => {
                          const pending = pendingScanRef.current;
                          if (pending) {
                            setRotateCandidate(pending);
                            setStep("rotate");
                          }
                        }}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] text-xs font-medium text-[#111318] hover:bg-[#F6F7F8] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                        <span>旋转 / 重扫</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] text-xs font-medium text-[#111318] hover:bg-[#F6F7F8] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>换图重扫</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] flex items-center justify-between gap-3 flex-wrap">
                <span className="text-xs font-medium text-[#111318]">我的评分（可选）</span>
                <StarRating value={rating} onChange={setRating} size="sm" showText />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                <div>
                  <label className="block text-xs font-medium text-[#5B6270] mb-1">
                    专辑名称 *
                  </label>
                  <input
                    required
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="例如：Kind of Blue"
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#E2E5EA] bg-white text-sm text-[#111318] focus:outline-none focus:border-[#2557D6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5B6270] mb-1">
                    艺术家 / 乐队 *
                  </label>
                  <input
                    required
                    type="text"
                    value={artist}
                    onChange={(e) => setArtist(e.target.value)}
                    placeholder="例如：Miles Davis"
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#E2E5EA] bg-white text-sm text-[#111318] focus:outline-none focus:border-[#2557D6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5B6270] mb-1">
                    发行年份
                  </label>
                  <input
                    type="text"
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    placeholder="例如：1959"
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#E2E5EA] bg-white text-sm font-mono tabular-nums text-[#111318] focus:outline-none focus:border-[#2557D6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5B6270] mb-1">
                    音乐流派
                  </label>
                  <input
                    list="vinyl-genre-options"
                    type="text"
                    value={genre}
                    onChange={(e) => setGenre(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#E2E5EA] bg-white text-sm text-[#111318] focus:outline-none focus:border-[#2557D6]"
                  />
                  <datalist id="vinyl-genre-options">
                    {COMMON_GENRES.map((g) => (
                      <option key={g} value={g} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5B6270] mb-1">
                    唱片厂牌
                  </label>
                  <input
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="例如：Blue Note / Columbia"
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#E2E5EA] bg-white text-sm text-[#111318] focus:outline-none focus:border-[#2557D6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5B6270] mb-1">
                    规格与转速
                  </label>
                  <select
                    value={format}
                    onChange={(e) => setFormat(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#E2E5EA] bg-white text-sm text-[#111318] focus:outline-none focus:border-[#2557D6]"
                  >
                    {COMMON_FORMATS.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                    {!COMMON_FORMATS.includes(format) && format && (
                      <option value={format}>{format}</option>
                    )}
                  </select>
                </div>
              </div>

              {/* Compilation / Series Toggle */}
              <div className="p-3.5 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] space-y-3">
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isCompilation}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setIsCompilation(checked);
                      if (checked && !artist.trim()) {
                        setArtist("Various Artists");
                      }
                    }}
                    className="w-4 h-4 rounded border-[#CBD5E1] text-[#2557D6] focus:ring-[#2557D6]"
                  />
                  <span className="text-xs font-medium text-[#111318]">
                    合辑 / 系列唱片（Various Artists，自动按封面归档为系列对照表）
                  </span>
                </label>

                {(isCompilation || seriesName.trim().length > 0 || isVariousArtists(artist)) && (
                  <div>
                    <label className="block text-xs font-medium text-[#5B6270] mb-1">
                      所属系列总名称（留空则入库后自动通过封面识别）
                    </label>
                    <input
                      type="text"
                      value={seriesName}
                      onChange={(e) => setSeriesName(e.target.value)}
                      placeholder="例如：Pacific Breeze / Late Night Tales / Blue Note Trip"
                      className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#E2E5EA] bg-white text-sm text-[#111318] focus:outline-none focus:border-[#2557D6]"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5B6270] mb-1">
                  风格与听感关键词（逗号分隔，用于相似推荐）
                </label>
                <input
                  type="text"
                  value={moodTagsText}
                  onChange={(e) => setMoodTagsText(e.target.value)}
                  placeholder="例如：硬波普，深夜氛围，萨克斯"
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#E2E5EA] bg-white text-sm text-[#111318] focus:outline-none focus:border-[#2557D6]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5B6270] mb-1">
                  个人收藏备注（版次、品相或入手记忆）
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="例如：日版初压带侧标，东京二手唱片店购入"
                  className="w-full px-3 py-2 rounded-lg border border-[#E2E5EA] bg-white text-sm text-[#111318] focus:outline-none focus:border-[#2557D6]"
                />
              </div>
            </form>
          )}
        </div>

        {/* Sticky Footer CTA for Review Step */}
        {step === "review" && (
          <div className="px-5 py-3.5 border-t border-[#E2E5EA] bg-white flex items-center justify-end gap-3 shrink-0 pb-safe">
            <button
              type="button"
              onClick={() => {
                pendingScanRef.current = null;
                setRotateCandidate(null);
                setIdentifyingPreviewUrl("");
                setStep("choose");
              }}
              className="min-h-[44px] px-4 py-2 rounded-lg border border-[#E2E5EA] text-sm font-medium text-[#111318] hover:bg-[#F6F7F8] cursor-pointer"
            >
              重新选图
            </button>
            <button
              type="submit"
              form="vinyl-save-form"
              disabled={isSaving || !title.trim() || !artist.trim()}
              className="min-h-[44px] px-5 py-2 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              <span>存入唱片架</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
