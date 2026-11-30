import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Camera,
  Check,
  ChevronRight,
  Copy,
  Download,
  ImagePlus,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { apiFetch } from "../lib/apiClient";
import {
  createId,
  isAlbumTitleMatch,
  isVariousArtists,
  normalizeSeriesKey,
} from "../lib/db";
import { compressImageFile } from "../lib/imageUtils";
import type {
  SeriesProfile,
  SeriesVolumeItem,
  VinylRecord,
  WishlistItem,
} from "../types/vinyl";
import { CoverImage } from "./CoverImage";

export interface SeriesTarget {
  seriesName: string;
  albumTitle?: string;
  coverImage?: string;
  vinylId?: string;
}

interface SeriesCatalogViewProps {
  vinyls: VinylRecord[];
  cachedSeries: SeriesProfile[];
  hiddenSeriesKeys: string[];
  wishlist: WishlistItem[];
  selectedSeriesTarget: SeriesTarget | null;
  onSelectSeriesTarget: (target: SeriesTarget | null) => void;
  onSaveSeriesProfile: (profile: SeriesProfile) => Promise<void>;
  onDeleteSeries: (
    seriesKey: string,
    seriesName: string,
    vinylIds: string[],
    alsoDeleteVinyls: boolean
  ) => Promise<void>;
  onDeleteVinyl: (vinylId: string) => Promise<void>;
  onLinkVinylToSeries: (vinylId: string, seriesName: string) => Promise<void>;
  onSelectVinyl: (vinyl: VinylRecord) => void;
  onAddToWishlist: (item: Omit<WishlistItem, "id" | "addedAt">) => Promise<void>;
  onOpenCaptureForAlbum: (album: {
    title: string;
    artist: string;
    year: string;
    genre: string;
    isCompilation?: boolean;
    seriesName?: string;
  }) => void;
}

type TableFilter = "all" | "owned" | "missing";

export function isCompilationVinyl(v: VinylRecord): boolean {
  return Boolean(v.isCompilation || v.seriesName?.trim() || isVariousArtists(v.artist));
}

export function isSeriesProfileValid(
  profile: SeriesProfile | undefined
): profile is SeriesProfile {
  if (!profile) return false;
  if (!profile.seriesName || /WAIT!|Do NOT include|```/i.test(profile.seriesName)) {
    return false;
  }
  if (!Array.isArray(profile.overview) || profile.overview.length === 0) return false;
  if (!Array.isArray(profile.volumes) || profile.volumes.length === 0) return false;
  if (profile.overview.some((p) => /WAIT!|Do NOT include|```/i.test(p))) return false;
  return true;
}

function extractVolumeIndexToken(text: string): string | null {
  const m = text.match(/(?:vol(?:ume)?\.?|part|pt\.?|no\.?|第)\s*0*(\d+)/i);
  if (m?.[1]) return m[1];
  const trailing = text.match(/\b(\d{1,2})\b(?:\s*[:\-–]|$)/);
  return trailing?.[1] ?? null;
}

function isVolumeMatch(
  vinyl: VinylRecord,
  vol: SeriesVolumeItem,
  seriesName: string
): boolean {
  if (isAlbumTitleMatch(vinyl.title, vol.title)) return true;

  const vinylSeriesMatch =
    (vinyl.seriesName &&
      (normalizeSeriesKey(vinyl.seriesName) === normalizeSeriesKey(seriesName) ||
        isAlbumTitleMatch(vinyl.seriesName, seriesName))) ||
    isAlbumTitleMatch(vinyl.title, seriesName);

  if (!vinylSeriesMatch) return false;

  const vToken = extractVolumeIndexToken(vinyl.title);
  const volToken =
    extractVolumeIndexToken(vol.volumeNumber) || extractVolumeIndexToken(vol.title);
  return Boolean(vToken && volToken && vToken === volToken);
}

