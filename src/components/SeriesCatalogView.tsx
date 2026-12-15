import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bookmark,
  BookmarkCheck,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Columns3,
  Copy,
  Download,
  Grid2x2,
  ImagePlus,
  Layers,
  LayoutList,
  Link2,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { apiFetch, safeReadJsonResponse } from "../lib/apiClient";
import {
  createId,
  extractVolumeOrPartToken,
  isAlbumTitleMatch,
  isSeriesNameMatch,
  isVariousArtists,
  normalizeSeriesKey,
} from "../lib/db";
import { compressImageFile, convertDataUrlToSquareWebp } from "../lib/imageUtils";
import type {
  SeriesProfile,
  SeriesVolumeItem,
  VinylRecord,
  WishlistItem,
} from "../types/vinyl";
import { CoverImage } from "./CoverImage";
import { PosterExportModal } from "./PosterExportModal";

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
  hideTopHeading?: boolean;
}

type TableFilter = "all" | "owned" | "missing";
type SeriesSortBy = "title" | "addedAt" | "playCount";
type SeriesSortOrder = "asc" | "desc";
type SeriesDirectoryLayout = "single" | "grid2" | "grid3" | "grid4" | "list";
type SeriesDirectorySortMode = "owned_desc" | "spins_desc" | "name_asc" | "updated_desc";
type SeriesDirectoryPageSizeOption = 20 | 50 | 100 | 0;

const SERIES_LAYOUT_STORAGE_KEY = "groovelog_series_layout_v2";
const SERIES_PAGE_SIZE_STORAGE_KEY = "groovelog_series_page_size_v2";

function readInitialSeriesLayout(): SeriesDirectoryLayout {
  try {
    const saved = localStorage.getItem(SERIES_LAYOUT_STORAGE_KEY);
    if (
      saved === "single" ||
      saved === "grid2" ||
      saved === "grid3" ||
      saved === "grid4" ||
      saved === "list"
    ) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return "list";
}

function readInitialSeriesPageSize(): SeriesDirectoryPageSizeOption {
  try {
    const raw = localStorage.getItem(SERIES_PAGE_SIZE_STORAGE_KEY);
    if (raw !== null) {
      const saved = Number(raw);
      if (saved === 20 || saved === 50 || saved === 100 || saved === 0) {
        return saved;
      }
    }
  } catch {
    // Ignore storage errors
  }
  return 100;
}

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
  return extractVolumeOrPartToken(text);
}

function isVolumeMatch(
  vinyl: VinylRecord,
  vol: SeriesVolumeItem,
  seriesName: string
): boolean {
  if (vinyl.seriesName && !isSeriesNameMatch(vinyl.seriesName, seriesName)) {
    return false;
  }

  if (isAlbumTitleMatch(vinyl.title, vol.title)) return true;

  const vinylSeriesMatch =
    (vinyl.seriesName && isSeriesNameMatch(vinyl.seriesName, seriesName)) ||
    isAlbumTitleMatch(vinyl.title, seriesName);

  if (!vinylSeriesMatch) return false;

  const vToken = extractVolumeIndexToken(vinyl.title);
  const volToken =
    extractVolumeIndexToken(vol.volumeNumber) || extractVolumeIndexToken(vol.title);
  return Boolean(vToken && volToken && vToken === volToken);
}

export interface ReconciledSeriesRow {
  volume: SeriesVolumeItem;
  matchedVinyl?: VinylRecord;
  isAutoMatched: boolean;
  isOwned: boolean;
}

export function reconcileSeriesWithVinyls(
  profile: SeriesProfile,
  allVinyls: VinylRecord[]
): {
  profile: SeriesProfile;
  rows: ReconciledSeriesRow[];
  ownedCount: number;
  totalCount: number;
  seriesVinyls: VinylRecord[];
  addedVolumes: boolean;
} {
  const seriesVinyls = allVinyls.filter(
    (v) =>
      (v.seriesName && isSeriesNameMatch(v.seriesName, profile.seriesName)) ||
      ((!v.seriesName || isSeriesNameMatch(v.seriesName, profile.seriesName)) &&
        profile.volumes.some((vol) => isVolumeMatch(v, vol, profile.seriesName)))
  );

  const usedVinylIds = new Set<string>();
  const matchedByVolId = new Map<string, VinylRecord>();

  // Pass 1: exact title + volume/part token parity
  for (const vol of profile.volumes) {
    const volToken = extractVolumeIndexToken(vol.title) || extractVolumeIndexToken(vol.volumeNumber);
    const match = seriesVinyls.find((v) => {
      if (usedVinylIds.has(v.id)) return false;
      if (!isAlbumTitleMatch(v.title, vol.title)) return false;
      const vToken = extractVolumeIndexToken(v.title);
      return (vToken || null) === (volToken || null);
    });
    if (match) {
      usedVinylIds.add(match.id);
      matchedByVolId.set(vol.id, match);
    }
  }

  // Pass 2: title match where one side may omit the volume token
  for (const vol of profile.volumes) {
    if (matchedByVolId.has(vol.id)) continue;
    const match = seriesVinyls.find(
      (v) => !usedVinylIds.has(v.id) && isAlbumTitleMatch(v.title, vol.title)
    );
    if (match) {
      usedVinylIds.add(match.id);
      matchedByVolId.set(vol.id, match);
    }
  }

  // Pass 3: series match + explicit volume token fallback
  for (const vol of profile.volumes) {
    if (matchedByVolId.has(vol.id)) continue;
    const match = seriesVinyls.find(
      (v) => !usedVinylIds.has(v.id) && isVolumeMatch(v, vol, profile.seriesName)
    );
    if (match) {
      usedVinylIds.add(match.id);
      matchedByVolId.set(vol.id, match);
    }
  }

  // Reconcile any extra owned records in this series not returned by external search
  const unmatchedOwned = seriesVinyls.filter((v) => !usedVinylIds.has(v.id));
  const nextVolumes = [...profile.volumes];

  for (const v of unmatchedOwned) {
    const token = extractVolumeIndexToken(v.title);
    const newVol: SeriesVolumeItem = {
      id: createId("vol"),
      volumeNumber: token ? `Vol. ${token}` : `补充卷 ${nextVolumes.length + 1}`,
      title: v.title,
      year: v.year || "",
      subtitle: !isVariousArtists(v.artist) ? v.artist : v.label || "",
      highlights:
        v.notes ||
        [v.genre, v.label].filter(Boolean).join(" · ") ||
        "已根据本地实收唱片自动补全至系列清单",
      manualOwned: false,
      excludedAutoMatch: false,
    };
    nextVolumes.push(newVol);
    usedVinylIds.add(v.id);
    matchedByVolId.set(newVol.id, v);
  }

  const nextProfile: SeriesProfile =
    unmatchedOwned.length > 0
      ? {
          ...profile,
          volumes: nextVolumes,
          updatedAt: Date.now(),
        }
      : profile;

  const rows: ReconciledSeriesRow[] = nextVolumes.map((volume) => {
    const matchedVinyl = matchedByVolId.get(volume.id);
    const isAutoMatched = Boolean(matchedVinyl && !volume.excludedAutoMatch);
    const isOwned = Boolean(isAutoMatched || volume.manualOwned);
    return {
      volume,
      matchedVinyl,
      isAutoMatched,
      isOwned,
    };
  });

  const ownedCount = rows.filter((r) => r.isOwned).length;
  return {
    profile: nextProfile,
    rows,
    ownedCount,
    totalCount: rows.length,
    seriesVinyls,
    addedVolumes: unmatchedOwned.length > 0,
  };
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
  hideTopHeading = false,
}: SeriesCatalogViewProps) {
  const [searchInput, setSearchInput] = useState("");
  const [lookupInput, setLookupInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [tableFilter, setTableFilter] = useState<TableFilter>("all");
  const [sortBy, setSortBy] = useState<SeriesSortBy>("title");
  const [sortOrder, setSortOrder] = useState<SeriesSortOrder>("asc");
  const [directoryLayout, setDirectoryLayout] = useState<SeriesDirectoryLayout>(
    readInitialSeriesLayout
  );
  const [directoryPageSize, setDirectoryPageSize] = useState<SeriesDirectoryPageSizeOption>(
    readInitialSeriesPageSize
  );
  const [directoryCurrentPage, setDirectoryCurrentPage] = useState(1);
  const [directorySortMode, setDirectorySortMode] =
    useState<SeriesDirectorySortMode>("owned_desc");
  const [isPosterModalOpen, setIsPosterModalOpen] = useState(false);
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
  const [isLinkingShelf, setIsLinkingShelf] = useState(false);
  const [shelfLinkSearch, setShelfLinkSearch] = useState("");
  const [isEditingTotalVols, setIsEditingTotalVols] = useState(false);
  const [totalVolsDraft, setTotalVolsDraft] = useState("");
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [seriesNameDraft, setSeriesNameDraft] = useState("");
  const [curatorDraft, setCuratorDraft] = useState("");
  const [eraStyleDraft, setEraStyleDraft] = useState("");
  const [overviewDraft, setOverviewDraft] = useState("");
  const [profileEditError, setProfileEditError] = useState<string | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [coverImageDraft, setCoverImageDraft] = useState("");
  const [coverFeedback, setCoverFeedback] = useState<string | null>(null);
  const [isProcessingCover, setIsProcessingCover] = useState(false);

  const coverUploadRef = useRef<HTMLInputElement>(null);
  const seriesEditCoverUploadRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(SERIES_LAYOUT_STORAGE_KEY, directoryLayout);
    } catch {
      // Ignore storage errors
    }
  }, [directoryLayout]);

  useEffect(() => {
    try {
      localStorage.setItem(SERIES_PAGE_SIZE_STORAGE_KEY, String(directoryPageSize));
    } catch {
      // Ignore storage errors
    }
  }, [directoryPageSize]);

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
          isSeriesNameMatch(s.seriesName, nameCandidate) ||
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

  // Group vinyls & cached series into a unified directory using reconciled counts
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
      reconciledOwnedCount: number;
      reconciledTotalCount: number;
      updatedAt: number;
    }

    const map = new Map<string, DirectoryEntry>();

    for (const s of cachedSeries) {
      const reconciled = reconcileSeriesWithVinyls(s, vinyls);
      const ownedCovers = reconciled.seriesVinyls
        .map((v) => v.coverImage)
        .filter((c): c is string => Boolean(c))
        .slice(0, 3);
      const totalSpins = reconciled.seriesVinyls.reduce(
        (acc, v) => acc + (v.playCount || 0),
        0
      );
      const latestVinylTs = reconciled.seriesVinyls.reduce(
        (acc, v) => Math.max(acc, v.createdAt || 0),
        0
      );
      const resolvedTotal =
        s.customTotalVolumes && s.customTotalVolumes > 0
          ? Math.floor(s.customTotalVolumes)
          : reconciled.totalCount;
      map.set(s.seriesKey, {
        key: s.seriesKey,
        seriesName: s.seriesName,
        sampleAlbumTitle: reconciled.seriesVinyls[0]?.title || s.volumes[0]?.title,
        sampleVinylId: reconciled.seriesVinyls[0]?.id,
        ownedVinyls: reconciled.seriesVinyls,
        totalSpins,
        covers: ownedCovers,
        cached: s,
        reconciledOwnedCount: reconciled.ownedCount,
        reconciledTotalCount: resolvedTotal,
        updatedAt: Math.max(s.updatedAt || 0, latestVinylTs),
      });
    }

    const assignedVinylIds = new Set<string>();
    for (const entry of map.values()) {
      for (const v of entry.ownedVinyls) {
        assignedVinylIds.add(v.id);
      }
    }

    for (const v of compilationVinyls) {
      if (assignedVinylIds.has(v.id)) continue;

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
        existing.updatedAt = Math.max(existing.updatedAt, v.createdAt || 0);
        if (v.coverImage && existing.covers.length < 3) {
          existing.covers.push(v.coverImage);
        }
        existing.reconciledOwnedCount = existing.ownedVinyls.length;
        if (existing.cached) {
          const customTotal =
            existing.cached.customTotalVolumes && existing.cached.customTotalVolumes > 0
              ? Math.floor(existing.cached.customTotalVolumes)
              : 0;
          existing.reconciledTotalCount =
            customTotal > 0
              ? customTotal
              : Math.max(existing.reconciledTotalCount, existing.ownedVinyls.length);
        }
      } else {
        const customTotal =
          matchedCached?.customTotalVolumes && matchedCached.customTotalVolumes > 0
            ? Math.floor(matchedCached.customTotalVolumes)
            : 0;
        map.set(key, {
          key,
          seriesName: resolvedName,
          sampleAlbumTitle: v.title,
          sampleVinylId: v.id,
          ownedVinyls: [v],
          totalSpins: v.playCount || 0,
          covers: v.coverImage ? [v.coverImage] : [],
          cached: matchedCached,
          reconciledOwnedCount: 1,
          reconciledTotalCount:
            customTotal > 0
              ? customTotal
              : matchedCached
              ? matchedCached.volumes.length
              : 0,
          updatedAt: Math.max(v.createdAt || 0, matchedCached?.updatedAt || 0),
        });
      }
    }

    return Array.from(map.values())
      .filter((entry) => entry.cached || !hiddenSeriesKeys.includes(entry.key))
      .sort(
        (a, b) =>
          b.reconciledOwnedCount - a.reconciledOwnedCount ||
          b.totalSpins - a.totalSpins
      );
  }, [vinyls, compilationVinyls, cachedSeries, hiddenSeriesKeys]);

  const filteredDirectory = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    const filtered = !q
      ? seriesDirectory
      : seriesDirectory.filter(
          (item) =>
            item.seriesName.toLowerCase().includes(q) ||
            (item.sampleAlbumTitle || "").toLowerCase().includes(q) ||
            (item.cached?.curatorOrLabel || "").toLowerCase().includes(q) ||
            (item.cached?.eraAndStyle || "").toLowerCase().includes(q)
        );

    return [...filtered].sort((a, b) => {
      if (directorySortMode === "spins_desc") {
        return b.totalSpins - a.totalSpins || b.reconciledOwnedCount - a.reconciledOwnedCount;
      }
      if (directorySortMode === "name_asc") {
        return a.seriesName.localeCompare(b.seriesName, undefined, {
          numeric: true,
          sensitivity: "base",
        });
      }
      if (directorySortMode === "updated_desc") {
        return b.updatedAt - a.updatedAt || b.reconciledOwnedCount - a.reconciledOwnedCount;
      }
      return b.reconciledOwnedCount - a.reconciledOwnedCount || b.totalSpins - a.totalSpins;
    });
  }, [seriesDirectory, searchInput, directorySortMode]);

  const uncachedDirectory = useMemo(
    () => seriesDirectory.filter((entry) => !isSeriesProfileValid(entry.cached)),
    [seriesDirectory]
  );

  useEffect(() => {
    setDirectoryCurrentPage(1);
  }, [searchInput, directorySortMode, directoryPageSize]);

  const totalDirectoryPages = useMemo(() => {
    if (directoryPageSize === 0 || filteredDirectory.length === 0) return 1;
    return Math.max(1, Math.ceil(filteredDirectory.length / directoryPageSize));
  }, [filteredDirectory.length, directoryPageSize]);

  const safeDirectoryPage = Math.min(directoryCurrentPage, totalDirectoryPages);

  useEffect(() => {
    if (directoryCurrentPage > totalDirectoryPages) {
      setDirectoryCurrentPage(totalDirectoryPages);
    }
  }, [directoryCurrentPage, totalDirectoryPages]);

  const pagedDirectory = useMemo(() => {
    if (directoryPageSize === 0) return filteredDirectory;
    const start = (safeDirectoryPage - 1) * directoryPageSize;
    return filteredDirectory.slice(start, start + directoryPageSize);
  }, [filteredDirectory, directoryPageSize, safeDirectoryPage]);

  const dirRangeStart =
    filteredDirectory.length === 0
      ? 0
      : directoryPageSize === 0
        ? 1
        : (safeDirectoryPage - 1) * directoryPageSize + 1;
  const dirRangeEnd =
    filteredDirectory.length === 0
      ? 0
      : directoryPageSize === 0
        ? filteredDirectory.length
        : Math.min(safeDirectoryPage * directoryPageSize, filteredDirectory.length);

  function handleDirectoryPageChange(nextPage: number) {
    const clamped = Math.max(1, Math.min(totalDirectoryPages, nextPage));
    setDirectoryCurrentPage(clamped);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const rawCachedSeries = useMemo(
    () => findCachedSeries(selectedSeriesTarget),
    [cachedSeries, selectedSeriesTarget]
  );

  const activeProfile = isSeriesProfileValid(rawCachedSeries)
    ? rawCachedSeries
    : undefined;

  // Find a representative cover image for the active target
  const activeCoverImage = useMemo(() => {
    if (activeProfile?.coverImage) return activeProfile.coverImage;
    if (selectedSeriesTarget?.coverImage) return selectedSeriesTarget.coverImage;
    if (activeProfile) {
      const owned = vinyls.find(
        (v) =>
          v.coverImage &&
          ((v.seriesName && isSeriesNameMatch(v.seriesName, activeProfile.seriesName)) ||
            activeProfile.volumes.some((vol) =>
              isVolumeMatch(v, vol, activeProfile.seriesName)
            ))
      );
      if (owned?.coverImage) return owned.coverImage;
    }
    return "";
  }, [selectedSeriesTarget, activeProfile, vinyls]);

  useEffect(() => {
    setTableFilter("all");
    setSortBy("title");
    setSortOrder("asc");
    setFetchError(null);
    setIsAddingVol(false);
    setIsLinkingShelf(false);
    setShelfLinkSearch("");
    setCopyVolKey("");
    setIsEditingTotalVols(false);
    setTotalVolsDraft("");
    setIsEditingProfile(false);
    setProfileEditError(null);
    setCoverFeedback(null);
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

  // Automatically reconcile cached series volumes when local shelf has more owned records
  // than the cached volume list (e.g. external AI search returned 5 vols while user owns 7).
  const activeReconciled = useMemo(() => {
    if (!activeProfile) return null;
    return reconcileSeriesWithVinyls(activeProfile, vinyls);
  }, [activeProfile, vinyls]);

  useEffect(() => {
    if (!activeReconciled || !activeReconciled.addedVolumes) return;
    void onSaveSeriesProfile(activeReconciled.profile);
  }, [activeReconciled, onSaveSeriesProfile]);

  async function fetchSeriesProfile(
    target: SeriesTarget,
    forceRefresh = false
  ) {
    setIsLoading(true);
    setFetchError(null);
    try {
      const candidateSeriesName = target.seriesName.trim();
      const relatedVinyls = vinyls.filter((v) => {
        if (target.vinylId && v.id === target.vinylId) return true;
        if (
          candidateSeriesName &&
          v.seriesName &&
          isSeriesNameMatch(v.seriesName, candidateSeriesName)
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

      const payload = await safeReadJsonResponse<any>(
        res,
        "识别系列封面与生成收录表失败，请重试。"
      );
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

      const baseProfile: SeriesProfile = {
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
        customTotalVolumes:
          forceRefresh && rawCachedSeries ? rawCachedSeries.customTotalVolumes : undefined,
        coverImage:
          forceRefresh && rawCachedSeries ? rawCachedSeries.coverImage : undefined,
        updatedAt: Date.now(),
      };

      const profile = reconcileSeriesWithVinyls(baseProfile, vinyls).profile;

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
          const payload = await safeReadJsonResponse<any>(res);
          const resolvedName = String(
            payload.seriesName || entry.seriesName
          ).trim();
          const baseProfile: SeriesProfile = {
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
          const profile = reconcileSeriesWithVinyls(baseProfile, vinyls).profile;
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

  // Enrich volumes with 1-to-1 reconciled local shelf matching, preserving shelf title edits (e.g. "7010 ...")
  const tableRows = useMemo(() => {
    if (!activeProfile || !activeReconciled) return [];
    return activeReconciled.rows.map((r) => {
      const displayTitle = r.matchedVinyl?.title?.trim() || r.volume.title;
      const inWishlist = wishlist.some(
        (w) =>
          isAlbumTitleMatch(w.title, r.volume.title) ||
          isAlbumTitleMatch(w.title, displayTitle)
      );
      return {
        ...r.volume,
        displayTitle,
        matchedVinyl: r.matchedVinyl,
        isAutoMatched: r.isAutoMatched,
        isOwned: r.isOwned,
        inWishlist,
      };
    });
  }, [activeProfile, activeReconciled, wishlist]);

  const unlinkedShelfCandidates = useMemo(() => {
    if (!activeProfile || !activeReconciled) return [];
    const linkedIds = new Set(activeReconciled.seriesVinyls.map((v) => v.id));
    const q = shelfLinkSearch.trim().toLowerCase();
    const curatorLower = (activeProfile.curatorOrLabel || "").toLowerCase();
    return vinyls
      .filter((v) => !linkedIds.has(v.id))
      .filter((v) => {
        if (!q) return true;
        return (
          v.title.toLowerCase().includes(q) ||
          v.artist.toLowerCase().includes(q) ||
          (v.label || "").toLowerCase().includes(q) ||
          (v.seriesName || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aLabelBoost =
          curatorLower && a.label && curatorLower.includes(a.label.toLowerCase()) ? 1 : 0;
        const bLabelBoost =
          curatorLower && b.label && curatorLower.includes(b.label.toLowerCase()) ? 1 : 0;
        if (aLabelBoost !== bLabelBoost) return bLabelBoost - aLabelBoost;
        return b.createdAt - a.createdAt;
      });
  }, [activeProfile, activeReconciled, vinyls, shelfLinkSearch]);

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
  const displayTotalCount =
    activeProfile?.customTotalVolumes && activeProfile.customTotalVolumes > 0
      ? Math.floor(activeProfile.customTotalVolumes)
      : totalCount;
  const progressPercent =
    displayTotalCount > 0
      ? Math.min(100, Math.round((ownedCount / displayTotalCount) * 100))
      : 0;

  async function handleSaveTotalVolumes(e: FormEvent) {
    e.preventDefault();
    if (!activeProfile) return;
    const parsed = Math.floor(Number(totalVolsDraft.trim()));
    if (!Number.isFinite(parsed) || parsed < 1) return;
    await onSaveSeriesProfile({
      ...activeProfile,
      customTotalVolumes: Math.min(9999, parsed),
      updatedAt: Date.now(),
    });
    setIsEditingTotalVols(false);
  }

  async function handleResetTotalVolumes() {
    if (!activeProfile) return;
    const { customTotalVolumes: _removed, ...rest } = activeProfile;
    await onSaveSeriesProfile({
      ...rest,
      updatedAt: Date.now(),
    });
    setIsEditingTotalVols(false);
    setTotalVolsDraft("");
  }

  function openEditSeriesForm(profile: SeriesProfile) {
    setProfileEditError(null);
    setCoverFeedback(null);
    setCoverImageDraft(profile.coverImage || "");
    setSeriesNameDraft(profile.seriesName);
    setCuratorDraft(profile.curatorOrLabel || "");
    setEraStyleDraft(profile.eraAndStyle || "");
    setOverviewDraft((profile.overview || []).join("\n\n"));
    setIsEditingProfile(true);
  }

  async function handleUploadSeriesCover(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setIsProcessingCover(true);
    setCoverFeedback(null);
    try {
      const compressed = await compressImageFile(file);
      const webpCover = await convertDataUrlToSquareWebp(compressed.dataUrl, 800, 0.84);
      setCoverImageDraft(webpCover);
      setCoverFeedback("已载入新主图（800×800 WebP），点击底部「保存系列档案」即可生效");
    } catch (err) {
      setCoverFeedback(
        err instanceof Error ? err.message : "图片处理失败，请更换一张照片。"
      );
    } finally {
      setIsProcessingCover(false);
    }
  }

  async function handleSaveSeriesProfileEdit(e: FormEvent) {
    e.preventDefault();
    if (!activeProfile) return;
    const cleanedName = seriesNameDraft.trim();
    if (!cleanedName) {
      setProfileEditError("请填写系列名称。");
      return;
    }
    const cleanedOverview = overviewDraft
      .split(/\r?\n+/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (cleanedOverview.length === 0) {
      setProfileEditError("请至少保留一段系列企划背景与封面特征描述。");
      return;
    }

    setProfileEditError(null);
    setIsSavingProfile(true);
    try {
      const updatedProfile: SeriesProfile = {
        ...activeProfile,
        seriesName: cleanedName,
        curatorOrLabel: curatorDraft.trim(),
        eraAndStyle: eraStyleDraft.trim(),
        coverImage: coverImageDraft || undefined,
        overview: cleanedOverview,
        updatedAt: Date.now(),
      };
      await onSaveSeriesProfile(updatedProfile);
      setIsEditingProfile(false);
      setCoverFeedback(null);
      if (selectedSeriesTarget && cleanedName !== selectedSeriesTarget.seriesName) {
        onSelectSeriesTarget({
          ...selectedSeriesTarget,
          seriesName: cleanedName,
        });
      }
    } catch (err) {
      setProfileEditError(
        err instanceof Error ? err.message : "保存系列资料失败，请重试。"
      );
    } finally {
      setIsSavingProfile(false);
    }
  }

  const visibleRows = useMemo(() => {
    const filtered =
      tableFilter === "owned"
        ? tableRows.filter((r) => r.isOwned)
        : tableFilter === "missing"
          ? tableRows.filter((r) => !r.isOwned)
          : tableRows;

    const dir = sortOrder === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortBy === "addedAt") {
        const aTime = a.matchedVinyl?.createdAt;
        const bTime = b.matchedVinyl?.createdAt;
        if (aTime !== undefined && bTime !== undefined && aTime !== bTime) {
          return (aTime - bTime) * dir;
        }
        if (aTime !== undefined && bTime === undefined) return -1;
        if (aTime === undefined && bTime !== undefined) return 1;
      } else if (sortBy === "playCount") {
        const aPlays = a.matchedVinyl ? a.matchedVinyl.playCount || 0 : undefined;
        const bPlays = b.matchedVinyl ? b.matchedVinyl.playCount || 0 : undefined;
        if (aPlays !== undefined && bPlays !== undefined && aPlays !== bPlays) {
          return (aPlays - bPlays) * dir;
        }
        if (aPlays !== undefined && bPlays === undefined) return -1;
        if (aPlays === undefined && bPlays !== undefined) return 1;
      }
      return (
        a.displayTitle.localeCompare(b.displayTitle, undefined, {
          numeric: true,
          sensitivity: "base",
        }) * dir
      );
    });
  }, [tableRows, tableFilter, sortBy, sortOrder]);

  // Mode B: Series Detail & Collection Table
  if (selectedSeriesTarget) {
    const displayTargetLabel =
      selectedSeriesTarget.seriesName ||
      selectedSeriesTarget.albumTitle ||
      "上传封面合辑";

    const activeRelatedVinylIds = activeReconciled
      ? activeReconciled.seriesVinyls.map((v) => v.id)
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
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (isEditingProfile) {
                      setIsEditingProfile(false);
                      setProfileEditError(null);
                    } else {
                      openEditSeriesForm(activeProfile);
                    }
                  }}
                  className={`min-h-[44px] px-3.5 py-2 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                    isEditingProfile
                      ? "border-[#2557D6] bg-[#EEF4FF] text-[#2557D6]"
                      : "border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] text-[#111318]"
                  }`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>{isEditingProfile ? "收起编辑" : "编辑系列"}</span>
                </button>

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
              </>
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
            {isEditingProfile && (
              <form
                onSubmit={(e) => void handleSaveSeriesProfileEdit(e)}
                className="bg-white border border-[#2557D6] rounded-2xl p-5 md:p-6 space-y-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base md:text-lg font-semibold text-[#111318]">
                      编辑合辑系列资料
                    </h3>
                    <p className="text-xs text-[#5B6270] mt-0.5">
                      修改后仅保存在本机数据库，不会影响下方全卷对照表与收录状态
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingProfile(false);
                      setProfileEditError(null);
                    }}
                    aria-label="关闭系列编辑表单"
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#5B6270] hover:text-[#111318] hover:bg-[#F6F7F8] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {profileEditError && (
                  <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{profileEditError}</span>
                  </div>
                )}

                {/* Editable Series Cover Image */}
                <div className="p-3.5 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] flex items-start gap-3.5">
                  <div className="w-24 h-24 shrink-0 rounded-xl overflow-hidden border border-[#E2E5EA] bg-[#EBEDF0]">
                    <CoverImage
                      src={coverImageDraft}
                      alt={`${seriesNameDraft || activeProfile.seriesName} 主图预览`}
                      title={seriesNameDraft || activeProfile.seriesName}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <p className="text-xs font-semibold text-[#111318]">系列档案主图</p>
                    <input
                      ref={seriesEditCoverUploadRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleUploadSeriesCover(e)}
                      className="hidden"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={isProcessingCover}
                        onClick={() => seriesEditCoverUploadRef.current?.click()}
                        className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] disabled:opacity-50 text-xs font-medium text-[#111318] inline-flex items-center gap-1 cursor-pointer"
                      >
                        {isProcessingCover ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2557D6]" />
                        ) : (
                          <ImagePlus className="w-3.5 h-3.5" />
                        )}
                        <span>上传替换主图</span>
                      </button>
                      {coverImageDraft && (
                        <button
                          type="button"
                          onClick={() => {
                            setCoverImageDraft("");
                            setCoverFeedback("已清空主图预览，保存后生效");
                          }}
                          className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-xs font-medium text-[#DC2626] cursor-pointer"
                        >
                          移除主图
                        </button>
                      )}
                    </div>
                    {coverFeedback ? (
                      <p className="text-[11px] text-[#2557D6] leading-relaxed">{coverFeedback}</p>
                    ) : (
                      <p className="text-[11px] text-[#8D95A5] leading-relaxed">
                        未单独设置主图时，列表与详情页将自动使用已关联的合辑唱片封面
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#111318] mb-1">
                    系列名称 *
                  </label>
                  <input
                    type="text"
                    value={seriesNameDraft}
                    onChange={(e) => setSeriesNameDraft(e.target.value)}
                    placeholder="例如 Studio One Soul / Café del Mar"
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E5EA] bg-[#F6F7F8] focus:bg-white text-sm text-[#111318] focus:outline-none focus:border-[#2557D6]"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[#111318] mb-1">
                      发行厂牌 / 策划方
                    </label>
                    <input
                      type="text"
                      value={curatorDraft}
                      onChange={(e) => setCuratorDraft(e.target.value)}
                      placeholder="例如 Soul Jazz Records"
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E5EA] bg-[#F6F7F8] focus:bg-white text-sm text-[#111318] focus:outline-none focus:border-[#2557D6]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#111318] mb-1">
                      年代与风格定位
                    </label>
                    <input
                      type="text"
                      value={eraStyleDraft}
                      onChange={(e) => setEraStyleDraft(e.target.value)}
                      placeholder="例如 1970s–1980s · Reggae / Dub / Soul"
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E5EA] bg-[#F6F7F8] focus:bg-white text-sm text-[#111318] focus:outline-none focus:border-[#2557D6]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#111318] mb-1">
                    系列企划背景与封面特征 *（每换行一次即为一个展示段落）
                  </label>
                  <textarea
                    rows={5}
                    value={overviewDraft}
                    onChange={(e) => setOverviewDraft(e.target.value)}
                    placeholder="填写合辑系列的策划历史、选曲理念与经典装帧特色..."
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E2E5EA] bg-[#F6F7F8] focus:bg-white text-sm text-[#111318] leading-relaxed focus:outline-none focus:border-[#2557D6]"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E5EA]">
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingProfile(false);
                      setProfileEditError(null);
                    }}
                    className="min-h-[40px] px-4 py-2 rounded-xl border border-[#E2E5EA] bg-white hover:bg-[#F6F7F8] text-xs font-medium text-[#5B6270] cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingProfile}
                    className="min-h-[40px] px-5 py-2 rounded-xl bg-[#2557D6] hover:bg-[#1D46B3] disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {isSavingProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>保存系列档案</span>
                  </button>
                </div>
              </form>
            )}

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

              <div className="w-full lg:w-80 shrink-0 p-4 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[#5B6270] shrink-0">
                    全系列集齐进度
                  </span>
                  <div className="font-mono font-semibold tabular-nums text-[#111318] flex items-center gap-1 min-w-0">
                    <span>已收录 {ownedCount} /</span>
                    <button
                      type="button"
                      onClick={() => {
                        setTotalVolsDraft(String(displayTotalCount));
                        setIsEditingTotalVols((prev) => !prev);
                      }}
                      title="点击修改系列总卷数"
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-[#E2E5EA] bg-white hover:border-[#2557D6] text-[#2557D6] transition-colors cursor-pointer"
                    >
                      <span>{displayTotalCount}</span>
                      <Pencil className="w-3 h-3 shrink-0" />
                    </button>
                    <span>卷（{progressPercent}%）</span>
                  </div>
                </div>

                {isEditingTotalVols && (
                  <form
                    onSubmit={(e) => void handleSaveTotalVolumes(e)}
                    className="flex items-center gap-1.5 pt-0.5"
                  >
                    <input
                      type="number"
                      min={1}
                      max={9999}
                      inputMode="numeric"
                      value={totalVolsDraft}
                      onChange={(e) => setTotalVolsDraft(e.target.value)}
                      placeholder="总卷数"
                      aria-label="修改系列总卷数"
                      className="w-20 min-h-[34px] px-2.5 py-1 rounded-lg border border-[#E2E5EA] bg-white text-xs font-mono tabular-nums text-[#111318] focus:outline-none focus:border-[#2557D6]"
                    />
                    <button
                      type="submit"
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] text-white text-xs font-medium cursor-pointer shrink-0"
                    >
                      确定
                    </button>
                    {activeProfile.customTotalVolumes ? (
                      <button
                        type="button"
                        onClick={() => void handleResetTotalVolumes()}
                        className="min-h-[34px] px-2 py-1 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] text-[11px] font-medium text-[#5B6270] cursor-pointer shrink-0"
                      >
                        自动({totalCount})
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setIsEditingTotalVols(false)}
                      aria-label="取消修改总卷数"
                      className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-[#8D95A5] hover:text-[#111318] cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </form>
                )}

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
                      onClick={() => {
                        setIsLinkingShelf((v) => !v);
                        setIsAddingVol(false);
                      }}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#F6F7F8] text-xs font-medium text-[#111318] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Link2 className="w-3.5 h-3.5 text-[#2557D6]" />
                      <span>{isLinkingShelf ? "收起关联" : "从藏品架关联"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingVol((v) => !v);
                        setIsLinkingShelf(false);
                      }}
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

                {/* Sort Controls (single row on both mobile and desktop) */}
                <div className="flex items-center justify-between gap-2 flex-nowrap">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs text-[#5B6270] shrink-0 hidden sm:inline">
                      排序：
                    </span>
                    <div className="flex items-center gap-0.5 sm:gap-1 p-1 bg-[#EBEDF0] rounded-lg min-w-0">
                      {(
                        [
                          { key: "title", label: "名称字母" },
                          { key: "addedAt", label: "加入时间" },
                          { key: "playCount", label: "听歌次数" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => {
                            if (sortBy === opt.key) {
                              setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"));
                            } else {
                              setSortBy(opt.key);
                              setSortOrder(opt.key === "title" ? "asc" : "desc");
                            }
                          }}
                          className={`min-h-[32px] px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                            sortBy === opt.key
                              ? "bg-white text-[#111318] shadow-xs"
                              : "text-[#5B6270]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"))
                    }
                    aria-label={
                      sortOrder === "asc" ? "当前升序，点击切换为降序" : "当前降序，点击切换为升序"
                    }
                    className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#F6F7F8] text-[11px] sm:text-xs font-medium text-[#111318] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {sortOrder === "asc" ? (
                      <>
                        <ArrowUp className="w-3.5 h-3.5 text-[#2557D6]" />
                        <span>升序</span>
                      </>
                    ) : (
                      <>
                        <ArrowDown className="w-3.5 h-3.5 text-[#2557D6]" />
                        <span>降序</span>
                      </>
                    )}
                  </button>
                </div>

                {isLinkingShelf && (
                  <div className="mt-1 p-4 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-semibold text-[#111318] inline-flex items-center gap-1.5">
                          <Link2 className="w-3.5 h-3.5 text-[#2557D6]" />
                          <span>将藏品架上的其他唱片归入「{activeProfile.seriesName}」</span>
                        </span>
                        <p className="text-[11px] text-[#5B6270] mt-0.5">
                          若某张同系列唱片标注为个人作曲家或未填系列名，可点击「归入本系列」自动纳入统计与清单
                        </p>
                      </div>
                      <input
                        type="search"
                        value={shelfLinkSearch}
                        onChange={(e) => setShelfLinkSearch(e.target.value)}
                        placeholder="搜索唱片名、艺人或厂牌..."
                        className="w-full sm:w-56 min-h-[36px] px-3 py-1 rounded-lg border border-[#E2E5EA] bg-white text-xs text-[#111318]"
                      />
                    </div>

                    {unlinkedShelfCandidates.length === 0 ? (
                      <p className="text-xs text-[#5B6270] py-2">
                        没有找到更多可关联的本地唱片。
                      </p>
                    ) : (
                      <ul className="max-h-60 overflow-y-auto divide-y divide-[#E2E5EA] rounded-lg border border-[#E2E5EA] bg-white">
                        {unlinkedShelfCandidates.slice(0, 20).map((cand) => (
                          <li
                            key={cand.id}
                            className="px-3 py-2 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-9 h-9 rounded-md overflow-hidden border border-[#E2E5EA] shrink-0">
                                <CoverImage
                                  src={cand.coverImage}
                                  alt={cand.title}
                                  title={cand.title}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[#111318] truncate">
                                  {cand.title}
                                </p>
                                <p className="text-[11px] text-[#5B6270] truncate">
                                  {[cand.artist, cand.label, cand.year].filter(Boolean).join(" · ")}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                void onLinkVinylToSeries(cand.id, activeProfile.seriesName)
                              }
                              className="min-h-[32px] px-2.5 py-1 rounded-md bg-[#2557D6] hover:bg-[#1D46B3] text-white text-xs font-medium shrink-0 cursor-pointer"
                            >
                              归入本系列
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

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
                <ul className="divide-y divide-[#E2E5EA]">
                  {visibleRows.map((row) => {
                    const matched = row.matchedVinyl;
                    const artistLabel =
                      row.subtitle ||
                      (matched && !isVariousArtists(matched.artist) ? matched.artist : "");
                    const descParts = [artistLabel, row.highlights]
                      .filter(Boolean)
                      .filter((val, idx, arr) => arr.indexOf(val) === idx)
                      .join(" · ");

                    return (
                      <li
                        key={row.id}
                        className={`px-4 py-3 md:px-6 transition-colors ${
                          row.isOwned
                            ? "bg-[#F9FAFB]"
                            : "bg-white hover:bg-[#F6F7F8]/60"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              void handleToggleOwnedState(row.id, Boolean(matched))
                            }
                            title={
                              row.isOwned
                                ? "点击取消勾选（标记为未收录）"
                                : matched && row.excludedAutoMatch
                                  ? "点击恢复自动匹配勾选"
                                  : "点击勾选为已拥有"
                            }
                            aria-label={`${row.displayTitle} ${row.isOwned ? "已收录" : "未收录"}`}
                            className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                              row.isOwned
                                ? "bg-[#2557D6] border-[#2557D6] text-white hover:bg-[#1D46B3]"
                                : "bg-white border-[#CBD5E1] hover:border-[#2557D6]"
                            }`}
                          >
                            {row.isOwned && (
                              <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                            )}
                          </button>

                          {matched ? (
                            <button
                              type="button"
                              onClick={() => onSelectVinyl(matched)}
                              className="w-10 h-10 rounded-md overflow-hidden border border-[#E2E5EA] shrink-0 cursor-pointer"
                            >
                              <CoverImage
                                src={matched.coverImage}
                                alt={row.displayTitle}
                                compact
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ) : (
                            <div className="w-10 h-10 rounded-md overflow-hidden border border-[#E2E5EA] shrink-0">
                              <CoverImage
                                src={undefined}
                                alt={row.displayTitle}
                                compact
                                className="w-full h-full"
                              />
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            {/* Line 1: Single-line Title + Right-aligned Actions / Remove */}
                            <div className="flex items-center justify-between gap-2 min-w-0">
                              <div className="min-w-0 flex-1">
                                {matched ? (
                                  <button
                                    type="button"
                                    onClick={() => onSelectVinyl(matched)}
                                    title={row.displayTitle}
                                    className="block w-full truncate text-left text-sm leading-5 font-semibold text-[#111318] hover:text-[#2557D6] hover:underline cursor-pointer"
                                  >
                                    {row.displayTitle}
                                  </button>
                                ) : (
                                  <p
                                    title={row.displayTitle}
                                    className="truncate text-sm leading-5 font-semibold text-[#111318]"
                                  >
                                    {row.displayTitle}
                                  </p>
                                )}
                              </div>

                              <div className="shrink-0 flex items-center gap-1">
                                {confirmDeleteVolId === row.id ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteVolId(null)}
                                      className="min-h-[28px] px-2 py-0.5 rounded border border-[#E2E5EA] bg-white text-[11px] text-[#111318] cursor-pointer"
                                    >
                                      取消
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleRemoveVolume(row.id)}
                                      className="min-h-[28px] px-2 py-0.5 rounded bg-[#DC2626] text-white text-[11px] font-medium cursor-pointer"
                                    >
                                      移出
                                    </button>
                                    {matched && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handleRemoveVolume(row.id, matched.id, true)
                                        }
                                        className="min-h-[28px] px-2 py-0.5 rounded bg-[#991B1B] text-white text-[11px] font-medium cursor-pointer"
                                      >
                                        并删
                                      </button>
                                    )}
                                  </div>
                                ) : (
                                  <>
                                    {!row.isOwned && (
                                      <>
                                        <button
                                          type="button"
                                          disabled={row.inWishlist}
                                          onClick={() =>
                                            void onAddToWishlist({
                                              title: row.displayTitle,
                                              artist: "Various Artists",
                                              year: row.year,
                                              genre:
                                                activeProfile.eraAndStyle || "Compilation",
                                              label: activeProfile.curatorOrLabel,
                                              reason: `${activeProfile.seriesName} · ${row.highlights}`,
                                            })
                                          }
                                          className={`min-h-[28px] px-2 py-0.5 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                                            row.inWishlist
                                              ? "bg-[#F6F7F8] border-[#E2E5EA] text-[#5B6270] cursor-default"
                                              : "bg-white border-[#E2E5EA] hover:bg-[#F6F7F8] text-[#111318]"
                                          }`}
                                        >
                                          {row.inWishlist ? (
                                            <BookmarkCheck className="w-3 h-3 text-[#2557D6]" />
                                          ) : (
                                            <Bookmark className="w-3 h-3" />
                                          )}
                                          <span className="hidden sm:inline">
                                            {row.inWishlist ? "已想收" : "想收"}
                                          </span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onOpenCaptureForAlbum({
                                              title: row.displayTitle,
                                              artist: "Various Artists",
                                              year: row.year,
                                              genre:
                                                activeProfile.eraAndStyle || "Electronic",
                                              isCompilation: true,
                                              seriesName: activeProfile.seriesName,
                                            })
                                          }
                                          className="min-h-[28px] px-2 py-0.5 rounded-md bg-[#2557D6] hover:bg-[#1D46B3] text-white text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                        >
                                          <Camera className="w-3 h-3" />
                                          <span className="hidden sm:inline">拍照</span>
                                        </button>
                                      </>
                                    )}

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
                                      aria-label={`移除 ${row.displayTitle}`}
                                      className="min-h-[28px] px-2 py-0.5 rounded-md text-xs text-[#8D95A5] hover:text-[#DC2626] hover:bg-[#FEF2F2] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>移除</span>
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>

                            {/* Line 2: Single-line description */}
                            <p className="truncate text-xs leading-[18px] text-[#5B6270] mt-0.5 tabular-nums">
                              {row.isOwned ? (
                                <>
                                  <span className="font-medium text-[#15803D]">
                                    {row.isAutoMatched && matched
                                      ? `✓ 已听 ${matched.playCount} 次`
                                      : "✓ 已手动标记拥有"}
                                  </span>
                                  {descParts ? ` · ${descParts}` : ""}
                                </>
                              ) : matched && row.excludedAutoMatch ? (
                                <>
                                  <span className="text-[#8D95A5]">已取消勾选</span>
                                  {descParts ? ` · ${descParts}` : ""}
                                </>
                              ) : (
                                descParts || "待收集分卷"
                              )}
                            </p>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </>
        ) : null}
      </div>
    );
  }

  // Mode A: Series Directory
  return (
    <div className="space-y-4">
      <input
        ref={coverUploadRef}
        type="file"
        accept="image/*"
        onChange={handleCoverUpload}
        className="hidden"
      />

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-[#E2E5EA]">
        {!hideTopHeading ? (
          <div>
            <h2 className="font-display text-xl md:text-2xl font-bold text-[#111318] tracking-tight">
              合辑系列与全卷收集表（Various Artists）
            </h2>
            <p className="mt-1 text-sm text-[#5B6270]">
              针对无固定单一作者的系列合辑黑胶，优先通过封面识别所属系列并生成全套收集表格
            </p>
          </div>
        ) : (
          <p className="text-xs text-[#5B6270] hidden lg:block">
            上传合辑封面识别系列，或输入系列名新建收集表
          </p>
        )}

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
              placeholder="输入合辑系列名新建系列表..."
              className="flex-1 sm:w-60 min-h-[44px] px-3.5 py-2 rounded-lg border border-[#E2E5EA] bg-white text-sm text-[#111318] focus:outline-none focus:border-[#2557D6]"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 py-2 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] text-white text-sm font-medium whitespace-nowrap cursor-pointer"
            >
              新建
            </button>
          </form>
        </div>
      </div>

      {seriesDirectory.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                searchInputRef.current?.blur();
              }}
              className="flex items-center gap-2 flex-1 max-w-lg"
            >
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-[#5B6270] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="在已收录合辑系列中筛选..."
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-lg border border-[#E2E5EA] bg-white text-sm text-[#111318] focus:outline-none focus:border-[#2557D6]"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-4 py-2 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] text-sm font-medium text-[#111318] whitespace-nowrap shrink-0 cursor-pointer"
              >
                搜索
              </button>
            </form>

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

          {/* Layout Switcher (单列/双列/三列/四列/列表) + Page Size + Sort + Poster */}
          <div className="flex items-center justify-between gap-2.5 flex-wrap">
            <div
              role="group"
              aria-label="系列列表视图切换"
              className="flex items-center gap-0.5 sm:gap-1 p-1 bg-[#EBEDF0] rounded-lg overflow-x-auto max-w-full"
            >
              {(
                [
                  { id: "single", label: "单列", icon: Square },
                  { id: "grid2", label: "双列", icon: Columns2 },
                  { id: "grid3", label: "三列", icon: Columns3 },
                  { id: "grid4", label: "四列", icon: Grid2x2 },
                  { id: "list", label: "列表", icon: LayoutList },
                ] as const
              ).map((mode) => {
                const Icon = mode.icon;
                const active = directoryLayout === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setDirectoryLayout(mode.id)}
                    aria-pressed={active}
                    className={`min-h-[36px] px-2 sm:px-2.5 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? "bg-white text-[#111318] shadow-xs"
                        : "text-[#5B6270] hover:text-[#111318]"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{mode.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 flex-1 min-w-[260px]">
              <select
                aria-label="每页显示数量"
                value={directoryPageSize}
                onChange={(e) =>
                  setDirectoryPageSize(Number(e.target.value) as SeriesDirectoryPageSizeOption)
                }
                className="min-h-[42px] px-2.5 py-1.5 rounded-lg border border-[#E2E5EA] bg-white text-xs sm:text-sm text-[#111318] focus:outline-none focus:border-[#2557D6] cursor-pointer"
              >
                <option value={20}>20 张/页</option>
                <option value={50}>50 张/页</option>
                <option value={100}>100 张/页</option>
                <option value={0}>全部显示</option>
              </select>

              <select
                aria-label="系列排序方式"
                value={directorySortMode}
                onChange={(e) => setDirectorySortMode(e.target.value as SeriesDirectorySortMode)}
                className="min-h-[42px] px-2.5 py-1.5 rounded-lg border border-[#E2E5EA] bg-white text-xs sm:text-sm text-[#111318] focus:outline-none focus:border-[#2557D6] cursor-pointer"
              >
                <option value="owned_desc">收录最多</option>
                <option value="spins_desc">聆听最多</option>
                <option value="name_asc">名称升序</option>
                <option value="updated_desc">最近更新</option>
              </select>

              <button
                type="button"
                onClick={() => setIsPosterModalOpen(true)}
                title="生成黑胶晒碟海报"
                className="ml-auto min-h-[42px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EEF4FF] hover:border-[#2557D6] text-xs font-medium text-[#111318] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <Share2 className="w-3.5 h-3.5 text-[#2557D6] shrink-0" />
                <span>海报</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {filteredDirectory.length === 0 ? (
        <div className="py-14 text-center bg-white border border-[#E2E5EA] rounded-2xl px-4">
          <Layers className="w-10 h-10 text-[#8D95A5] mx-auto mb-3" />
          <p className="text-base font-semibold text-[#111318]">
            还没有 Various Artists 合辑系列记录
          </p>
          <p className="text-sm text-[#5B6270] mt-1 max-w-md mx-auto">
            点击上方「传封面识系列」上传任意合辑黑胶封面，或输入系列名（如 Pacific Breeze、Late Night Tales）后点击「新建」
          </p>
        </div>
      ) : (
        <>
          {directoryLayout === "list" ? (
            <div className="bg-white border border-[#E2E5EA] rounded-2xl divide-y divide-[#E2E5EA] overflow-hidden">
              {pagedDirectory.map((entry) => {
                const hasCache = isSeriesProfileValid(entry.cached);
                const totalVols = hasCache ? entry.reconciledTotalCount : 0;
                const ownedNum = hasCache ? entry.reconciledOwnedCount : entry.ownedVinyls.length;
                const isConfirming = confirmDeleteDirKey === entry.key;
                const ownedIds = entry.ownedVinyls.map((v) => v.id);

                return (
                  <div key={entry.key} className="px-4 py-3 hover:bg-[#F6F7F8] transition-colors">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onSelectSeriesTarget({
                            seriesName:
                              entry.cached?.seriesName || entry.ownedVinyls[0]?.seriesName || "",
                            albumTitle: entry.sampleAlbumTitle || entry.seriesName,
                            coverImage: entry.cached?.coverImage || entry.covers[0],
                            vinylId: entry.sampleVinylId,
                          })
                        }
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                      >
                        <div className="w-11 h-11 rounded-lg overflow-hidden bg-[#EBEDF0] border border-[#E2E5EA] shrink-0">
                          <CoverImage
                            src={entry.cached?.coverImage || entry.covers[0]}
                            alt={entry.seriesName}
                            title={entry.seriesName}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <h3 className="font-display text-sm font-semibold text-[#111318] group-hover:text-[#2557D6] truncate">
                              {entry.seriesName}
                            </h3>
                            <span
                              className={`text-[11px] shrink-0 ${
                                hasCache ? "text-[#15803D]" : "text-[#2557D6]"
                              }`}
                            >
                              {hasCache ? "已缓存" : "待识图"}
                            </span>
                          </div>
                          <p className="text-xs text-[#5B6270] mt-0.5 tabular-nums truncate">
                            已收 {ownedNum} 张 · 累计听 {entry.totalSpins} 次
                            {totalVols > 0 ? ` · 全系列 ${totalVols} 卷` : ""}
                            {entry.cached?.curatorOrLabel ? ` · ${entry.cached.curatorOrLabel}` : ""}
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
                          className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-[#8D95A5] hover:text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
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
                              coverImage: entry.cached?.coverImage || entry.covers[0],
                              vinylId: entry.sampleVinylId,
                            })
                          }
                          aria-label={`查看 ${entry.seriesName}`}
                          className="min-w-[32px] min-h-[38px] flex items-center justify-center text-[#8D95A5] hover:text-[#2557D6] cursor-pointer"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {isConfirming && (
                      <div className="mt-2.5 pt-2.5 border-t border-[#E2E5EA] flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs text-[#991B1B] font-medium">移出系列档案？</span>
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
          ) : (
            <div
              className={`mt-2 grid ${
                directoryLayout === "single"
                  ? "grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
                  : directoryLayout === "grid2"
                    ? "grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5"
                    : directoryLayout === "grid3"
                      ? "grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-4"
                      : "grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2 sm:gap-3"
              }`}
            >
              {pagedDirectory.map((entry) => {
                const hasCache = isSeriesProfileValid(entry.cached);
                const totalVols = hasCache ? entry.reconciledTotalCount : 0;
                const ownedNum = hasCache ? entry.reconciledOwnedCount : entry.ownedVinyls.length;
                const isConfirming = confirmDeleteDirKey === entry.key;
                const ownedIds = entry.ownedVinyls.map((v) => v.id);
                const isSingle = directoryLayout === "single";
                const isGrid2 = directoryLayout === "grid2";
                const isGrid3 = directoryLayout === "grid3";
                const isGrid4 = directoryLayout === "grid4";

                const openTarget = () =>
                  onSelectSeriesTarget({
                    seriesName:
                      entry.cached?.seriesName || entry.ownedVinyls[0]?.seriesName || "",
                    albumTitle: entry.sampleAlbumTitle || entry.seriesName,
                    coverImage: entry.cached?.coverImage || entry.covers[0],
                    vinylId: entry.sampleVinylId,
                  });

                return (
                  <article
                    key={entry.key}
                    className={`bg-white border border-[#E2E5EA] hover:border-[#2557D6] flex flex-col justify-between transition-transform duration-150 hover:-translate-y-0.5 group ${
                      isSingle
                        ? "rounded-2xl"
                        : isGrid2
                          ? "rounded-xl sm:rounded-2xl"
                          : isGrid3
                            ? "rounded-xl"
                            : "rounded-lg sm:rounded-xl"
                    }`}
                  >
                    <div>
                      <button
                        type="button"
                        onClick={openTarget}
                        className={`relative aspect-square w-full overflow-hidden bg-[#EBEDF0] text-left cursor-pointer shrink-0 ${
                          isSingle
                            ? "rounded-t-2xl"
                            : isGrid2
                              ? "rounded-t-xl sm:rounded-t-2xl"
                              : isGrid3
                                ? "rounded-t-xl"
                                : "rounded-t-lg sm:rounded-t-xl"
                        }`}
                      >
                        <CoverImage
                          src={entry.cached?.coverImage || entry.covers[0]}
                          alt={entry.seriesName}
                          title={entry.seriesName}
                          className="w-full h-full object-cover"
                        />
                      </button>

                      <div
                        className={
                          isSingle
                            ? "p-4"
                            : isGrid2
                              ? "p-2.5 sm:p-3.5"
                              : isGrid3
                                ? "p-2 sm:p-3"
                                : "p-1.5 sm:p-2"
                        }
                      >
                        <button
                          type="button"
                          onClick={openTarget}
                          className="text-left w-full cursor-pointer"
                        >
                          <h3
                            className={`font-display font-semibold text-[#111318] group-hover:text-[#2557D6] truncate transition-colors ${
                              isSingle
                                ? "text-base"
                                : isGrid2
                                  ? "text-sm sm:text-base"
                                  : isGrid3
                                    ? "text-xs sm:text-sm"
                                    : "text-[11px] sm:text-xs"
                            }`}
                          >
                            {entry.seriesName}
                          </h3>
                        </button>

                        {isGrid4 ? (
                          <p className="mt-0.5 text-[10px] sm:text-[11px] text-[#5B6270] truncate tabular-nums">
                            {ownedNum}张 · {entry.totalSpins}次
                          </p>
                        ) : isGrid3 ? (
                          <p className="mt-0.5 text-[11px] text-[#5B6270] truncate tabular-nums">
                            已收 {ownedNum} 张 · {entry.totalSpins} 次
                          </p>
                        ) : (
                          <>
                            <p className="mt-1 text-xs text-[#5B6270] truncate tabular-nums">
                              已收 {ownedNum} 张 · 累计听 {entry.totalSpins} 次
                              {totalVols > 0 ? ` · 全系列 ${totalVols} 卷` : ""}
                            </p>
                            <p className="mt-0.5 text-[11px] sm:text-xs truncate">
                              <span
                                className={hasCache ? "text-[#15803D]" : "text-[#2557D6]"}
                              >
                                {hasCache ? "已本地缓存表格" : "点击通过封面识别系列表"}
                              </span>
                              {entry.cached?.curatorOrLabel && (
                                <span className="text-[#8D95A5]">
                                  {" · "}
                                  {entry.cached.curatorOrLabel}
                                </span>
                              )}
                            </p>
                          </>
                        )}
                      </div>
                    </div>

                    <div
                      className={
                        isSingle
                          ? "px-4 pb-4"
                          : isGrid2
                            ? "px-2.5 pb-2.5 sm:px-3.5 sm:pb-3.5"
                            : isGrid3
                              ? "px-2 pb-2 sm:px-3 sm:pb-3"
                              : "px-1.5 pb-1.5 sm:px-2 sm:pb-2"
                      }
                    >
                      {isConfirming ? (
                        <div className="pt-2 border-t border-[#E2E5EA] flex flex-wrap items-center justify-between gap-1">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteDirKey(null)}
                            className="min-h-[28px] px-1.5 py-0.5 rounded border border-[#E2E5EA] bg-white text-[10px] sm:text-[11px] text-[#111318] cursor-pointer"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteDirKey(null);
                              void onDeleteSeries(entry.key, entry.seriesName, ownedIds, false);
                            }}
                            className="min-h-[28px] px-1.5 py-0.5 rounded bg-[#DC2626] text-white text-[10px] sm:text-[11px] font-medium cursor-pointer"
                          >
                            {ownedIds.length > 0 ? "移出" : "删除"}
                          </button>
                          {ownedIds.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteDirKey(null);
                                void onDeleteSeries(entry.key, entry.seriesName, ownedIds, true);
                              }}
                              className="min-h-[28px] px-1.5 py-0.5 rounded bg-[#991B1B] text-white text-[10px] sm:text-[11px] font-medium cursor-pointer"
                            >
                              并删
                            </button>
                          )}
                        </div>
                      ) : (
                        <div
                          className={`border-t border-[#E2E5EA] flex items-center justify-between gap-1 ${
                            isSingle
                              ? "pt-3"
                              : isGrid2
                                ? "pt-2"
                                : isGrid3
                                  ? "pt-1.5"
                                  : "pt-1"
                          }`}
                        >
                          <span
                            className={`truncate tabular-nums ${
                              hasCache ? "text-[#15803D]" : "text-[#2557D6]"
                            } ${isGrid4 ? "text-[10px]" : "text-[11px]"}`}
                          >
                            {isGrid4 || isGrid3
                              ? hasCache
                                ? "已缓存"
                                : "待识图"
                              : totalVols > 0
                                ? `进度 ${ownedNum}/${totalVols}`
                                : `已收 ${ownedNum} 张`}
                          </span>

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
                              className={`flex items-center justify-center rounded-md text-[#8D95A5] hover:text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer ${
                                isGrid4
                                  ? "w-5 h-5"
                                  : isGrid3
                                    ? "w-6 h-6"
                                    : "w-8 h-8"
                              }`}
                            >
                              <Trash2
                                className={
                                  isGrid4
                                    ? "w-3 h-3"
                                    : isGrid3
                                      ? "w-3.5 h-3.5"
                                      : "w-4 h-4"
                                }
                              />
                            </button>
                            {!isGrid4 && (
                              <button
                                type="button"
                                onClick={openTarget}
                                aria-label={`查看 ${entry.seriesName}`}
                                className={`flex items-center justify-center text-[#8D95A5] group-hover:text-[#2557D6] cursor-pointer ${
                                  isGrid3 ? "w-5 h-6" : "w-7 h-8"
                                }`}
                              >
                                <ChevronRight className={isGrid3 ? "w-3.5 h-3.5" : "w-4 h-4"} />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Pagination Footer */}
          <div className="mt-6 pt-4 border-t border-[#E2E5EA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-[#5B6270] tabular-nums">
              {directoryPageSize === 0
                ? `当前展示全部 ${filteredDirectory.length} 个系列`
                : `第 ${safeDirectoryPage} / ${totalDirectoryPages} 页 · 显示第 ${dirRangeStart}–${dirRangeEnd} 个（共 ${filteredDirectory.length} 个）`}
            </p>

            {directoryPageSize !== 0 && totalDirectoryPages > 1 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  disabled={safeDirectoryPage <= 1}
                  onClick={() => handleDirectoryPageChange(safeDirectoryPage - 1)}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] disabled:opacity-40 text-xs font-medium text-[#111318] inline-flex items-center gap-1 cursor-pointer disabled:cursor-default"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>上一页</span>
                </button>

                <span className="px-2.5 text-xs font-mono tabular-nums text-[#111318]">
                  {safeDirectoryPage} / {totalDirectoryPages}
                </span>

                <button
                  type="button"
                  disabled={safeDirectoryPage >= totalDirectoryPages}
                  onClick={() => handleDirectoryPageChange(safeDirectoryPage + 1)}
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

      <PosterExportModal
        isOpen={isPosterModalOpen}
        onClose={() => setIsPosterModalOpen(false)}
        mode="grid3x3"
        vinyls={vinyls}
      />
    </div>
  );
}