export function SeriesCatalogView({
  vinyls,
  cachedSeries,
  hiddenSeriesKeys,
  wishlist,
  selectedSeriesTarget,
  onSelectSeriesTarget,
  onSaveSeriesProfile,
  onDeleteSeries,
  onDeleteVinyl,
  onLinkVinylToSeries,
  onSelectVinyl,
  onAddToWishlist,
  onOpenCaptureForAlbum,
}: SeriesCatalogViewProps) {
  const [searchInput, setSearchInput] = useState("");
  const [lookupInput, setLookupInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [tableFilter, setTableFilter] = useState<TableFilter>("all");
  const [batchProgress, setBatchProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [confirmDeleteDirKey, setConfirmDeleteDirKey] = useState<string | null>(null);
  const [confirmDeleteDetail, setConfirmDeleteDetail] = useState(false);
  const [confirmDeleteVolId, setConfirmDeleteVolId] = useState<string | null>(null);
  const [isAddingVol, setIsAddingVol] = useState(false);
  const [newVolNumber, setNewVolNumber] = useState("");
  const [newVolTitle, setNewVolTitle] = useState("");
  const [newVolYear, setNewVolYear] = useState("");
  const [newVolSubtitle, setNewVolSubtitle] = useState("");
  const [newVolHighlights, setNewVolHighlights] = useState("");
  const [newVolOwned, setNewVolOwned] = useState(false);
  const [copyVolKey, setCopyVolKey] = useState("");

  const coverUploadRef = useRef<HTMLInputElement>(null);

  const compilationVinyls = useMemo(
    () => vinyls.filter((v) => isCompilationVinyl(v)),
    [vinyls]
  );

  function findCachedSeries(
    target: SeriesTarget | null
  ): SeriesProfile | undefined {
    if (!target) return undefined;
    const nameCandidate = target.seriesName.trim();
    if (nameCandidate) {
      const key = normalizeSeriesKey(nameCandidate);
      const byName = cachedSeries.find(
        (s) =>
          s.seriesKey === key ||
          isAlbumTitleMatch(s.seriesName, nameCandidate)
      );
      if (byName) return byName;
    }

    if (target.albumTitle) {
      const byVolume = cachedSeries.find((s) =>
        s.volumes.some((vol) => isAlbumTitleMatch(vol.title, target.albumTitle || ""))
      );
      if (byVolume) return byVolume;
    }

    return undefined;
  }

  // Group compilation vinyls & cached series into a unified directory
  const seriesDirectory = useMemo(() => {
    interface DirectoryEntry {
      key: string;
      seriesName: string;
      sampleAlbumTitle?: string;
      sampleVinylId?: string;
      ownedVinyls: VinylRecord[];
      totalSpins: number;
      covers: string[];
      cached?: SeriesProfile;
    }

    const map = new Map<string, DirectoryEntry>();

    for (const v of compilationVinyls) {
      // Match to existing cached series by seriesName or volume title
      const matchedCached = findCachedSeries({
        seriesName: v.seriesName || "",
        albumTitle: v.title,
      });

      const resolvedName =
        v.seriesName?.trim() || matchedCached?.seriesName || v.title;
      const key = matchedCached?.seriesKey || normalizeSeriesKey(resolvedName);

      const existing = map.get(key);
      if (existing) {
        existing.ownedVinyls.push(v);
        existing.totalSpins += v.playCount || 0;
        if (v.coverImage && existing.covers.length < 3) {
          existing.covers.push(v.coverImage);
        }
        if (!existing.cached && matchedCached) {
          existing.cached = matchedCached;
        }
      } else {
        map.set(key, {
          key,
          seriesName: v.seriesName?.trim() || matchedCached?.seriesName || v.title,
          sampleAlbumTitle: v.title,
          sampleVinylId: v.id,
          ownedVinyls: [v],
          totalSpins: v.playCount || 0,
          covers: v.coverImage ? [v.coverImage] : [],
          cached: matchedCached,
        });
      }
    }

    for (const s of cachedSeries) {
      if (!map.has(s.seriesKey)) {
        map.set(s.seriesKey, {
          key: s.seriesKey,
          seriesName: s.seriesName,
          ownedVinyls: [],
          totalSpins: 0,
          covers: [],
          cached: s,
        });
      }
    }

    return Array.from(map.values())
      .filter((entry) => entry.cached || !hiddenSeriesKeys.includes(entry.key))
      .sort(
        (a, b) => b.ownedVinyls.length - a.ownedVinyls.length || b.totalSpins - a.totalSpins
      );
  }, [compilationVinyls, cachedSeries, hiddenSeriesKeys]);

  const filteredDirectory = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    if (!q) return seriesDirectory;
    return seriesDirectory.filter(
      (item) =>
        item.seriesName.toLowerCase().includes(q) ||
        (item.sampleAlbumTitle || "").toLowerCase().includes(q) ||
        (item.cached?.curatorOrLabel || "").toLowerCase().includes(q) ||
        (item.cached?.eraAndStyle || "").toLowerCase().includes(q)
    );
  }, [seriesDirectory, searchInput]);

  const uncachedDirectory = useMemo(
    () => seriesDirectory.filter((entry) => !isSeriesProfileValid(entry.cached)),
    [seriesDirectory]
  );

  const rawCachedSeries = useMemo(
    () => findCachedSeries(selectedSeriesTarget),
    [cachedSeries, selectedSeriesTarget]
  );

  const activeProfile = isSeriesProfileValid(rawCachedSeries)
    ? rawCachedSeries
    : undefined;

  // Find a representative cover image for the active target
  const activeCoverImage = useMemo(() => {
    if (selectedSeriesTarget?.coverImage) return selectedSeriesTarget.coverImage;
    if (activeProfile) {
      const owned = compilationVinyls.find(
        (v) =>
          v.coverImage &&
          ((v.seriesName &&
            normalizeSeriesKey(v.seriesName) === activeProfile.seriesKey) ||
            activeProfile.volumes.some((vol) =>
              isVolumeMatch(v, vol, activeProfile.seriesName)
            ))
      );
      if (owned?.coverImage) return owned.coverImage;
    }
    return "";
  }, [selectedSeriesTarget, activeProfile, compilationVinyls]);

  useEffect(() => {
    setTableFilter("all");
    setFetchError(null);
    setIsAddingVol(false);
    setCopyVolKey("");
    if (!selectedSeriesTarget) return;
    if (!activeProfile) {
      void fetchSeriesProfile(selectedSeriesTarget, Boolean(rawCachedSeries));
    }
  }, [
    selectedSeriesTarget?.seriesName,
    selectedSeriesTarget?.albumTitle,
    selectedSeriesTarget?.coverImage,
    selectedSeriesTarget?.vinylId,
  ]);

  async function fetchSeriesProfile(
    target: SeriesTarget,
    forceRefresh = false
  ) {
    setIsLoading(true);
    setFetchError(null);
    try {
      const candidateSeriesName = target.seriesName.trim();
      const relatedVinyls = compilationVinyls.filter((v) => {
        if (target.vinylId && v.id === target.vinylId) return true;
        if (
          candidateSeriesName &&
          v.seriesName &&
          normalizeSeriesKey(v.seriesName) === normalizeSeriesKey(candidateSeriesName)
        ) {
          return true;
        }
        if (target.albumTitle && isAlbumTitleMatch(v.title, target.albumTitle)) {
          return true;
        }
        return false;
      });

      const ownedTitles = relatedVinyls.map((v) => v.title);
      const coverToSend =
        target.coverImage ||
        relatedVinyls.find((v) => v.coverImage?.startsWith("data:image"))?.coverImage ||
        undefined;

      const res = await apiFetch("/api/series/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seriesName: candidateSeriesName || undefined,
          albumTitle: target.albumTitle || undefined,
          coverImage: coverToSend?.startsWith("data:image") ? coverToSend : undefined,
          ownedTitles,
        }),
      });

      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload?.error || "识别系列封面与生成收录表失败，请重试。");
      }

      const resolvedSeriesName = String(
        payload.seriesName || candidateSeriesName || target.albumTitle || ""
      ).trim();
      const seriesKey = normalizeSeriesKey(resolvedSeriesName);

      const previousManualMap = new Map<string, boolean>();
      const previousExcludedMap = new Map<string, boolean>();
      if (forceRefresh && rawCachedSeries) {
        for (const vol of rawCachedSeries.volumes) {
          const titleKey = vol.title.toLowerCase();
          if (vol.manualOwned) {
            previousManualMap.set(titleKey, true);
          }
          if (vol.excludedAutoMatch) {
            previousExcludedMap.set(titleKey, true);
          }
        }
      }

      const profile: SeriesProfile = {
        seriesKey,
        seriesName: resolvedSeriesName,
        curatorOrLabel: payload.curatorOrLabel || "",
        eraAndStyle: payload.eraAndStyle || "",
        overview: Array.isArray(payload.overview) ? payload.overview : [],
        volumes: Array.isArray(payload.volumes)
          ? payload.volumes.map((vol: Omit<SeriesVolumeItem, "id">) => {
              const titleKey = (vol.title || "").toLowerCase();
              return {
                id: createId("vol"),
                volumeNumber: vol.volumeNumber || "Vol.",
                title: vol.title || "",
                year: vol.year || "",
                subtitle: vol.subtitle || "",
                highlights: vol.highlights || "",
                manualOwned: previousManualMap.get(titleKey) || false,
                excludedAutoMatch: previousExcludedMap.get(titleKey) || false,
              };
            })
          : [],
        updatedAt: Date.now(),
      };

      if (!isSeriesProfileValid(profile)) {
        throw new Error("生成的系列收集表格不完整，请点击重新识图刷新。");
      }

      await onSaveSeriesProfile(profile);

      // Update target so subsequent renders bind cleanly to the resolved seriesName
      if (
        !target.seriesName ||
        normalizeSeriesKey(target.seriesName) !== profile.seriesKey
      ) {
        onSelectSeriesTarget({
          ...target,
          seriesName: profile.seriesName,
        });
      }

      // Persist detected seriesName onto matching local compilation vinyls
      if (target.vinylId) {
        const linked = vinyls.find((v) => v.id === target.vinylId);
        if (linked && linked.seriesName !== profile.seriesName) {
          await onLinkVinylToSeries(linked.id, profile.seriesName);
        }
      }
    } catch (err) {
      setFetchError(
        err instanceof Error ? err.message : "加载合辑系列收集表失败。"
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function handleBatchCacheAll() {
    if (uncachedDirectory.length === 0 || batchProgress) return;
    setFetchError(null);
    const total = uncachedDirectory.length;
    setBatchProgress({ done: 0, total });

    for (let i = 0; i < total; i++) {
      const entry = uncachedDirectory[i];
      try {
        const coverToSend = entry.covers.find((c) => c.startsWith("data:image"));
        const res = await apiFetch("/api/series/profile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            seriesName: entry.ownedVinyls[0]?.seriesName || undefined,
            albumTitle: entry.sampleAlbumTitle || entry.seriesName,
            coverImage: coverToSend,
            ownedTitles: entry.ownedVinyls.map((v) => v.title),
          }),
        });
        if (res.ok) {
          const payload = await res.json();
          const resolvedName = String(
            payload.seriesName || entry.seriesName
          ).trim();
          const profile: SeriesProfile = {
            seriesKey: normalizeSeriesKey(resolvedName),
            seriesName: resolvedName,
            curatorOrLabel: payload.curatorOrLabel || "",
            eraAndStyle: payload.eraAndStyle || "",
            overview: Array.isArray(payload.overview) ? payload.overview : [],
            volumes: Array.isArray(payload.volumes)
              ? payload.volumes.map((vol: Omit<SeriesVolumeItem, "id">) => ({
                  id: createId("vol"),
                  volumeNumber: vol.volumeNumber || "Vol.",
                  title: vol.title || "",
                  year: vol.year || "",
                  subtitle: vol.subtitle || "",
                  highlights: vol.highlights || "",
                  manualOwned: false,
                }))
              : [],
            updatedAt: Date.now(),
          };
          if (isSeriesProfileValid(profile)) {
            await onSaveSeriesProfile(profile);
            for (const v of entry.ownedVinyls) {
              if (!v.seriesName) {
                await onLinkVinylToSeries(v.id, profile.seriesName);
              }
            }
          }
        }
      } catch {
        // Continue remaining series
      }
      setBatchProgress({ done: i + 1, total });
    }
    setBatchProgress(null);
  }

  async function handleToggleOwnedState(volId: string, hasMatchedVinyl: boolean) {
    if (!activeProfile) return;
    const updated: SeriesProfile = {
      ...activeProfile,
      volumes: activeProfile.volumes.map((v) => {
        if (v.id !== volId) return v;
        const currentlyAutoMatched = Boolean(hasMatchedVinyl && !v.excludedAutoMatch);
        const currentlyOwned = Boolean(currentlyAutoMatched || v.manualOwned);
        if (currentlyOwned) {
          return {
            ...v,
            manualOwned: false,
            excludedAutoMatch: hasMatchedVinyl ? true : false,
          };
        }
        return {
          ...v,
          excludedAutoMatch: false,
          manualOwned: hasMatchedVinyl ? Boolean(v.manualOwned) : true,
        };
      }),
    };
    await onSaveSeriesProfile(updated);
  }

  async function handleAddManualVolume(e: FormEvent) {
    e.preventDefault();
    if (!activeProfile || !newVolTitle.trim()) return;
    const nextIndex = activeProfile.volumes.length + 1;
    const newItem: SeriesVolumeItem = {
      id: createId("vol"),
      volumeNumber: newVolNumber.trim() || `Vol. ${nextIndex}`,
      title: newVolTitle.trim(),
      year: newVolYear.trim() || "未知年份",
      subtitle: newVolSubtitle.trim(),
      highlights: newVolHighlights.trim() || "手动添加至系列收集表",
      manualOwned: newVolOwned,
      excludedAutoMatch: false,
    };
    const updated: SeriesProfile = {
      ...activeProfile,
      volumes: [...activeProfile.volumes, newItem],
      updatedAt: Date.now(),
    };
    await onSaveSeriesProfile(updated);
    setNewVolNumber("");
    setNewVolTitle("");
    setNewVolYear("");
    setNewVolSubtitle("");
    setNewVolHighlights("");
    setNewVolOwned(false);
    setCopyVolKey("");
    setIsAddingVol(false);
  }

  async function handleRemoveVolume(
    volId: string,
    matchedVinylId?: string,
    alsoDeleteShelfVinyl = false
  ) {
    if (!activeProfile) return;
    if (alsoDeleteShelfVinyl && matchedVinylId) {
      await onDeleteVinyl(matchedVinylId);
    }
    const remaining = activeProfile.volumes.filter((v) => v.id !== volId);
    setConfirmDeleteVolId(null);
    if (remaining.length === 0) {
      const ownedIds = compilationVinyls
        .filter((v) =>
          activeProfile.volumes.some((vol) =>
            isVolumeMatch(v, vol, activeProfile.seriesName)
          )
        )
        .map((v) => v.id);
      await onDeleteSeries(
        activeProfile.seriesKey,
        activeProfile.seriesName,
        ownedIds,
        false
      );
      onSelectSeriesTarget(null);
      return;
    }
    await onSaveSeriesProfile({
      ...activeProfile,
      volumes: remaining,
    });
  }

  function handleLookupSubmit(e: FormEvent) {
    e.preventDefault();
    if (!lookupInput.trim()) return;
    const name = lookupInput.trim();
    setLookupInput("");
    onSelectSeriesTarget({ seriesName: name });
  }

  async function handleCoverUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      onSelectSeriesTarget({
        seriesName: "",
        coverImage: compressed.dataUrl,
      });
    } catch (err) {
      setFetchError(
        err instanceof Error ? err.message : "封面图片读取失败，请更换一张照片。"
      );
    }
  }

  // Enrich volumes with local shelf matching
  const tableRows = useMemo(() => {
    if (!activeProfile) return [];
    return activeProfile.volumes.map((vol) => {
      const matchedVinyl = vinyls.find((v) =>
        isVolumeMatch(v, vol, activeProfile.seriesName)
      );
      const isAutoMatched = Boolean(matchedVinyl && !vol.excludedAutoMatch);
      const isOwned = Boolean(isAutoMatched || vol.manualOwned);
      const inWishlist = wishlist.some((w) => isAlbumTitleMatch(w.title, vol.title));
      return {
        ...vol,
        matchedVinyl,
        isAutoMatched,
        isOwned,
        inWishlist,
      };
    });
  }, [activeProfile, vinyls, wishlist]);

  const copyableVolumeTemplates = useMemo(() => {
    const sameSeriesVols = (activeProfile?.volumes || []).map((v, idx) => ({
      key: `same:${v.id}`,
      label: `${v.volumeNumber} · ${v.title}（${v.year || "—"}）`,
      volumeNumber: `Vol. ${(activeProfile?.volumes.length || idx) + 1}`,
      title: `${v.title}（再版 / 补充版）`,
      year: v.year || "",
      subtitle: v.subtitle || "",
      highlights: v.highlights || "",
      owned: false,
    }));

    const localCompVinyls = compilationVinyls.map((v) => ({
      key: `shelf:${v.id}`,
      label: `${v.title}（${v.year || "—"} · ${v.seriesName || "本地合辑黑胶"}）`,
      volumeNumber: extractVolumeIndexToken(v.title)
        ? `Vol. ${extractVolumeIndexToken(v.title)}`
        : `Vol. ${(activeProfile?.volumes.length || 0) + 1}`,
      title: v.title,
      year: v.year || "",
      subtitle: v.artist || "",
      highlights: v.notes || `${v.genre || "Compilation"}${v.label ? ` · ${v.label}` : ""}`,
      owned: true,
    }));

    const otherSeriesVols: Array<{
      key: string;
      label: string;
      volumeNumber: string;
      title: string;
      year: string;
      subtitle: string;
      highlights: string;
      owned: boolean;
    }> = [];
    for (const sp of cachedSeries) {
      if (activeProfile && sp.seriesKey === activeProfile.seriesKey) continue;
      for (const v of sp.volumes) {
        otherSeriesVols.push({
          key: `other:${sp.seriesKey}:${v.id}`,
          label: `[${sp.seriesName}] ${v.volumeNumber} · ${v.title}（${v.year || "—"}）`,
          volumeNumber: v.volumeNumber || "Vol.",
          title: v.title,
          year: v.year || "",
          subtitle: v.subtitle || "",
          highlights: v.highlights || "",
          owned: Boolean(v.manualOwned),
        });
      }
    }

    return { sameSeriesVols, localCompVinyls, otherSeriesVols };
  }, [activeProfile, compilationVinyls, cachedSeries]);

  function handleSelectCopyVolTemplate(templateKey: string) {
    setCopyVolKey(templateKey);
    if (!templateKey) return;
    const all = [
      ...copyableVolumeTemplates.sameSeriesVols,
      ...copyableVolumeTemplates.localCompVinyls,
      ...copyableVolumeTemplates.otherSeriesVols,
    ];
    const found = all.find((t) => t.key === templateKey);
    if (!found) return;
    setNewVolNumber(found.volumeNumber);
    setNewVolTitle(found.title);
    setNewVolYear(found.year);
    setNewVolSubtitle(found.subtitle);
    setNewVolHighlights(found.highlights);
    setNewVolOwned(found.owned);
  }

  const ownedCount = tableRows.filter((r) => r.isOwned).length;
  const totalCount = tableRows.length;
  const progressPercent =
    totalCount > 0 ? Math.round((ownedCount / totalCount) * 100) : 0;

  const visibleRows = useMemo(() => {
    if (tableFilter === "owned") return tableRows.filter((r) => r.isOwned);
    if (tableFilter === "missing") return tableRows.filter((r) => !r.isOwned);
    return tableRows;
  }, [tableRows, tableFilter]);

  // Mode B: Series Detail & Collection Table
  if (selectedSeriesTarget) {
    const displayTargetLabel =
      selectedSeriesTarget.seriesName ||
      selectedSeriesTarget.albumTitle ||
      "上传封面合辑";

    const activeRelatedVinylIds = activeProfile
      ? compilationVinyls
          .filter(
            (v) =>
              (v.seriesName &&
                normalizeSeriesKey(v.seriesName) === activeProfile.seriesKey) ||
              activeProfile.volumes.some((vol) =>
                isVolumeMatch(v, vol, activeProfile.seriesName)
              )
          )
          .map((v) => v.id)
      : selectedSeriesTarget.vinylId
        ? [selectedSeriesTarget.vinylId]
        : [];

    const activeDeleteKey =
      activeProfile?.seriesKey ||
      normalizeSeriesKey(
        selectedSeriesTarget.seriesName || selectedSeriesTarget.albumTitle || ""
      );

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E2E5EA]">
          <button
            type="button"
            onClick={() => {
              setConfirmDeleteDetail(false);
              onSelectSeriesTarget(null);
            }}
            className="min-h-[44px] px-3 -ml-3 rounded-lg text-sm font-medium text-[#5B6270] hover:text-[#111318] hover:bg-[#EBEDF0] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>返回合辑系列列表</span>
          </button>

          <div className="flex items-center gap-2 flex-wrap">
            {activeProfile && (
              <button
                type="button"
                disabled={isLoading}
                onClick={() =>
                  void fetchSeriesProfile(
                    {
                      ...selectedSeriesTarget,
                      seriesName: activeProfile.seriesName,
                      coverImage: activeCoverImage || selectedSeriesTarget.coverImage,
                    },
                    true
                  )
                }
                className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] disabled:opacity-50 text-xs font-medium text-[#111318] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`}
                />
                <span>重新识图刷新表格</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setConfirmDeleteDetail((v) => !v)}
              className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-xs font-medium text-[#DC2626] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>删除系列档案</span>
            </button>
          </div>
        </div>

        {confirmDeleteDetail && (
          <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs font-medium text-[#991B1B]">
              确认将「{activeProfile?.seriesName || displayTargetLabel}」移出合辑系列档案？
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setConfirmDeleteDetail(false)}
                className="min-h-[36px] px-3 py-1 rounded-lg border border-[#E2E5EA] bg-white text-xs font-medium text-[#111318] cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteDetail(false);
                  void onDeleteSeries(
                    activeDeleteKey,
                    activeProfile?.seriesName || displayTargetLabel,
                    activeRelatedVinylIds,
                    false
                  ).then(() => onSelectSeriesTarget(null));
                }}
                className="min-h-[36px] px-3 py-1 rounded-lg bg-[#DC2626] text-white text-xs font-medium cursor-pointer"
              >
                {activeRelatedVinylIds.length > 0 ? "仅移出系列档案" : "确认删除"}
              </button>
              {activeRelatedVinylIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteDetail(false);
                    void onDeleteSeries(
                      activeDeleteKey,
                      activeProfile?.seriesName || displayTargetLabel,
                      activeRelatedVinylIds,
                      true
                    ).then(() => onSelectSeriesTarget(null));
                  }}
                  className="min-h-[36px] px-3 py-1 rounded-lg bg-[#991B1B] text-white text-xs font-medium cursor-pointer"
                >
                  连同 {activeRelatedVinylIds.length} 张唱片全部删除
                </button>
              )}
            </div>
          </div>
        )}

        {fetchError && (
          <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-sm flex items-center justify-between gap-4">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{fetchError}</span>
            </div>
            <button
              type="button"
              onClick={() => void fetchSeriesProfile(selectedSeriesTarget, true)}
              className="min-h-[36px] px-3 py-1 rounded-md bg-white border border-[#FECACA] text-xs font-medium text-[#991B1B] shrink-0 cursor-pointer"
            >
              重试
            </button>
          </div>
        )}

        {isLoading && !activeProfile ? (
          <div className="py-16 bg-white border border-[#E2E5EA] rounded-2xl flex flex-col items-center text-center px-4">
            {selectedSeriesTarget.coverImage && (
              <div className="w-36 h-36 rounded-xl overflow-hidden border border-[#E2E5EA] mb-5">
                <img
                  src={selectedSeriesTarget.coverImage}
                  alt="合辑封面预览"
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            <Loader2 className="w-8 h-8 text-[#2557D6] animate-spin mb-3" />
            <h2 className="font-display text-lg font-semibold text-[#111318]">
              正在通过封面识别「{displayTargetLabel}」所属系列
            </h2>
            <p className="text-sm text-[#5B6270] mt-1">
              正在梳理系列全部卷目、发行年份与编选信息，并生成本地收集对照表
            </p>
          </div>
        ) : activeProfile ? (
          <>
            {/* Series Header Banner */}
            <div className="bg-white border border-[#E2E5EA] rounded-2xl p-5 md:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="flex items-start gap-4 min-w-0">
                {activeCoverImage && (
                  <div className="w-20 h-20 md:w-24 md:h-24 rounded-xl overflow-hidden border border-[#E2E5EA] bg-[#EBEDF0] shrink-0">
                    <CoverImage
                      src={activeCoverImage}
                      alt={activeProfile.seriesName}
                      title={activeProfile.seriesName}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div className="space-y-1.5 min-w-0">
                  <p className="text-xs font-medium text-[#2557D6]">
                    Various Artists · 合辑系列档案
                  </p>
                  <h2 className="font-display text-2xl md:text-3xl font-bold text-[#111318] tracking-tight">
                    {activeProfile.seriesName}
                  </h2>
                  <p className="text-sm text-[#5B6270] tabular-nums">
                    {[
                      activeProfile.curatorOrLabel,
                      activeProfile.eraAndStyle,
                      `已本地缓存 · ${new Date(activeProfile.updatedAt).toLocaleDateString("zh-CN")}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
              </div>

              <div className="w-full lg:w-80 shrink-0 p-4 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA]">
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-[#5B6270]">全系列集齐进度</span>
                  <span className="font-mono font-semibold tabular-nums text-[#111318]">
                    已收录 {ownedCount} / {totalCount} 卷（{progressPercent}%）
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#E2E5EA] overflow-hidden">
                  <div
                    className="h-full bg-[#2557D6] transition-all duration-300"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Series Background Overview */}
            <div className="bg-white border border-[#E2E5EA] rounded-2xl p-5 md:p-6">
              <h3 className="font-display text-base font-semibold text-[#111318] mb-3">
                系列企划背景与封面特征
              </h3>
              <div className="space-y-3 text-sm text-[#272B33] leading-[1.7] max-w-[75ch]">
                {activeProfile.overview.map((para, idx) => (
                  <p key={idx}>{para}</p>
                ))}
              </div>
            </div>

            {/* Series Volumes Collection Table */}
            <div className="bg-white border border-[#E2E5EA] rounded-2xl overflow-hidden">
              <div className="p-5 md:px-6 border-b border-[#E2E5EA] flex flex-col gap-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-[#111318]">
                      系列全卷收录对照表
                    </h3>
                    <p className="text-xs text-[#5B6270] mt-0.5">
                      自动比对本地黑胶库；支持自由勾选/取消勾选、手动添加或从同系列复制专辑
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setIsAddingVol((v) => !v)}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#2557D6] bg-white hover:bg-[#F6F7F8] text-xs font-medium text-[#2557D6] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isAddingVol ? "收起添加" : "手动添加专辑"}</span>
                    </button>

                    <div className="flex items-center gap-1 p-1 bg-[#EBEDF0] rounded-lg">
                      <button
                        type="button"
                        onClick={() => setTableFilter("all")}
                        className={`min-h-[36px] px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                          tableFilter === "all"
                            ? "bg-white text-[#111318] shadow-xs"
                            : "text-[#5B6270]"
                        }`}
                      >
                        全部 ({totalCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setTableFilter("owned")}
                        className={`min-h-[36px] px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                          tableFilter === "owned"
                            ? "bg-white text-[#111318] shadow-xs"
                            : "text-[#5B6270]"
                        }`}
                      >
                        已收录 ({ownedCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setTableFilter("missing")}
                        className={`min-h-[36px] px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                          tableFilter === "missing"
                            ? "bg-white text-[#111318] shadow-xs"
                            : "text-[#5B6270]"
                        }`}
                      >
                        待收集 ({totalCount - ownedCount})
                      </button>
                    </div>
                  </div>
                </div>

                {isAddingVol && (
                  <form
                    onSubmit={(e) => void handleAddManualVolume(e)}
                    className="mt-1 p-4 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#111318] inline-flex items-center gap-1.5">
                        <Copy className="w-3.5 h-3.5 text-[#2557D6]" />
                        <span>手动添加专辑到「{activeProfile.seriesName}」</span>
                      </span>
                    </div>

                    {(copyableVolumeTemplates.sameSeriesVols.length > 0 ||
                      copyableVolumeTemplates.localCompVinyls.length > 0 ||
                      copyableVolumeTemplates.otherSeriesVols.length > 0) && (
                      <div>
                        <label className="block text-xs font-medium text-[#5B6270] mb-1">
                          从同系列或已有专辑快速复制（可选）
                        </label>
                        <select
                          value={copyVolKey}
                          onChange={(e) => handleSelectCopyVolTemplate(e.target.value)}
                          className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white text-xs text-[#111318] focus:outline-none focus:border-[#2557D6]"
                        >
                          <option value="">— 选择要复制的专辑模板（可继续修改）—</option>
                          {copyableVolumeTemplates.sameSeriesVols.length > 0 && (
                            <optgroup label="当前同系列已有分卷（复制为新版本/延伸卷）">
                              {copyableVolumeTemplates.sameSeriesVols.map((tpl) => (
                                <option key={tpl.key} value={tpl.key}>
                                  {tpl.label}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {copyableVolumeTemplates.localCompVinyls.length > 0 && (
                            <optgroup label="本地黑胶架合辑唱片">
                              {copyableVolumeTemplates.localCompVinyls.map((tpl) => (
                                <option key={tpl.key} value={tpl.key}>
                                  {tpl.label}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {copyableVolumeTemplates.otherSeriesVols.length > 0 && (
                            <optgroup label="其他合辑系列分卷">
                              {copyableVolumeTemplates.otherSeriesVols.map((tpl) => (
                                <option key={tpl.key} value={tpl.key}>
                                  {tpl.label}
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
                      <div className="sm:col-span-1">
                        <label className="block text-xs text-[#5B6270] mb-1">卷号</label>
                        <input
                          type="text"
                          value={newVolNumber}
                          onChange={(e) => setNewVolNumber(e.target.value)}
                          placeholder={`Vol. ${activeProfile.volumes.length + 1}`}
                          className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white text-sm text-[#111318]"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block text-xs text-[#5B6270] mb-1">
                          专辑名称 *
                        </label>
                        <input
                          type="text"
                          required
                          value={newVolTitle}
                          onChange={(e) => setNewVolTitle(e.target.value)}
                          placeholder="输入分卷专辑完整名称..."
                          className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white text-sm text-[#111318]"
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <label className="block text-xs text-[#5B6270] mb-1">年份</label>
                        <input
                          type="text"
                          value={newVolYear}
                          onChange={(e) => setNewVolYear(e.target.value)}
                          placeholder="2024"
                          className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white text-sm text-[#111318]"
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <label className="block text-xs text-[#5B6270] mb-1">编选人/副标题</label>
                        <input
                          type="text"
                          value={newVolSubtitle}
                          onChange={(e) => setNewVolSubtitle(e.target.value)}
                          placeholder="选曲人或厂牌"
                          className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white text-sm text-[#111318]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs text-[#5B6270] mb-1">
                        亮点说明 / 版本备注
                      </label>
                      <input
                        type="text"
                        value={newVolHighlights}
                        onChange={(e) => setNewVolHighlights(e.target.value)}
                        placeholder="记录此卷选曲风格、彩胶规格或特殊压制信息..."
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white text-sm text-[#111318]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-[#111318] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newVolOwned}
                          onChange={(e) => setNewVolOwned(e.target.checked)}
                          className="w-4 h-4 accent-[#2557D6] rounded"
                        />
                        <span>同时勾选为「已拥有」</span>
                      </label>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setIsAddingVol(false)}
                          className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white text-xs font-medium text-[#5B6270] cursor-pointer"
                        >
                          取消
                        </button>
                        <button
                          type="submit"
                          className="min-h-[38px] px-4 py-1.5 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] text-white text-xs font-medium cursor-pointer"
                        >
                          保存到系列表格
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </div>

              {visibleRows.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#5B6270]">
                  当前筛选条件下暂无分卷记录。
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-[#E2E5EA] bg-[#F6F7F8] text-xs font-medium text-[#5B6270]">
                          <th className="py-3 pl-6 pr-3 w-14">收录</th>
                          <th className="py-3 px-3 w-28">卷号</th>
                          <th className="py-3 px-3 min-w-[210px]">专辑名称</th>
                          <th className="py-3 px-3 w-20">年份</th>
                          <th className="py-3 px-3">编选 / 主题与亮点</th>
                          <th className="py-3 pl-3 pr-6 w-44 text-right">操作</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E5EA] text-sm">
                        {visibleRows.map((row) => {
                          const matched = row.matchedVinyl;
                          return (
                            <tr
                              key={row.id}
                              className={
                                row.isOwned ? "bg-[#F9FAFB]" : "bg-white hover:bg-[#F6F7F8]/60"
                              }
                            >
                              <td className="py-3.5 pl-6 pr-3 align-top">
                                <button
                                  type="button"
                                  onClick={() => void handleToggleOwnedState(row.id, Boolean(matched))}
                                  title={
                                    row.isOwned
                                      ? "点击取消勾选（标记为未收录）"
                                      : matched && row.excludedAutoMatch
                                        ? "点击恢复自动匹配勾选"
                                        : "点击勾选为已拥有"
                                  }
                                  aria-label={`${row.title} ${row.isOwned ? "已收录" : "未收录"}`}
                                  className={`w-6 h-6 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${
                                    row.isOwned
                                      ? "bg-[#2557D6] border-[#2557D6] text-white hover:bg-[#1D46B3]"
                                      : "bg-white border-[#CBD5E1] hover:border-[#2557D6]"
                                  }`}
                                >
                                  {row.isOwned && (
                                    <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                                  )}
                                </button>
                              </td>

                              <td className="py-3.5 px-3 align-top font-mono text-xs font-semibold tabular-nums text-[#2557D6] whitespace-nowrap">
                                {row.volumeNumber}
                              </td>

                              <td className="py-3.5 px-3 align-top">
                                <div className="flex items-start gap-2.5">
                                  {matched && (
                                    <button
                                      type="button"
                                      onClick={() => onSelectVinyl(matched)}
                                      className="w-10 h-10 rounded-md overflow-hidden border border-[#E2E5EA] shrink-0 cursor-pointer"
                                    >
                                      <CoverImage
                                        src={matched.coverImage}
                                        alt={matched.title}
                                        title={matched.title}
                                        className="w-full h-full object-cover"
                                      />
                                    </button>
                                  )}
                                  <div className="min-w-0">
                                    {matched ? (
                                      <button
                                        type="button"
                                        onClick={() => onSelectVinyl(matched)}
                                        className="font-semibold text-[#111318] hover:text-[#2557D6] hover:underline text-left cursor-pointer"
                                      >
                                        {row.title}
                                      </button>
                                    ) : (
                                      <span className="font-semibold text-[#111318]">
                                        {row.title}
                                      </span>
                                    )}
                                    {row.isOwned ? (
                                      <p className="text-xs font-medium text-[#15803D] mt-0.5 tabular-nums">
                                        {row.isAutoMatched && matched
                                          ? `✓ 藏品架 · 已听 ${matched.playCount} 次`
                                          : "✓ 已手动标记拥有"}
                                      </p>
                                    ) : matched && row.excludedAutoMatch ? (
                                      <p className="text-xs text-[#8D95A5] mt-0.5">
                                        已手动取消勾选（点左侧方框可恢复）
                                      </p>
                                    ) : null}
                                  </div>
                                </div>
                              </td>

                              <td className="py-3.5 px-3 align-top font-mono text-xs tabular-nums text-[#5B6270] whitespace-nowrap">
                                {row.year || "—"}
                              </td>

                              <td className="py-3.5 px-3 align-top">
                                {row.subtitle && (
                                  <p className="text-xs font-medium text-[#111318]">
                                    {row.subtitle}
                                  </p>
                                )}
                                <p className="text-xs text-[#5B6270] mt-0.5 leading-relaxed">
                                  {row.highlights}
                                </p>
                              </td>

                              <td className="py-3.5 pl-3 pr-6 align-top text-right">
                                {confirmDeleteVolId === row.id ? (
                                  <div className="inline-flex flex-col items-end gap-1.5">
                                    <span className="text-[11px] font-medium text-[#991B1B]">
                                      移除此专辑？
                                    </span>
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteVolId(null)}
                                        className="min-h-[32px] px-2 py-1 rounded border border-[#E2E5EA] bg-white text-[11px] text-[#111318] cursor-pointer"
                                      >
                                        取消
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void handleRemoveVolume(row.id)}
                                        className="min-h-[32px] px-2 py-1 rounded bg-[#DC2626] text-white text-[11px] font-medium cursor-pointer"
                                      >
                                        移出表格
                                      </button>
                                      {matched && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleRemoveVolume(row.id, matched.id, true)
                                          }
                                          className="min-h-[32px] px-2 py-1 rounded bg-[#991B1B] text-white text-[11px] font-medium cursor-pointer"
                                        >
                                          并删唱片
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="inline-flex items-center justify-end gap-1.5">
                                    {matched ? (
                                      <button
                                        type="button"
                                        onClick={() => onSelectVinyl(matched)}
                                        className="min-h-[36px] px-3 py-1 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] text-xs font-medium text-[#111318] cursor-pointer whitespace-nowrap"
                                      >
                                        查看唱片
                                      </button>
                                    ) : !row.isOwned ? (
                                      <>
                                        <button
                                          type="button"
                                          disabled={row.inWishlist}
                                          onClick={() =>
                                            void onAddToWishlist({
                                              title: row.title,
                                              artist: "Various Artists",
                                              year: row.year,
                                              genre: activeProfile.eraAndStyle || "Compilation",
                                              label: activeProfile.curatorOrLabel,
                                              reason: `${activeProfile.seriesName} · ${row.highlights}`,
                                            })
                                          }
                                          className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                                            row.inWishlist
                                              ? "bg-[#F6F7F8] border-[#E2E5EA] text-[#5B6270] cursor-default"
                                              : "bg-white border-[#E2E5EA] hover:bg-[#F6F7F8] text-[#111318]"
                                          }`}
                                        >
                                          {row.inWishlist ? (
                                            <>
                                              <BookmarkCheck className="w-3.5 h-3.5 text-[#2557D6]" />
                                              <span>已想收</span>
                                            </>
                                          ) : (
                                            <>
                                              <Bookmark className="w-3.5 h-3.5" />
                                              <span>想收</span>
                                            </>
                                          )}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onOpenCaptureForAlbum({
                                              title: row.title,
                                              artist: "Various Artists",
                                              year: row.year,
                                              genre: activeProfile.eraAndStyle || "Electronic",
                                              isCompilation: true,
                                              seriesName: activeProfile.seriesName,
                                            })
                                          }
                                          className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] text-white text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                        >
                                          <Camera className="w-3.5 h-3.5" />
                                          <span>拍照</span>
                                        </button>
                                      </>
                                    ) : null}

                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (matched) {
                                          setConfirmDeleteVolId(row.id);
                                        } else {
                                          void handleRemoveVolume(row.id);
                                        }
                                      }}
                                      title="从系列表格移除此专辑"
                                      aria-label={`从系列表格移除 ${row.title}`}
                                      className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#8D95A5] hover:text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Stacked Table Rows */}
                  <ul className="md:hidden divide-y divide-[#E2E5EA]">
                    {visibleRows.map((row) => {
                      const matched = row.matchedVinyl;
                      return (
                        <li
                          key={row.id}
                          className={`p-4 space-y-2.5 ${
                            row.isOwned ? "bg-[#F9FAFB]" : "bg-white"
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <button
                              type="button"
                              onClick={() => void handleToggleOwnedState(row.id, Boolean(matched))}
                              aria-label={`${row.title} ${row.isOwned ? "已收录" : "未收录"}`}
                              className={`mt-0.5 w-6 h-6 rounded-md border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                                row.isOwned
                                  ? "bg-[#2557D6] border-[#2557D6] text-white"
                                  : "bg-white border-[#CBD5E1]"
                              }`}
                            >
                              {row.isOwned && (
                                <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                              )}
                            </button>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-baseline gap-2 flex-wrap">
                                <span className="font-mono text-xs font-semibold text-[#2557D6] tabular-nums">
                                  {row.volumeNumber}
                                </span>
                                <span className="font-mono text-xs text-[#5B6270] tabular-nums">
                                  {row.year}
                                </span>
                              </div>
                              {matched ? (
                                <button
                                  type="button"
                                  onClick={() => onSelectVinyl(matched)}
                                  className="text-sm font-semibold text-[#111318] hover:text-[#2557D6] text-left mt-0.5 cursor-pointer"
                                >
                                  {row.title}
                                </button>
                              ) : (
                                <p className="text-sm font-semibold text-[#111318] mt-0.5">
                                  {row.title}
                                </p>
                              )}
                              {row.subtitle && (
                                <p className="text-xs font-medium text-[#374151] mt-1">
                                  {row.subtitle}
                                </p>
                              )}
                              <p className="text-xs text-[#5B6270] mt-0.5 leading-relaxed">
                                {row.highlights}
                              </p>
                              {row.isOwned ? (
                                <p className="text-xs font-medium text-[#15803D] mt-1 tabular-nums">
                                  {row.isAutoMatched && matched
                                    ? `✓ 藏品架 · 已听 ${matched.playCount} 次`
                                    : "✓ 已手动标记拥有"}
                                </p>
                              ) : matched && row.excludedAutoMatch ? (
                                <p className="text-xs text-[#8D95A5] mt-1">
                                  已手动取消勾选（点左侧方框可恢复）
                                </p>
                              ) : null}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 pl-9 flex-wrap">
                            {!row.isOwned && (
                              <>
                                <button
                                  type="button"
                                  disabled={row.inWishlist}
                                  onClick={() =>
                                    void onAddToWishlist({
                                      title: row.title,
                                      artist: "Various Artists",
                                      year: row.year,
                                      genre: activeProfile.eraAndStyle || "Compilation",
                                      label: activeProfile.curatorOrLabel,
                                      reason: `${activeProfile.seriesName} · ${row.highlights}`,
                                    })
                                  }
                                  className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 ${
                                    row.inWishlist
                                      ? "bg-[#F6F7F8] border-[#E2E5EA] text-[#5B6270]"
                                      : "bg-white border-[#E2E5EA] text-[#111318]"
                                  }`}
                                >
                                  {row.inWishlist ? (
                                    <>
                                      <BookmarkCheck className="w-3.5 h-3.5 text-[#2557D6]" />
                                      <span>已想收</span>
                                    </>
                                  ) : (
                                    <>
                                      <Bookmark className="w-3.5 h-3.5" />
                                      <span>加入想收</span>
                                    </>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenCaptureForAlbum({
                                      title: row.title,
                                      artist: "Various Artists",
                                      year: row.year,
                                      genre: activeProfile.eraAndStyle || "Electronic",
                                      isCompilation: true,
                                      seriesName: activeProfile.seriesName,
                                    })
                                  }
                                  className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#2557D6] text-white text-xs font-medium inline-flex items-center gap-1.5"
                                >
                                  <Camera className="w-3.5 h-3.5" />
                                  <span>拍照收录</span>
                                </button>
                              </>
                            )}
                            {confirmDeleteVolId === row.id ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteVolId(null)}
                                  className="min-h-[36px] px-2.5 py-1 rounded border border-[#E2E5EA] bg-white text-xs"
                                >
                                  取消
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleRemoveVolume(row.id)}
                                  className="min-h-[36px] px-2.5 py-1 rounded bg-[#DC2626] text-white text-xs font-medium"
                                >
                                  移出表格
                                </button>
                                {matched && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleRemoveVolume(row.id, matched.id, true)
                                    }
                                    className="min-h-[36px] px-2.5 py-1 rounded bg-[#991B1B] text-white text-xs font-medium"
                                  >
                                    并删唱片
                                  </button>
                                )}
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  if (matched) {
                                    setConfirmDeleteVolId(row.id);
                                  } else {
                                    void handleRemoveVolume(row.id);
                                  }
                                }}
                                className="min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs text-[#8D95A5] hover:text-[#DC2626] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>移除</span>
                              </button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </div>
          </>
        ) : null}
      </div>
    );
  }

  // Mode A: Series Directory
  return (
    <div className="space-y-5">
      <input
        ref={coverUploadRef}
        type="file"
        accept="image/*"
        onChange={handleCoverUpload}
        className="hidden"
      />

      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[#E2E5EA]">
        <div>
          <h2 className="font-display text-xl md:text-2xl font-bold text-[#111318] tracking-tight">
            合辑系列与全卷收集表（Various Artists）
          </h2>
          <p className="mt-1 text-sm text-[#5B6270]">
            针对无固定单一作者的系列合辑黑胶，优先通过封面识别所属系列并生成全套收集表格
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full lg:w-auto">
          <button
            type="button"
            onClick={() => coverUploadRef.current?.click()}
            className="min-h-[44px] px-4 py-2 rounded-lg border border-[#2557D6] bg-white hover:bg-[#F6F7F8] text-[#2557D6] text-sm font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <ImagePlus className="w-4 h-4 shrink-0" />
            <span>传封面识系列</span>
          </button>

          <form onSubmit={handleLookupSubmit} className="flex items-center gap-2 flex-1">
            <input
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="输入合辑系列名生成表格..."
              className="flex-1 sm:w-56 min-h-[44px] px-3.5 py-2 rounded-lg border border-[#E2E5EA] bg-white text-sm text-[#111318] focus:outline-none focus:border-[#2557D6]"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 py-2 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] text-white text-sm font-medium whitespace-nowrap cursor-pointer"
            >
              生成表格
            </button>
          </form>
        </div>
      </div>

      {seriesDirectory.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#5B6270] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="在已收录合辑系列中筛选..."
              className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-lg border border-[#E2E5EA] bg-white text-sm text-[#111318] focus:outline-none focus:border-[#2557D6]"
            />
          </div>

          {uncachedDirectory.length > 0 && (
            <button
              type="button"
              disabled={Boolean(batchProgress)}
              onClick={() => void handleBatchCacheAll()}
              className="min-h-[44px] px-4 py-2 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] disabled:opacity-60 text-sm font-medium text-[#111318] inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
            >
              {batchProgress ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[#2557D6]" />
                  <span className="tabular-nums">
                    正在生成系列表格 ({batchProgress.done}/{batchProgress.total})
                  </span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4 text-[#2557D6]" />
                  <span className="tabular-nums">
                    一键离线生成全部系列表（{uncachedDirectory.length} 个）
                  </span>
                </>
              )}
            </button>
          )}
        </div>
      )}

      {filteredDirectory.length === 0 ? (
        <div className="py-14 text-center bg-white border border-[#E2E5EA] rounded-2xl px-4">
          <Layers className="w-10 h-10 text-[#8D95A5] mx-auto mb-3" />
          <p className="text-base font-semibold text-[#111318]">
            还没有 Various Artists 合辑系列记录
          </p>
          <p className="text-sm text-[#5B6270] mt-1 max-w-md mx-auto">
            点击上方「传封面识系列」上传任意合辑黑胶封面，或在输入系列名（如 Pacific Breeze、Late Night Tales）后即可生成全套收录表
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDirectory.map((entry) => {
            const hasCache = isSeriesProfileValid(entry.cached);
            const totalVols = hasCache ? entry.cached!.volumes.length : 0;
            const isConfirming = confirmDeleteDirKey === entry.key;
            const ownedIds = entry.ownedVinyls.map((v) => v.id);

            return (
              <div
                key={entry.key}
                className="bg-white border border-[#E2E5EA] hover:border-[#2557D6] rounded-2xl p-4 flex flex-col justify-between gap-3 transition-colors group"
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onSelectSeriesTarget({
                        seriesName:
                          entry.cached?.seriesName || entry.ownedVinyls[0]?.seriesName || "",
                        albumTitle: entry.sampleAlbumTitle || entry.seriesName,
                        coverImage: entry.covers[0],
                        vinylId: entry.sampleVinylId,
                      })
                    }
                    className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="w-14 h-14 rounded-xl overflow-hidden bg-[#EBEDF0] border border-[#E2E5EA] shrink-0">
                      <CoverImage
                        src={entry.covers[0]}
                        alt={entry.seriesName}
                        title={entry.seriesName}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display text-base font-semibold text-[#111318] group-hover:text-[#2557D6] truncate">
                        {entry.seriesName}
                      </h3>
                      <p className="text-xs text-[#5B6270] mt-1 tabular-nums truncate">
                        已收 {entry.ownedVinyls.length} 张 · 累计听 {entry.totalSpins} 次
                        {totalVols > 0 ? ` · 全系列 ${totalVols} 卷` : ""}
                      </p>
                      <p className="text-xs mt-0.5 truncate">
                        <span className={hasCache ? "text-[#15803D]" : "text-[#2557D6]"}>
                          {hasCache ? "已本地缓存表格" : "点击通过封面识别系列表"}
                        </span>
                        {entry.cached?.curatorOrLabel && (
                          <span className="text-[#8D95A5]">
                            {" · "}
                            {entry.cached.curatorOrLabel}
                          </span>
                        )}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDeleteDirKey((prev) =>
                          prev === entry.key ? null : entry.key
                        )
                      }
                      aria-label={`删除系列 ${entry.seriesName}`}
                      title="删除系列档案"
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-[#8D95A5] hover:text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSelectSeriesTarget({
                          seriesName:
                            entry.cached?.seriesName ||
                            entry.ownedVinyls[0]?.seriesName ||
                            "",
                          albumTitle: entry.sampleAlbumTitle || entry.seriesName,
                          coverImage: entry.covers[0],
                          vinylId: entry.sampleVinylId,
                        })
                      }
                      aria-label={`查看 ${entry.seriesName}`}
                      className="min-w-[32px] min-h-[40px] flex items-center justify-center text-[#8D95A5] group-hover:text-[#2557D6] cursor-pointer"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                {isConfirming && (
                  <div className="pt-2.5 border-t border-[#E2E5EA] flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs text-[#991B1B] font-medium">
                      移出系列档案？
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteDirKey(null)}
                        className="min-h-[34px] px-2.5 py-1 rounded-md border border-[#E2E5EA] bg-white text-xs text-[#111318] cursor-pointer"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteDirKey(null);
                          void onDeleteSeries(entry.key, entry.seriesName, ownedIds, false);
                        }}
                        className="min-h-[34px] px-2.5 py-1 rounded-md bg-[#DC2626] text-white text-xs font-medium cursor-pointer"
                      >
                        {ownedIds.length > 0 ? "仅移出档案" : "删除"}
                      </button>
                      {ownedIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteDirKey(null);
                            void onDeleteSeries(entry.key, entry.seriesName, ownedIds, true);
                          }}
                          className="min-h-[34px] px-2.5 py-1 rounded-md bg-[#991B1B] text-white text-xs font-medium cursor-pointer"
                        >
                          并删 {ownedIds.length} 张唱片
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
