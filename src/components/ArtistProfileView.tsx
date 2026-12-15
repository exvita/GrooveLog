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
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Square,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { apiFetch, safeReadJsonResponse } from "../lib/apiClient";
import {
  createId,
  extractVolumeOrPartToken,
  isAlbumTitleMatch,
  isArtistMatch,
  normalizeArtistKey,
} from "../lib/db";
import { compressImageFile, convertDataUrlToSquareWebp } from "../lib/imageUtils";
import type {
  ArtistDiscographyItem,
  ArtistMilestone,
  ArtistProfile,
  SeriesProfile,
  VinylRecord,
  WishlistItem,
} from "../types/vinyl";
import { CoverImage } from "./CoverImage";
import { PosterExportModal } from "./PosterExportModal";
import { isCompilationVinyl, SeriesCatalogView } from "./SeriesCatalogView";
import type { SeriesTarget } from "./SeriesCatalogView";

export interface ReconciledArtistRow {
  item: ArtistDiscographyItem;
  matchedVinyl?: VinylRecord;
  isAutoMatched: boolean;
  isOwned: boolean;
}

export function reconcileArtistWithVinyls(
  profile: ArtistProfile,
  allVinyls: VinylRecord[]
): {
  profile: ArtistProfile;
  rows: ReconciledArtistRow[];
  ownedCount: number;
  totalCount: number;
  addedItems: boolean;
} {
  const artistVinyls = allVinyls.filter((v) => isArtistMatch(v.artist, profile.name));
  const usedVinylIds = new Set<string>();
  const matchedByItemId = new Map<string, VinylRecord>();

  // Pass 1: exact title + volume/part token parity
  for (const item of profile.discography) {
    const itemToken = extractVolumeOrPartToken(item.title);
    const match = artistVinyls.find((v) => {
      if (usedVinylIds.has(v.id)) return false;
      if (!isAlbumTitleMatch(v.title, item.title)) return false;
      const vToken = extractVolumeOrPartToken(v.title);
      return (vToken || null) === (itemToken || null);
    });
    if (match) {
      usedVinylIds.add(match.id);
      matchedByItemId.set(item.id, match);
    }
  }

  // Pass 2: general album title match
  for (const item of profile.discography) {
    if (matchedByItemId.has(item.id)) continue;
    const match = artistVinyls.find(
      (v) => !usedVinylIds.has(v.id) && isAlbumTitleMatch(v.title, item.title)
    );
    if (match) {
      usedVinylIds.add(match.id);
      matchedByItemId.set(item.id, match);
    }
  }

  const unmatchedOwned = artistVinyls.filter((v) => !usedVinylIds.has(v.id));
  const nextDiscography = [...profile.discography];

  for (const v of unmatchedOwned) {
    const newItem: ArtistDiscographyItem = {
      id: createId("disc"),
      title: v.title,
      year: v.year || "",
      type: v.isCompilation ? "精选合辑" : "录音室专辑",
      description:
        v.notes ||
        [v.genre, v.label].filter(Boolean).join(" · ") ||
        "已根据本地实收唱片自动补全至专辑清单",
      manualOwned: false,
      excludedAutoMatch: false,
    };
    nextDiscography.push(newItem);
    usedVinylIds.add(v.id);
    matchedByItemId.set(newItem.id, v);
  }

  const nextProfile: ArtistProfile =
    unmatchedOwned.length > 0
      ? {
          ...profile,
          discography: nextDiscography,
          updatedAt: Date.now(),
        }
      : profile;

  const rows: ReconciledArtistRow[] = nextDiscography.map((item) => {
    const matchedVinyl = matchedByItemId.get(item.id);
    const isAutoMatched = Boolean(matchedVinyl && !item.excludedAutoMatch);
    const isOwned = Boolean(isAutoMatched || item.manualOwned);
    return {
      item,
      matchedVinyl,
      isAutoMatched,
      isOwned,
    };
  });

  return {
    profile: nextProfile,
    rows,
    ownedCount: rows.filter((r) => r.isOwned).length,
    totalCount: rows.length,
    addedItems: unmatchedOwned.length > 0,
  };
}

interface ArtistProfileViewProps {
  vinyls: VinylRecord[];
  cachedArtists: ArtistProfile[];
  cachedSeries: SeriesProfile[];
  hiddenArtistKeys: string[];
  hiddenSeriesKeys: string[];
  wishlist: WishlistItem[];
  selectedArtistName: string | null;
  selectedSeriesTarget: SeriesTarget | null;
  onSelectArtistName: (name: string | null) => void;
  onSelectSeriesTarget: (target: SeriesTarget | null) => void;
  onSaveArtistProfile: (profile: ArtistProfile) => Promise<void>;
  onSaveSeriesProfile: (profile: SeriesProfile) => Promise<void>;
  onDeleteArtist: (
    artistKey: string,
    artistName: string,
    alsoDeleteVinyls: boolean
  ) => Promise<void>;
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

type ChecklistFilter = "all" | "owned" | "missing";
type ArtistSortBy = "title" | "addedAt" | "playCount";
type ArtistSortOrder = "asc" | "desc";
type DirectoryLayout = "single" | "grid2" | "grid3" | "grid4" | "list";
type DirectorySortMode = "owned_desc" | "spins_desc" | "name_asc" | "updated_desc";
type DirectoryPageSizeOption = 20 | 50 | 100 | 0;

const ARTIST_LAYOUT_STORAGE_KEY = "groovelog_artist_layout_v2";
const ARTIST_PAGE_SIZE_STORAGE_KEY = "groovelog_artist_page_size_v2";

function readInitialArtistLayout(): DirectoryLayout {
  try {
    const saved = localStorage.getItem(ARTIST_LAYOUT_STORAGE_KEY);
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

function readInitialArtistPageSize(): DirectoryPageSizeOption {
  try {
    const raw = localStorage.getItem(ARTIST_PAGE_SIZE_STORAGE_KEY);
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

export function ArtistProfileView({
  vinyls,
  cachedArtists,
  cachedSeries,
  hiddenArtistKeys,
  hiddenSeriesKeys,
  wishlist,
  selectedArtistName,
  selectedSeriesTarget,
  onSelectArtistName,
  onSelectSeriesTarget,
  onSaveArtistProfile,
  onSaveSeriesProfile,
  onDeleteArtist,
  onDeleteSeries,
  onDeleteVinyl,
  onLinkVinylToSeries,
  onSelectVinyl,
  onAddToWishlist,
  onOpenCaptureForAlbum,
}: ArtistProfileViewProps) {
  const [subMode, setSubMode] = useState<"artists" | "series">(
    selectedSeriesTarget ? "series" : "artists"
  );
  const [searchInput, setSearchInput] = useState("");
  const [lookupInput, setLookupInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [checklistFilter, setChecklistFilter] = useState<ChecklistFilter>("all");
  const [sortBy, setSortBy] = useState<ArtistSortBy>("title");
  const [sortOrder, setSortOrder] = useState<ArtistSortOrder>("asc");
  const [batchCachingProgress, setBatchCachingProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [confirmDeleteArtistKey, setConfirmDeleteArtistKey] = useState<string | null>(null);
  const [directoryLayout, setDirectoryLayout] = useState<DirectoryLayout>(
    readInitialArtistLayout
  );
  const [directoryPageSize, setDirectoryPageSize] = useState<DirectoryPageSizeOption>(
    readInitialArtistPageSize
  );
  const [directoryCurrentPage, setDirectoryCurrentPage] = useState(1);
  const [directorySortMode, setDirectorySortMode] =
    useState<DirectorySortMode>("owned_desc");
  const [isPosterModalOpen, setIsPosterModalOpen] = useState(false);
  const [pendingCoverImage, setPendingCoverImage] = useState<string | null>(null);
  const [confirmDeleteDetail, setConfirmDeleteDetail] = useState(false);
  const [confirmDeleteDiscId, setConfirmDeleteDiscId] = useState<string | null>(null);
  const [isAddingAlbum, setIsAddingAlbum] = useState(false);
  const [newAlbumTitle, setNewAlbumTitle] = useState("");
  const [newAlbumYear, setNewAlbumYear] = useState("");
  const [newAlbumType, setNewAlbumType] = useState("录音室专辑");
  const [newAlbumDesc, setNewAlbumDesc] = useState("");
  const [newAlbumOwned, setNewAlbumOwned] = useState(false);
  const [copyTemplateKey, setCopyTemplateKey] = useState("");
  const [isEditingTotalAlbums, setIsEditingTotalAlbums] = useState(false);
  const [totalAlbumsDraft, setTotalAlbumsDraft] = useState("");
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [profileNameDraft, setProfileNameDraft] = useState("");
  const [birthDateDraft, setBirthDateDraft] = useState("");
  const [deathDateDraft, setDeathDateDraft] = useState("");
  const [originDraft, setOriginDraft] = useState("");
  const [genresDraft, setGenresDraft] = useState("");
  const [biographyDraft, setBiographyDraft] = useState("");
  const [milestonesDraft, setMilestonesDraft] = useState<ArtistMilestone[]>([]);
  const [profileEditError, setProfileEditError] = useState<string | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [coverImageDraft, setCoverImageDraft] = useState("");
  const [coverFeedback, setCoverFeedback] = useState<string | null>(null);
  const [isProcessingCover, setIsProcessingCover] = useState(false);

  const artistCoverUploadRef = useRef<HTMLInputElement>(null);
  const newArtistCoverUploadRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(ARTIST_LAYOUT_STORAGE_KEY, directoryLayout);
    } catch {
      // Ignore storage errors
    }
  }, [directoryLayout]);

  useEffect(() => {
    try {
      localStorage.setItem(ARTIST_PAGE_SIZE_STORAGE_KEY, String(directoryPageSize));
    } catch {
      // Ignore storage errors
    }
  }, [directoryPageSize]);

  useEffect(() => {
    setConfirmDeleteDetail(false);
    setConfirmDeleteDiscId(null);
    setIsAddingAlbum(false);
    setCopyTemplateKey("");
    setSortBy("title");
    setSortOrder("asc");
    setIsEditingTotalAlbums(false);
    setTotalAlbumsDraft("");
    setIsEditingProfile(false);
    setProfileEditError(null);
    setCoverFeedback(null);
    if (selectedSeriesTarget) {
      setSubMode("series");
    } else if (selectedArtistName) {
      setSubMode("artists");
    }
  }, [selectedSeriesTarget, selectedArtistName]);

  function isProfileValid(profile: ArtistProfile | undefined): profile is ArtistProfile {
    if (!profile) return false;
    if (!profile.name || /WAIT!|Do NOT include|```/i.test(profile.name)) return false;
    if (!Array.isArray(profile.biography) || profile.biography.length === 0) return false;
    if (!Array.isArray(profile.discography) || profile.discography.length === 0) return false;
    if (profile.biography.some((p) => /WAIT!|Do NOT include|```/i.test(p))) return false;
    return true;
  }

  function findCachedArtist(artistName: string): ArtistProfile | undefined {
    const key = normalizeArtistKey(artistName);
    return cachedArtists.find(
      (a) => a.artistKey === key || isArtistMatch(a.name, artistName)
    );
  }

  // Aggregate artists from local vinyl collection + any cached artist profiles
  const artistDirectory = useMemo(() => {
    const map = new Map<
      string,
      {
        artistKey: string;
        name: string;
        ownedCount: number;
        totalSpins: number;
        covers: string[];
        genres: Set<string>;
        updatedAt: number;
      }
    >();

    for (const v of vinyls) {
      if (isCompilationVinyl(v)) continue;
      const existingEntry = Array.from(map.values()).find((e) =>
        isArtistMatch(e.name, v.artist)
      );
      if (existingEntry) {
        existingEntry.ownedCount += 1;
        existingEntry.totalSpins += v.playCount || 0;
        existingEntry.updatedAt = Math.max(existingEntry.updatedAt, v.createdAt || 0);
        if (v.coverImage && existingEntry.covers.length < 3) {
          existingEntry.covers.push(v.coverImage);
        }
        if (v.genre) existingEntry.genres.add(v.genre);
      } else {
        const key = normalizeArtistKey(v.artist);
        map.set(key, {
          artistKey: key,
          name: v.artist,
          ownedCount: 1,
          totalSpins: v.playCount || 0,
          covers: v.coverImage ? [v.coverImage] : [],
          genres: new Set(v.genre ? [v.genre] : []),
          updatedAt: v.createdAt || 0,
        });
      }
    }

    for (const a of cachedArtists) {
      const existingEntry = Array.from(map.values()).find(
        (e) => e.artistKey === a.artistKey || isArtistMatch(e.name, a.name)
      );
      if (existingEntry) {
        existingEntry.updatedAt = Math.max(existingEntry.updatedAt, a.updatedAt || 0);
      } else {
        map.set(a.artistKey, {
          artistKey: a.artistKey,
          name: a.name,
          ownedCount: 0,
          totalSpins: 0,
          covers: [],
          genres: new Set(a.primaryGenres || []),
          updatedAt: a.updatedAt || 0,
        });
      }
    }

    return Array.from(map.values())
      .filter(
        (entry) =>
          cachedArtists.some(
            (a) => a.artistKey === entry.artistKey || isArtistMatch(a.name, entry.name)
          ) || !hiddenArtistKeys.includes(entry.artistKey)
      )
      .sort(
        (a, b) => b.ownedCount - a.ownedCount || b.totalSpins - a.totalSpins
      );
  }, [vinyls, cachedArtists, hiddenArtistKeys]);

  const filteredDirectory = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    const filtered = !q
      ? artistDirectory
      : artistDirectory.filter(
          (item) =>
            item.name.toLowerCase().includes(q) ||
            Array.from(item.genres).some((g) => g.toLowerCase().includes(q))
        );

    return [...filtered].sort((a, b) => {
      if (directorySortMode === "spins_desc") {
        return b.totalSpins - a.totalSpins || b.ownedCount - a.ownedCount;
      }
      if (directorySortMode === "name_asc") {
        return a.name.localeCompare(b.name, undefined, {
          numeric: true,
          sensitivity: "base",
        });
      }
      if (directorySortMode === "updated_desc") {
        return b.updatedAt - a.updatedAt || b.ownedCount - a.ownedCount;
      }
      return b.ownedCount - a.ownedCount || b.totalSpins - a.totalSpins;
    });
  }, [artistDirectory, searchInput, directorySortMode]);

  const uncachedArtists = useMemo(
    () => artistDirectory.filter((item) => !isProfileValid(findCachedArtist(item.name))),
    [artistDirectory, cachedArtists]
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

  const activeArtistKey = selectedArtistName ? normalizeArtistKey(selectedArtistName) : null;

  const rawCachedProfile = useMemo(() => {
    if (!selectedArtistName) return undefined;
    return findCachedArtist(selectedArtistName);
  }, [cachedArtists, selectedArtistName]);

  const activeProfile = isProfileValid(rawCachedProfile) ? rawCachedProfile : undefined;

  const ownedByArtist = useMemo(() => {
    if (!selectedArtistName) return [];
    return vinyls.filter((v) => isArtistMatch(v.artist, selectedArtistName));
  }, [vinyls, selectedArtistName]);

  const activeReconciled = useMemo(() => {
    if (!activeProfile) return null;
    return reconcileArtistWithVinyls(activeProfile, vinyls);
  }, [activeProfile, vinyls]);

  useEffect(() => {
    if (!activeReconciled || !activeReconciled.addedItems) return;
    void onSaveArtistProfile(activeReconciled.profile);
  }, [activeReconciled, onSaveArtistProfile]);

  useEffect(() => {
    setChecklistFilter("all");
    setFetchError(null);
    if (!selectedArtistName) return;
    if (!activeProfile) {
      void fetchArtistProfile(selectedArtistName, Boolean(rawCachedProfile));
    }
  }, [selectedArtistName, activeArtistKey]);

  async function fetchArtistProfile(artistName: string, forceRefresh = false) {
    setIsLoading(true);
    setFetchError(null);
    try {
      const key = normalizeArtistKey(artistName);
      const ownedTitles = vinyls
        .filter((v) => normalizeArtistKey(v.artist) === key)
        .map((v) => v.title);

      const res = await apiFetch("/api/artist/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ artistName, ownedTitles }),
      });
      const payload = await safeReadJsonResponse<any>(
        res,
        "获取艺术家生平与专辑清单失败，请稍后重试。"
      );
      if (!res.ok) {
        throw new Error(payload?.error || "获取艺术家生平与专辑清单失败，请稍后重试。");
      }

      const previousMap = new Map<string, boolean>();
      const previousExcludedMap = new Map<string, boolean>();
      if (forceRefresh && rawCachedProfile) {
        for (const item of rawCachedProfile.discography) {
          const titleKey = item.title.toLowerCase();
          if (item.manualOwned) {
            previousMap.set(titleKey, true);
          }
          if (item.excludedAutoMatch) {
            previousExcludedMap.set(titleKey, true);
          }
        }
      }

      const baseProfile: ArtistProfile = {
        artistKey: key,
        name: payload.name || artistName,
        birthDate:
          payload.birthDate && payload.birthDate !== "..." ? payload.birthDate : "",
        deathDate:
          payload.deathDate && payload.deathDate !== "..." ? payload.deathDate : "",
        origin: payload.origin && payload.origin !== "..." ? payload.origin : "",
        primaryGenres: Array.isArray(payload.primaryGenres) ? payload.primaryGenres : [],
        biography: Array.isArray(payload.biography) ? payload.biography : [],
        milestones: Array.isArray(payload.milestones) ? payload.milestones : [],
        discography: Array.isArray(payload.discography)
          ? payload.discography.map((d: Omit<ArtistProfile["discography"][number], "id">) => {
              const titleKey = (d.title || "").toLowerCase();
              return {
                id: createId("disc"),
                title: d.title,
                year: d.year || "",
                type: d.type || "录音室专辑",
                description: d.description || "",
                manualOwned: previousMap.get(titleKey) || false,
                excludedAutoMatch: previousExcludedMap.get(titleKey) || false,
              };
            })
          : [],
        customTotalAlbums:
          forceRefresh && rawCachedProfile
            ? rawCachedProfile.customTotalAlbums
            : undefined,
        coverImage:
          forceRefresh && rawCachedProfile
            ? rawCachedProfile.coverImage
            : undefined,
        updatedAt: Date.now(),
      };

      const profile = reconcileArtistWithVinyls(baseProfile, vinyls).profile;

      if (!isProfileValid(profile)) {
        throw new Error("生成的艺术家档案不完整，请点击重试。");
      }

      await onSaveArtistProfile(profile);
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : "加载艺术家资料失败。");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleBatchCacheAll() {
    if (uncachedArtists.length === 0 || batchCachingProgress) return;
    setFetchError(null);
    const total = uncachedArtists.length;
    setBatchCachingProgress({ done: 0, total });

    for (let i = 0; i < total; i++) {
      const target = uncachedArtists[i];
      try {
        const key = normalizeArtistKey(target.name);
        const ownedTitles = vinyls
          .filter((v) => isArtistMatch(v.artist, target.name))
          .map((v) => v.title);

        const res = await apiFetch("/api/artist/profile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ artistName: target.name, ownedTitles }),
        });
        if (res.ok) {
          const payload = await safeReadJsonResponse<any>(res);
          const baseProfile: ArtistProfile = {
            artistKey: key,
            name: payload.name || target.name,
            birthDate:
              payload.birthDate && payload.birthDate !== "..." ? payload.birthDate : "",
            deathDate:
              payload.deathDate && payload.deathDate !== "..." ? payload.deathDate : "",
            origin: payload.origin && payload.origin !== "..." ? payload.origin : "",
            primaryGenres: Array.isArray(payload.primaryGenres) ? payload.primaryGenres : [],
            biography: Array.isArray(payload.biography) ? payload.biography : [],
            milestones: Array.isArray(payload.milestones) ? payload.milestones : [],
            discography: Array.isArray(payload.discography)
              ? payload.discography.map((d: Omit<ArtistProfile["discography"][number], "id">) => ({
                  id: createId("disc"),
                  title: d.title,
                  year: d.year || "",
                  type: d.type || "录音室专辑",
                  description: d.description || "",
                  manualOwned: false,
                  excludedAutoMatch: false,
                }))
              : [],
            updatedAt: Date.now(),
          };
          const profile = reconcileArtistWithVinyls(baseProfile, vinyls).profile;
          if (isProfileValid(profile)) {
            await onSaveArtistProfile(profile);
          }
        }
      } catch {
        // Continue caching remaining artists
      }
      setBatchCachingProgress({ done: i + 1, total });
    }
    setBatchCachingProgress(null);
  }

  async function handleToggleOwnedState(itemId: string, hasMatchedVinyl: boolean) {
    if (!activeProfile) return;
    const updated: ArtistProfile = {
      ...activeProfile,
      discography: activeProfile.discography.map((item) => {
        if (item.id !== itemId) return item;
        const currentlyAutoMatched = Boolean(hasMatchedVinyl && !item.excludedAutoMatch);
        const currentlyOwned = Boolean(currentlyAutoMatched || item.manualOwned);
        if (currentlyOwned) {
          return {
            ...item,
            manualOwned: false,
            excludedAutoMatch: hasMatchedVinyl ? true : false,
          };
        }
        return {
          ...item,
          excludedAutoMatch: false,
          manualOwned: hasMatchedVinyl ? Boolean(item.manualOwned) : true,
        };
      }),
    };
    await onSaveArtistProfile(updated);
  }

  async function handleAddManualAlbum(e: FormEvent) {
    e.preventDefault();
    if (!activeProfile || !newAlbumTitle.trim()) return;
    const newItem = {
      id: createId("disc"),
      title: newAlbumTitle.trim(),
      year: newAlbumYear.trim() || "未知年份",
      type: newAlbumType.trim() || "录音室专辑",
      description: newAlbumDesc.trim() || "手动添加至专辑收录清单",
      manualOwned: newAlbumOwned,
      excludedAutoMatch: false,
    };
    const updated: ArtistProfile = {
      ...activeProfile,
      discography: [...activeProfile.discography, newItem],
      updatedAt: Date.now(),
    };
    await onSaveArtistProfile(updated);
    setNewAlbumTitle("");
    setNewAlbumYear("");
    setNewAlbumType("录音室专辑");
    setNewAlbumDesc("");
    setNewAlbumOwned(false);
    setCopyTemplateKey("");
    setIsAddingAlbum(false);
  }

  async function handleRemoveDiscographyItem(
    itemId: string,
    matchedVinylId?: string,
    alsoDeleteShelfVinyl = false
  ) {
    if (!activeProfile) return;
    if (alsoDeleteShelfVinyl && matchedVinylId) {
      await onDeleteVinyl(matchedVinylId);
    }
    const remaining = activeProfile.discography.filter((item) => item.id !== itemId);
    setConfirmDeleteDiscId(null);
    if (remaining.length === 0) {
      await onDeleteArtist(activeProfile.artistKey, activeProfile.name, false);
      onSelectArtistName(null);
      return;
    }
    await onSaveArtistProfile({
      ...activeProfile,
      discography: remaining,
    });
  }

  function handleLookupSubmit(e: FormEvent) {
    e.preventDefault();
    if (!lookupInput.trim()) return;
    const target = lookupInput.trim();
    setLookupInput("");
    onSelectArtistName(target);
  }

  async function recognizeArtistFromCover(coverDataUrl: string) {
    setPendingCoverImage(coverDataUrl);
    setIsLoading(true);
    setFetchError(null);
    try {
      const res = await apiFetch("/api/artist/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ coverImage: coverDataUrl }),
      });
      const payload = await safeReadJsonResponse<any>(
        res,
        "封面识别艺人失败，请稍后重试。"
      );
      if (!res.ok) {
        throw new Error(payload?.error || "封面识别艺人失败，请稍后重试。");
      }

      const resolvedName = String(payload.name || "").trim();
      if (!resolvedName) {
        throw new Error("未能从封面上识别出对应的艺人或乐队，请更换更清晰的封面图。");
      }

      const existing = findCachedArtist(resolvedName);
      const key = existing?.artistKey || normalizeArtistKey(resolvedName);
      let webpCover = existing?.coverImage;
      if (!webpCover) {
        try {
          webpCover = await convertDataUrlToSquareWebp(coverDataUrl, 800, 0.84);
        } catch {
          webpCover = coverDataUrl;
        }
      }

      const baseProfile: ArtistProfile = {
        artistKey: key,
        name: existing?.name || resolvedName,
        birthDate:
          payload.birthDate && payload.birthDate !== "..." ? payload.birthDate : "",
        deathDate:
          payload.deathDate && payload.deathDate !== "..." ? payload.deathDate : "",
        origin: payload.origin && payload.origin !== "..." ? payload.origin : "",
        primaryGenres: Array.isArray(payload.primaryGenres) ? payload.primaryGenres : [],
        biography: Array.isArray(payload.biography) ? payload.biography : [],
        milestones: Array.isArray(payload.milestones) ? payload.milestones : [],
        discography: Array.isArray(payload.discography)
          ? payload.discography.map((d: Omit<ArtistProfile["discography"][number], "id">) => ({
              id: createId("disc"),
              title: d.title,
              year: d.year || "",
              type: d.type || "录音室专辑",
              description: d.description || "",
              manualOwned: false,
              excludedAutoMatch: false,
            }))
          : [],
        customTotalAlbums: existing?.customTotalAlbums,
        coverImage: webpCover,
        updatedAt: Date.now(),
      };

      const profile = reconcileArtistWithVinyls(baseProfile, vinyls).profile;
      if (!isProfileValid(profile)) {
        throw new Error("生成的艺术家档案不完整，请点击重试。");
      }

      await onSaveArtistProfile(profile);
      setPendingCoverImage(null);
      onSelectArtistName(profile.name);
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : "封面识别艺人失败，请重试。");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleNewArtistCoverUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      await recognizeArtistFromCover(compressed.dataUrl);
    } catch (err) {
      setFetchError(
        err instanceof Error ? err.message : "封面图片读取失败，请更换一张照片。"
      );
    }
  }

  // Enrich discography checklist with 1-to-1 reconciled local shelf matches, preserving shelf title edits
  const checklistItems = useMemo(() => {
    if (!activeProfile || !activeReconciled) return [];
    return activeReconciled.rows.map((r) => {
      const displayTitle = r.matchedVinyl?.title?.trim() || r.item.title;
      const inWishlist = wishlist.some(
        (w) =>
          normalizeArtistKey(w.artist) === activeProfile.artistKey &&
          (isAlbumTitleMatch(w.title, r.item.title) ||
            isAlbumTitleMatch(w.title, displayTitle))
      );
      return {
        ...r.item,
        displayTitle,
        matchedVinyl: r.matchedVinyl,
        isAutoMatched: r.isAutoMatched,
        isOwned: r.isOwned,
        inWishlist,
      };
    });
  }, [activeProfile, activeReconciled, wishlist]);

  // Copyable album templates from same series / local collection / current discography
  const copyableTemplates = useMemo(() => {
    const artistShelfVinyls = ownedByArtist.map((v) => ({
      key: `shelf:${v.id}`,
      group: "shelf" as const,
      label: `${v.title}（${v.year || "未知年份"} · 本地唱片架）`,
      title: v.title,
      year: v.year || "",
      type: v.isCompilation ? "精选合辑" : "录音室专辑",
      description: v.notes || `${v.genre || "黑胶"}${v.label ? ` · ${v.label}` : ""}`,
      owned: true,
    }));

    const seriesVolumes: Array<{
      key: string;
      group: "series";
      label: string;
      title: string;
      year: string;
      type: string;
      description: string;
      owned: boolean;
    }> = [];
    for (const sp of cachedSeries) {
      for (const vol of sp.volumes) {
        seriesVolumes.push({
          key: `series:${sp.seriesKey}:${vol.id}`,
          group: "series",
          label: `[${sp.seriesName}] ${vol.volumeNumber} · ${vol.title}（${vol.year || "—"}）`,
          title: vol.title,
          year: vol.year || "",
          type: "同系列合辑",
          description: vol.highlights || `${sp.seriesName} ${vol.volumeNumber}`,
          owned: Boolean(vol.manualOwned),
        });
      }
    }

    const existingDiscItems = (activeProfile?.discography || []).map((d) => ({
      key: `disc:${d.id}`,
      group: "disc" as const,
      label: `${d.title}（${d.year || "—"} · ${d.type}）`,
      title: `${d.title}（再版 / 特别版）`,
      year: d.year || "",
      type: d.type || "再版 / 特别版",
      description: d.description || "",
      owned: false,
    }));

    return { artistShelfVinyls, seriesVolumes, existingDiscItems };
  }, [ownedByArtist, cachedSeries, activeProfile]);

  function handleSelectCopyTemplate(templateKey: string) {
    setCopyTemplateKey(templateKey);
    if (!templateKey) return;
    const all = [
      ...copyableTemplates.artistShelfVinyls,
      ...copyableTemplates.seriesVolumes,
      ...copyableTemplates.existingDiscItems,
    ];
    const found = all.find((t) => t.key === templateKey);
    if (!found) return;
    setNewAlbumTitle(found.title);
    setNewAlbumYear(found.year);
    setNewAlbumType(found.type);
    setNewAlbumDesc(found.description);
    setNewAlbumOwned(found.owned);
  }

  const ownedCount = checklistItems.filter((i) => i.isOwned).length;
  const totalCount = checklistItems.length;
  const displayTotalCount =
    activeProfile?.customTotalAlbums && activeProfile.customTotalAlbums > 0
      ? Math.floor(activeProfile.customTotalAlbums)
      : totalCount;
  const progressPercent =
    displayTotalCount > 0
      ? Math.min(100, Math.round((ownedCount / displayTotalCount) * 100))
      : 0;

  async function handleSaveTotalAlbums(e: FormEvent) {
    e.preventDefault();
    if (!activeProfile) return;
    const parsed = Math.floor(Number(totalAlbumsDraft.trim()));
    if (!Number.isFinite(parsed) || parsed < 1) return;
    await onSaveArtistProfile({
      ...activeProfile,
      customTotalAlbums: Math.min(9999, parsed),
      updatedAt: Date.now(),
    });
    setIsEditingTotalAlbums(false);
  }

  async function handleResetTotalAlbums() {
    if (!activeProfile) return;
    const { customTotalAlbums: _removed, ...rest } = activeProfile;
    await onSaveArtistProfile({
      ...rest,
      updatedAt: Date.now(),
    });
    setIsEditingTotalAlbums(false);
    setTotalAlbumsDraft("");
  }

  function openEditProfileForm(profile: ArtistProfile) {
    setProfileEditError(null);
    setCoverFeedback(null);
    setCoverImageDraft(profile.coverImage || "");
    setProfileNameDraft(profile.name);
    setBirthDateDraft(profile.birthDate || "");
    setDeathDateDraft(profile.deathDate || "");
    setOriginDraft(profile.origin || "");
    setGenresDraft((profile.primaryGenres || []).join("、"));
    setBiographyDraft((profile.biography || []).join("\n\n"));
    setMilestonesDraft(
      (profile.milestones || []).map((m) => ({
        year: m.year || "",
        title: m.title || "",
        description: m.description || "",
      }))
    );
    setIsEditingProfile(true);
  }

  async function handleUploadArtistCover(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setIsProcessingCover(true);
    setCoverFeedback(null);
    try {
      const compressed = await compressImageFile(file);
      const webpCover = await convertDataUrlToSquareWebp(compressed.dataUrl, 800, 0.84);
      setCoverImageDraft(webpCover);
      setCoverFeedback("已载入新主图（800×800 WebP），点击底部「保存艺人档案」即可生效");
    } catch (err) {
      setCoverFeedback(
        err instanceof Error ? err.message : "图片处理失败，请更换一张照片。"
      );
    } finally {
      setIsProcessingCover(false);
    }
  }

  function handleUpdateMilestoneDraft(
    idx: number,
    field: keyof ArtistMilestone,
    value: string
  ) {
    setMilestonesDraft((prev) =>
      prev.map((m, i) => (i === idx ? { ...m, [field]: value } : m))
    );
  }

  function handleAddMilestoneDraft() {
    setMilestonesDraft((prev) => [
      ...prev,
      { year: "", title: "", description: "" },
    ]);
  }

  function handleRemoveMilestoneDraft(idx: number) {
    setMilestonesDraft((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSaveProfileEdit(e: FormEvent) {
    e.preventDefault();
    if (!activeProfile) return;
    const cleanedName = profileNameDraft.trim();
    if (!cleanedName) {
      setProfileEditError("请填写艺人或乐队名称。");
      return;
    }
    const cleanedBio = biographyDraft
      .split(/\r?\n+/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (cleanedBio.length === 0) {
      setProfileEditError("请至少保留一段生平故事与风格描述。");
      return;
    }

    const cleanedGenres = genresDraft
      .split(/[,，、/|]+/)
      .map((g) => g.trim())
      .filter(Boolean);

    const cleanedMilestones = milestonesDraft
      .map((m) => ({
        year: m.year.trim(),
        title: m.title.trim(),
        description: m.description.trim(),
      }))
      .filter((m) => m.year || m.title || m.description);

    setProfileEditError(null);
    setIsSavingProfile(true);
    try {
      const updatedProfile: ArtistProfile = {
        ...activeProfile,
        name: cleanedName,
        birthDate: birthDateDraft.trim(),
        deathDate: deathDateDraft.trim(),
        origin: originDraft.trim(),
        coverImage: coverImageDraft || undefined,
        primaryGenres: cleanedGenres,
        biography: cleanedBio,
        milestones: cleanedMilestones,
        updatedAt: Date.now(),
      };
      await onSaveArtistProfile(updatedProfile);
      setIsEditingProfile(false);
      setCoverFeedback(null);
      if (selectedArtistName && cleanedName !== selectedArtistName) {
        onSelectArtistName(cleanedName);
      }
    } catch (err) {
      setProfileEditError(
        err instanceof Error ? err.message : "保存艺术家资料失败，请重试。"
      );
    } finally {
      setIsSavingProfile(false);
    }
  }

  const visibleChecklist = useMemo(() => {
    const filtered =
      checklistFilter === "owned"
        ? checklistItems.filter((i) => i.isOwned)
        : checklistFilter === "missing"
          ? checklistItems.filter((i) => !i.isOwned)
          : checklistItems;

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
  }, [checklistItems, checklistFilter, sortBy, sortOrder]);

  const compilationCount = useMemo(
    () => vinyls.filter((v) => isCompilationVinyl(v)).length,
    [vinyls]
  );

  // Mode B: Artist Detail (Biography + Milestones + Discography Checklist)
  if (selectedArtistName) {
    const activeDeleteKey = activeProfile?.artistKey || normalizeArtistKey(selectedArtistName);
    const activeDisplayName = activeProfile?.name || selectedArtistName;

    return (
      <section className="max-w-7xl mx-auto px-4 md:px-6 py-5 md:py-8">
        {/* Top Back & Refresh Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E2E5EA]">
          <button
            type="button"
            onClick={() => {
              setConfirmDeleteDetail(false);
              onSelectArtistName(null);
            }}
            className="min-h-[44px] px-3 -ml-3 rounded-lg text-sm font-medium text-[#5B6270] hover:text-[#111318] hover:bg-[#EBEDF0] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>返回艺术家列表</span>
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
                      openEditProfileForm(activeProfile);
                    }
                  }}
                  className={`min-h-[44px] px-3.5 py-2 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                    isEditingProfile
                      ? "border-[#2557D6] bg-[#EEF4FF] text-[#2557D6]"
                      : "border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] text-[#111318]"
                  }`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>{isEditingProfile ? "收起编辑" : "编辑档案"}</span>
                </button>

                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => void fetchArtistProfile(activeProfile.name, true)}
                  className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] disabled:opacity-50 text-xs font-medium text-[#111318] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
                  <span>刷新档案</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setConfirmDeleteDetail((v) => !v)}
              className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-xs font-medium text-[#DC2626] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>删除歌手档案</span>
            </button>
          </div>
        </div>

        {confirmDeleteDetail && (
          <div className="mt-4 p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs font-medium text-[#991B1B]">
              确认将「{activeDisplayName}」移出艺术家档案？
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
                  void onDeleteArtist(activeDeleteKey, activeDisplayName, false).then(() =>
                    onSelectArtistName(null)
                  );
                }}
                className="min-h-[36px] px-3 py-1 rounded-lg bg-[#DC2626] text-white text-xs font-medium cursor-pointer"
              >
                {ownedByArtist.length > 0 ? "仅移出歌手档案" : "确认删除"}
              </button>
              {ownedByArtist.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteDetail(false);
                    void onDeleteArtist(activeDeleteKey, activeDisplayName, true).then(() =>
                      onSelectArtistName(null)
                    );
                  }}
                  className="min-h-[36px] px-3 py-1 rounded-lg bg-[#991B1B] text-white text-xs font-medium cursor-pointer"
                >
                  连同 {ownedByArtist.length} 张唱片全部删除
                </button>
              )}
            </div>
          </div>
        )}

        {fetchError && (
          <div className="mt-5 p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-sm flex items-center justify-between gap-4">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{fetchError}</span>
            </div>
            <button
              type="button"
              onClick={() => void fetchArtistProfile(selectedArtistName, true)}
              className="min-h-[36px] px-3 py-1 rounded-md bg-white border border-[#FECACA] text-xs font-medium text-[#991B1B] shrink-0 cursor-pointer"
            >
              重试
            </button>
          </div>
        )}

        {isLoading && !activeProfile ? (
          <div className="mt-8 py-16 bg-white border border-[#E2E5EA] rounded-2xl flex flex-col items-center text-center px-4">
            <Loader2 className="w-8 h-8 text-[#2557D6] animate-spin mb-3" />
            <h2 className="font-display text-lg font-semibold text-[#111318]">
              正在整理 {selectedArtistName} 的档案与专辑清单
            </h2>
            <p className="text-sm text-[#5B6270] mt-1">
              正在生成生平经历、创作里程碑并比对你本地已收录的黑胶唱片
            </p>
          </div>
        ) : activeProfile ? (
          <div className="mt-6 space-y-6">
            {isEditingProfile && (
              <form
                onSubmit={(e) => void handleSaveProfileEdit(e)}
                className="bg-white border border-[#2557D6] rounded-2xl p-5 md:p-6 space-y-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base md:text-lg font-semibold text-[#111318]">
                      编辑艺人档案资料
                    </h2>
                    <p className="text-xs text-[#5B6270] mt-0.5">
                      修改后仅保存在本机数据库，不会影响下方专辑对照表与收录进度
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingProfile(false);
                      setProfileEditError(null);
                    }}
                    aria-label="关闭编辑表单"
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

                {/* Editable Artist Cover Image */}
                <div className="p-3.5 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] flex items-start gap-3.5">
                  <div className="w-24 h-24 shrink-0 rounded-xl overflow-hidden border border-[#E2E5EA] bg-[#EBEDF0]">
                    <CoverImage
                      src={coverImageDraft}
                      alt={`${profileNameDraft || activeProfile.name} 主图预览`}
                      title={profileNameDraft || activeProfile.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <p className="text-xs font-semibold text-[#111318]">艺人档案主图</p>
                    <input
                      ref={artistCoverUploadRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleUploadArtistCover(e)}
                      className="hidden"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={isProcessingCover}
                        onClick={() => artistCoverUploadRef.current?.click()}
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
                        未单独设置主图时，列表与详情页将自动使用该艺人名下第一张唱片封面
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[#111318] mb-1">
                      艺人 / 乐队名称 *
                    </label>
                    <input
                      type="text"
                      value={profileNameDraft}
                      onChange={(e) => setProfileNameDraft(e.target.value)}
                      placeholder="例如 Miles Davis / 坂本龙一"
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E5EA] bg-[#F6F7F8] focus:bg-white text-sm text-[#111318] focus:outline-none focus:border-[#2557D6]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#111318] mb-1">
                      地区与身份定位
                    </label>
                    <input
                      type="text"
                      value={originDraft}
                      onChange={(e) => setOriginDraft(e.target.value)}
                      placeholder="例如 美国伊利诺伊州 · 爵士小号手 / 作曲家"
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E5EA] bg-[#F6F7F8] focus:bg-white text-sm text-[#111318] focus:outline-none focus:border-[#2557D6]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#111318] mb-1">
                      出生 / 成立日期
                    </label>
                    <input
                      type="text"
                      value={birthDateDraft}
                      onChange={(e) => setBirthDateDraft(e.target.value)}
                      placeholder="例如 1926-05-26 或 1965年成立"
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E5EA] bg-[#F6F7F8] focus:bg-white text-sm text-[#111318] focus:outline-none focus:border-[#2557D6]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#111318] mb-1">
                      逝世 / 乐队现状
                    </label>
                    <input
                      type="text"
                      value={deathDateDraft}
                      onChange={(e) => setDeathDateDraft(e.target.value)}
                      placeholder="例如 1991-09-28 / 活跃中 / 已解散"
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E5EA] bg-[#F6F7F8] focus:bg-white text-sm text-[#111318] focus:outline-none focus:border-[#2557D6]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#111318] mb-1">
                    主要流派标签（可用顿号「、」或逗号分隔）
                  </label>
                  <input
                    type="text"
                    value={genresDraft}
                    onChange={(e) => setGenresDraft(e.target.value)}
                    placeholder="例如 Jazz、Modal Jazz、Fusion"
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E5EA] bg-[#F6F7F8] focus:bg-white text-sm text-[#111318] focus:outline-none focus:border-[#2557D6]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#111318] mb-1">
                    生平故事与风格演变 *（每换行一次即为一个展示段落）
                  </label>
                  <textarea
                    rows={5}
                    value={biographyDraft}
                    onChange={(e) => setBiographyDraft(e.target.value)}
                    placeholder="填写艺人背景、创作历程与音乐风格转变..."
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E2E5EA] bg-[#F6F7F8] focus:bg-white text-sm text-[#111318] leading-relaxed focus:outline-none focus:border-[#2557D6]"
                  />
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-[#111318]">
                      重要音乐经历时间线（{milestonesDraft.length} 项）
                    </label>
                    <button
                      type="button"
                      onClick={handleAddMilestoneDraft}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] text-xs font-medium text-[#2557D6] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>添加里程碑</span>
                    </button>
                  </div>

                  {milestonesDraft.length === 0 ? (
                    <p className="text-xs text-[#8D95A5] py-2">
                      暂无时间线节点，点击右上角「添加里程碑」可手动新增。
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {milestonesDraft.map((m, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-xl border border-[#E2E5EA] bg-[#F6F7F8] space-y-2"
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={m.year}
                              onChange={(e) =>
                                handleUpdateMilestoneDraft(idx, "year", e.target.value)
                              }
                              placeholder="年份（如 1959）"
                              className="w-28 min-h-[36px] px-2.5 py-1 rounded-lg border border-[#E2E5EA] bg-white text-xs font-mono text-[#111318] focus:outline-none focus:border-[#2557D6]"
                            />
                            <input
                              type="text"
                              value={m.title}
                              onChange={(e) =>
                                handleUpdateMilestoneDraft(idx, "title", e.target.value)
                              }
                              placeholder="事件标题"
                              className="flex-1 min-h-[36px] px-2.5 py-1 rounded-lg border border-[#E2E5EA] bg-white text-xs font-medium text-[#111318] focus:outline-none focus:border-[#2557D6]"
                            />
                            <button
                              type="button"
                              onClick={() => handleRemoveMilestoneDraft(idx)}
                              aria-label="删除该里程碑"
                              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-[#DC2626] shrink-0 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <input
                            type="text"
                            value={m.description}
                            onChange={(e) =>
                              handleUpdateMilestoneDraft(idx, "description", e.target.value)
                            }
                            placeholder="事件描述与音乐影响..."
                            className="w-full min-h-[36px] px-2.5 py-1 rounded-lg border border-[#E2E5EA] bg-white text-xs text-[#111318] focus:outline-none focus:border-[#2557D6]"
                          />
                        </div>
                      ))}
                    </div>
                  )}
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
                    <span>保存艺人档案</span>
                  </button>
                </div>
              </form>
            )}

            {/* Artist Header Banner + Collection Progress */}
            {(() => {
              const artistBannerCover =
                activeProfile.coverImage ||
                ownedByArtist.find((v) => v.coverImage)?.coverImage ||
                "";
              return (
                <div className="bg-white border border-[#E2E5EA] rounded-2xl p-5 md:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                  <div className="flex items-start gap-4 min-w-0">
                    {artistBannerCover && (
                      <div className="w-20 h-20 md:w-24 md:h-24 rounded-xl overflow-hidden border border-[#E2E5EA] bg-[#EBEDF0] shrink-0">
                        <CoverImage
                          src={artistBannerCover}
                          alt={activeProfile.name}
                          title={activeProfile.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    <div className="space-y-2 min-w-0">
                      <h1 className="font-display text-2xl md:text-4xl font-bold text-[#111318] tracking-tight">
                        {activeProfile.name}
                      </h1>
                      {(activeProfile.birthDate || activeProfile.deathDate) ? (
                        <p className="text-sm font-medium text-[#272B33] tabular-nums">
                          {[
                            activeProfile.birthDate ? `出生 / 成立：${activeProfile.birthDate}` : "",
                            activeProfile.deathDate ? `逝世 / 状态：${activeProfile.deathDate}` : "",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      ) : (
                        <p className="text-xs text-[#8D95A5]">
                          暂未记录出生/死亡日期，点击右上角「刷新档案」即可自动补全
                        </p>
                      )}
                      <p className="text-sm text-[#5B6270] tabular-nums">
                        {[
                          activeProfile.origin,
                          ...activeProfile.primaryGenres,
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
                    核心专辑集碟进度
                  </span>
                  <div className="font-mono font-semibold tabular-nums text-[#111318] flex items-center gap-1 min-w-0">
                    <span>已收录 {ownedCount} /</span>
                    <button
                      type="button"
                      onClick={() => {
                        setTotalAlbumsDraft(String(displayTotalCount));
                        setIsEditingTotalAlbums((prev) => !prev);
                      }}
                      title="点击修改核心专辑总张数"
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-[#E2E5EA] bg-white hover:border-[#2557D6] text-[#2557D6] transition-colors cursor-pointer"
                    >
                      <span>{displayTotalCount}</span>
                      <Pencil className="w-3 h-3 shrink-0" />
                    </button>
                    <span>张（{progressPercent}%）</span>
                  </div>
                </div>

                {isEditingTotalAlbums && (
                  <form
                    onSubmit={(e) => void handleSaveTotalAlbums(e)}
                    className="flex items-center gap-1.5 pt-0.5"
                  >
                    <input
                      type="number"
                      min={1}
                      max={9999}
                      inputMode="numeric"
                      value={totalAlbumsDraft}
                      onChange={(e) => setTotalAlbumsDraft(e.target.value)}
                      placeholder="总张数"
                      aria-label="修改核心专辑总张数"
                      className="w-20 min-h-[34px] px-2.5 py-1 rounded-lg border border-[#E2E5EA] bg-white text-xs font-mono tabular-nums text-[#111318] focus:outline-none focus:border-[#2557D6]"
                    />
                    <button
                      type="submit"
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] text-white text-xs font-medium cursor-pointer shrink-0"
                    >
                      确定
                    </button>
                    {activeProfile.customTotalAlbums ? (
                      <button
                        type="button"
                        onClick={() => void handleResetTotalAlbums()}
                        className="min-h-[34px] px-2 py-1 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] text-[11px] font-medium text-[#5B6270] cursor-pointer shrink-0"
                      >
                        自动({totalCount})
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setIsEditingTotalAlbums(false)}
                      aria-label="取消修改总张数"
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
              );
            })()}

            {/* Desktop Split: Left Biography & Timeline | Right Discography Checklist */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Column: Biography & Career Milestones */}
              <div className="lg:col-span-5 space-y-6">
                <div className="bg-white border border-[#E2E5EA] rounded-2xl p-5 md:p-6">
                  <h2 className="font-display text-lg font-semibold text-[#111318] mb-4">
                    生平故事与风格演变
                  </h2>
                  <div className="space-y-4 text-[15px] text-[#272B33] leading-[1.7] max-w-[65ch]">
                    {activeProfile.biography.map((paragraph, idx) => (
                      <p key={idx}>{paragraph}</p>
                    ))}
                  </div>
                </div>

                {activeProfile.milestones.length > 0 && (
                  <div className="bg-white border border-[#E2E5EA] rounded-2xl p-5 md:p-6">
                    <h2 className="font-display text-lg font-semibold text-[#111318] mb-4">
                      重要音乐经历时间线
                    </h2>
                    <ol className="space-y-4 divide-y divide-[#E2E5EA]">
                      {activeProfile.milestones.map((m, idx) => (
                        <li key={idx} className={idx > 0 ? "pt-4" : ""}>
                          <div className="flex items-baseline gap-3">
                            <span className="font-mono text-xs font-semibold tabular-nums text-[#2557D6] shrink-0 w-16">
                              {m.year}
                            </span>
                            <div>
                              <h3 className="text-sm font-semibold text-[#111318]">{m.title}</h3>
                              <p className="text-sm text-[#5B6270] mt-1 leading-relaxed">
                                {m.description}
                              </p>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>

              {/* Right Column: Complete Discography Checklist */}
              <div className="lg:col-span-7 bg-white border border-[#E2E5EA] rounded-2xl overflow-hidden">
                <div className="p-5 md:p-6 border-b border-[#E2E5EA] flex flex-col gap-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg font-semibold text-[#111318]">
                        专辑收录 Check List
                      </h2>
                      <p className="text-xs text-[#5B6270] mt-0.5">
                        自动比对本地黑胶库；支持自由勾选/取消勾选、手动添加或从同系列复制专辑
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setIsAddingAlbum((v) => !v)}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#2557D6] bg-white hover:bg-[#F6F7F8] text-xs font-medium text-[#2557D6] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{isAddingAlbum ? "收起添加" : "手动添加专辑"}</span>
                      </button>

                      <div className="flex items-center gap-1 p-1 bg-[#EBEDF0] rounded-lg">
                        <button
                          type="button"
                          onClick={() => setChecklistFilter("all")}
                          className={`min-h-[36px] px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                            checklistFilter === "all"
                              ? "bg-white text-[#111318] shadow-xs"
                              : "text-[#5B6270]"
                          }`}
                        >
                          全部 ({totalCount})
                        </button>
                        <button
                          type="button"
                          onClick={() => setChecklistFilter("owned")}
                          className={`min-h-[36px] px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                            checklistFilter === "owned"
                              ? "bg-white text-[#111318] shadow-xs"
                              : "text-[#5B6270]"
                          }`}
                        >
                          已收录 ({ownedCount})
                        </button>
                        <button
                          type="button"
                          onClick={() => setChecklistFilter("missing")}
                          className={`min-h-[36px] px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                            checklistFilter === "missing"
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
                        sortOrder === "asc"
                          ? "当前升序，点击切换为降序"
                          : "当前降序，点击切换为升序"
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

                  {isAddingAlbum && (
                    <form
                      onSubmit={(e) => void handleAddManualAlbum(e)}
                      className="mt-1 p-4 rounded-xl bg-[#F6F7F8] border border-[#E2E5EA] space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#111318] inline-flex items-center gap-1.5">
                          <Copy className="w-3.5 h-3.5 text-[#2557D6]" />
                          <span>手动添加专辑到 Check List</span>
                        </span>
                      </div>

                      {(copyableTemplates.artistShelfVinyls.length > 0 ||
                        copyableTemplates.seriesVolumes.length > 0 ||
                        copyableTemplates.existingDiscItems.length > 0) && (
                        <div>
                          <label className="block text-xs font-medium text-[#5B6270] mb-1">
                            从同系列 / 本地唱片快速复制（可选）
                          </label>
                          <select
                            value={copyTemplateKey}
                            onChange={(e) => handleSelectCopyTemplate(e.target.value)}
                            className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white text-xs text-[#111318] focus:outline-none focus:border-[#2557D6]"
                          >
                            <option value="">— 选择要复制的专辑模板（可继续修改）—</option>
                            {copyableTemplates.seriesVolumes.length > 0 && (
                              <optgroup label="同系列合辑已缓存分卷">
                                {copyableTemplates.seriesVolumes.map((tpl) => (
                                  <option key={tpl.key} value={tpl.key}>
                                    {tpl.label}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            {copyableTemplates.artistShelfVinyls.length > 0 && (
                              <optgroup label="本地黑胶架已收录唱片">
                                {copyableTemplates.artistShelfVinyls.map((tpl) => (
                                  <option key={tpl.key} value={tpl.key}>
                                    {tpl.label}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            {copyableTemplates.existingDiscItems.length > 0 && (
                              <optgroup label="当前列表已有专辑（复制为再版/特别版）">
                                {copyableTemplates.existingDiscItems.map((tpl) => (
                                  <option key={tpl.key} value={tpl.key}>
                                    {tpl.label}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                          </select>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                        <div className="sm:col-span-2">
                          <label className="block text-xs text-[#5B6270] mb-1">
                            专辑名称 *
                          </label>
                          <input
                            type="text"
                            required
                            value={newAlbumTitle}
                            onChange={(e) => setNewAlbumTitle(e.target.value)}
                            placeholder="例如：Kind of Blue (Mono Edition)"
                            className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white text-sm text-[#111318]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#5B6270] mb-1">
                            发行年份
                          </label>
                          <input
                            type="text"
                            value={newAlbumYear}
                            onChange={(e) => setNewAlbumYear(e.target.value)}
                            placeholder="1959"
                            className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white text-sm text-[#111318]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#5B6270] mb-1">
                            专辑类型
                          </label>
                          <input
                            type="text"
                            value={newAlbumType}
                            onChange={(e) => setNewAlbumType(e.target.value)}
                            placeholder="录音室专辑 / 现场"
                            className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white text-sm text-[#111318]"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs text-[#5B6270] mb-1">
                          备注 / 亮点说明
                        </label>
                        <input
                          type="text"
                          value={newAlbumDesc}
                          onChange={(e) => setNewAlbumDesc(e.target.value)}
                          placeholder="一句话记录版本特点、收录曲目或想收原因..."
                          className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white text-sm text-[#111318]"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <label className="inline-flex items-center gap-2 text-xs font-medium text-[#111318] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newAlbumOwned}
                            onChange={(e) => setNewAlbumOwned(e.target.checked)}
                            className="w-4 h-4 accent-[#2557D6] rounded"
                          />
                          <span>同时勾选为「已拥有」</span>
                        </label>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setIsAddingAlbum(false)}
                            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#E2E5EA] bg-white text-xs font-medium text-[#5B6270] cursor-pointer"
                          >
                            取消
                          </button>
                          <button
                            type="submit"
                            className="min-h-[38px] px-4 py-1.5 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] text-white text-xs font-medium cursor-pointer"
                          >
                            保存到列表
                          </button>
                        </div>
                      </div>
                    </form>
                  )}
                </div>

                {visibleChecklist.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[#5B6270]">
                    当前筛选条件下暂无专辑记录。
                  </div>
                ) : (
                  <ul className="divide-y divide-[#E2E5EA]">
                    {visibleChecklist.map((item) => {
                      const matched = item.matchedVinyl;
                      const descLine = (item.description || "").trim();
                      return (
                        <li
                          key={item.id}
                          className={`px-4 py-3 md:px-6 transition-colors ${
                            item.isOwned
                              ? "bg-[#F9FAFB]"
                              : "bg-white hover:bg-[#F6F7F8]/60"
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {/* Interactive Checkbox (works for both auto-matched and manual items) */}
                            <button
                              type="button"
                              onClick={() => void handleToggleOwnedState(item.id, Boolean(matched))}
                              title={
                                item.isOwned
                                  ? "点击取消勾选（标记为未收录）"
                                  : matched && item.excludedAutoMatch
                                    ? "点击恢复自动匹配勾选"
                                    : "点击勾选为已拥有"
                              }
                              aria-label={`${item.displayTitle} ${item.isOwned ? "已收录" : "未收录"}`}
                              className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                                item.isOwned
                                  ? "bg-[#2557D6] border-[#2557D6] text-white hover:bg-[#1D46B3]"
                                  : "bg-white border-[#CBD5E1] hover:border-[#2557D6]"
                              }`}
                            >
                              {item.isOwned && <Check className="w-3.5 h-3.5" strokeWidth={2.5} />}
                            </button>

                            {matched ? (
                              <button
                                type="button"
                                onClick={() => onSelectVinyl(matched)}
                                className="w-10 h-10 rounded-md overflow-hidden border border-[#E2E5EA] shrink-0 cursor-pointer"
                              >
                                <CoverImage
                                  src={matched.coverImage}
                                  alt={item.displayTitle}
                                  compact
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            ) : (
                              <div className="w-10 h-10 rounded-md overflow-hidden border border-[#E2E5EA] shrink-0">
                                <CoverImage
                                  src={undefined}
                                  alt={item.displayTitle}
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
                                      title={item.displayTitle}
                                      className="block w-full truncate text-left text-sm leading-5 font-semibold text-[#111318] hover:text-[#2557D6] hover:underline cursor-pointer"
                                    >
                                      {item.displayTitle}
                                    </button>
                                  ) : (
                                    <p
                                      title={item.displayTitle}
                                      className="truncate text-sm leading-5 font-semibold text-[#111318]"
                                    >
                                      {item.displayTitle}
                                    </p>
                                  )}
                                </div>

                                <div className="shrink-0 flex items-center gap-1">
                                  {confirmDeleteDiscId === item.id ? (
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteDiscId(null)}
                                        className="min-h-[28px] px-2 py-0.5 rounded border border-[#E2E5EA] bg-white text-[11px] text-[#111318] cursor-pointer"
                                      >
                                        取消
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void handleRemoveDiscographyItem(item.id)}
                                        className="min-h-[28px] px-2 py-0.5 rounded bg-[#DC2626] text-white text-[11px] font-medium cursor-pointer"
                                      >
                                        移出
                                      </button>
                                      {matched && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleRemoveDiscographyItem(
                                              item.id,
                                              matched.id,
                                              true
                                            )
                                          }
                                          className="min-h-[28px] px-2 py-0.5 rounded bg-[#991B1B] text-white text-[11px] font-medium cursor-pointer"
                                        >
                                          并删
                                        </button>
                                      )}
                                    </div>
                                  ) : (
                                    <>
                                      {!item.isOwned && (
                                        <>
                                          <button
                                            type="button"
                                            disabled={item.inWishlist}
                                            onClick={() =>
                                              void onAddToWishlist({
                                                title: item.displayTitle,
                                                artist: activeProfile.name,
                                                year: item.year,
                                                genre: activeProfile.primaryGenres[0] || "Vinyl",
                                                reason: item.description,
                                              })
                                            }
                                            className={`min-h-[28px] px-2 py-0.5 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                                              item.inWishlist
                                                ? "bg-[#F6F7F8] border-[#E2E5EA] text-[#5B6270] cursor-default"
                                                : "bg-white border-[#E2E5EA] hover:bg-[#F6F7F8] text-[#111318]"
                                            }`}
                                          >
                                            {item.inWishlist ? (
                                              <BookmarkCheck className="w-3 h-3 text-[#2557D6]" />
                                            ) : (
                                              <Bookmark className="w-3 h-3" />
                                            )}
                                            <span className="hidden sm:inline">
                                              {item.inWishlist ? "已想收" : "想收"}
                                            </span>
                                          </button>

                                          <button
                                            type="button"
                                            onClick={() =>
                                              onOpenCaptureForAlbum({
                                                title: item.displayTitle,
                                                artist: activeProfile.name,
                                                year: item.year,
                                                genre: activeProfile.primaryGenres[0] || "Jazz",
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
                                            setConfirmDeleteDiscId(item.id);
                                          } else {
                                            void handleRemoveDiscographyItem(item.id);
                                          }
                                        }}
                                        title="从专辑清单移除"
                                        aria-label={`移除 ${item.displayTitle}`}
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
                                {item.isOwned ? (
                                  <>
                                    <span className="font-medium text-[#15803D]">
                                      {item.isAutoMatched && matched
                                        ? `✓ 已听 ${matched.playCount} 次`
                                        : "✓ 已手动标记拥有"}
                                    </span>
                                    {descLine ? ` · ${descLine}` : ""}
                                  </>
                                ) : matched && item.excludedAutoMatch ? (
                                  <>
                                    <span className="text-[#8D95A5]">已取消勾选</span>
                                    {descLine ? ` · ${descLine}` : ""}
                                  </>
                                ) : (
                                  descLine || "待收集专辑"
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
            </div>
          </div>
        ) : !fetchError ? (
          <div className="mt-8 py-16 bg-white border border-[#E2E5EA] rounded-2xl flex flex-col items-center text-center px-4">
            <Loader2 className="w-8 h-8 text-[#2557D6] animate-spin mb-3" />
            <h2 className="font-display text-lg font-semibold text-[#111318]">
              正在准备 {selectedArtistName} 的档案资料
            </h2>
            <p className="text-sm text-[#5B6270] mt-1">
              若长时间未自动加载，请点击下方按钮手动重试
            </p>
            <button
              type="button"
              onClick={() => void fetchArtistProfile(selectedArtistName, true)}
              className="mt-4 min-h-[40px] px-4 py-2 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>立即生成档案</span>
            </button>
          </div>
        ) : null}
      </section>
    );
  }

  // Mode C: Recognizing artist directly from uploaded cover image
  if (!selectedArtistName && pendingCoverImage) {
    return (
      <section className="max-w-7xl mx-auto px-4 md:px-6 py-5 md:py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E2E5EA]">
          <button
            type="button"
            onClick={() => {
              setPendingCoverImage(null);
              setFetchError(null);
            }}
            className="min-h-[44px] px-3 -ml-3 rounded-lg text-sm font-medium text-[#5B6270] hover:text-[#111318] hover:bg-[#EBEDF0] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>返回艺术家列表</span>
          </button>
        </div>

        {fetchError ? (
          <div className="py-12 bg-white border border-[#E2E5EA] rounded-2xl flex flex-col items-center text-center px-4 space-y-4">
            <div className="w-32 h-32 rounded-xl overflow-hidden border border-[#E2E5EA]">
              <img
                src={pendingCoverImage}
                alt="上传的黑胶封面"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="max-w-md space-y-1">
              <p className="text-sm font-semibold text-[#991B1B]">{fetchError}</p>
              <p className="text-xs text-[#5B6270]">
                可重新尝试识图，或直接返回后输入艺人名称新建档案
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void recognizeArtistFromCover(pendingCoverImage)}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-[#2557D6] hover:bg-[#1D46B3] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>重新识别封面</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingCoverImage(null);
                  setFetchError(null);
                }}
                className="min-h-[40px] px-4 py-2 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] text-xs font-medium text-[#111318] cursor-pointer"
              >
                返回列表
              </button>
            </div>
          </div>
        ) : (
          <div className="py-16 bg-white border border-[#E2E5EA] rounded-2xl flex flex-col items-center text-center px-4">
            <div className="w-36 h-36 rounded-xl overflow-hidden border border-[#E2E5EA] mb-5">
              <img
                src={pendingCoverImage}
                alt="上传的黑胶封面预览"
                className="w-full h-full object-cover"
              />
            </div>
            <Loader2 className="w-8 h-8 text-[#2557D6] animate-spin mb-3" />
            <h2 className="font-display text-lg font-semibold text-[#111318]">
              正在通过封面识别艺人并生成档案
            </h2>
            <p className="text-sm text-[#5B6270] mt-1">
              正在识别专辑音乐人、生平历程与代表作清单，并比对你的本地曲库
            </p>
          </div>
        )}
      </section>
    );
  }

  // Mode S: Compilation Series Catalog & Cover-to-Table Checklist
  if (selectedSeriesTarget || (!selectedArtistName && subMode === "series")) {
    return (
      <section className="max-w-7xl mx-auto px-4 md:px-6 py-5 md:py-8">
        {!selectedSeriesTarget && (
          <>
            <div className="pb-4 border-b border-[#E2E5EA]">
              <h1 className="font-display text-2xl md:text-3xl font-bold text-[#111318] tracking-tight">
                艺人档案与合辑系列
              </h1>
              <p className="mt-1 text-sm text-[#5B6270]">
                针对无固定单一作者的系列合辑黑胶，支持传封面识系列并生成全套收集对照表
              </p>
            </div>

            <div className="mt-4 mb-5 grid grid-cols-2 gap-1 p-1 bg-[#EBEDF0] rounded-xl w-full">
              <button
                type="button"
                onClick={() => setSubMode("artists")}
                className="w-full min-h-[42px] px-3 py-1.5 rounded-lg text-xs font-medium text-[#5B6270] hover:text-[#111318] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>个人 / 乐队（{artistDirectory.length}）</span>
              </button>
              <button
                type="button"
                onClick={() => setSubMode("series")}
                className="w-full min-h-[42px] px-3 py-1.5 rounded-lg text-xs font-medium bg-white text-[#111318] shadow-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
              >
                <Layers className="w-3.5 h-3.5 shrink-0 text-[#2557D6]" />
                <span>合辑系列（{compilationCount + cachedSeries.length}）</span>
              </button>
            </div>
          </>
        )}

        <SeriesCatalogView
          vinyls={vinyls}
          cachedSeries={cachedSeries}
          hiddenSeriesKeys={hiddenSeriesKeys}
          wishlist={wishlist}
          selectedSeriesTarget={selectedSeriesTarget}
          onSelectSeriesTarget={onSelectSeriesTarget}
          onSaveSeriesProfile={onSaveSeriesProfile}
          onDeleteSeries={onDeleteSeries}
          onDeleteVinyl={onDeleteVinyl}
          onLinkVinylToSeries={onLinkVinylToSeries}
          onSelectVinyl={onSelectVinyl}
          onAddToWishlist={onAddToWishlist}
          onOpenCaptureForAlbum={onOpenCaptureForAlbum}
          hideTopHeading={!selectedSeriesTarget}
        />
      </section>
    );
  }

  // Mode A: Artist Index Directory
  return (
    <section className="max-w-7xl mx-auto px-4 md:px-6 py-5 md:py-8">
      <input
        ref={newArtistCoverUploadRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handleNewArtistCoverUpload(e)}
        className="hidden"
      />

      {/* Top Page Title (consistent across all tabs) */}
      <div className="pb-4 border-b border-[#E2E5EA]">
        <h1 className="font-display text-2xl md:text-3xl font-bold text-[#111318] tracking-tight">
          艺人档案与合辑系列
        </h1>
        <p className="mt-1 text-sm text-[#5B6270]">
          查看音乐人生平经历、传封面识艺人建档，并与你的本地曲库自动比对全碟收录进度
        </p>
      </div>

      {/* 50% / 50% Sub-mode Switcher directly below header */}
      <div className="mt-4 grid grid-cols-2 gap-1 p-1 bg-[#EBEDF0] rounded-xl w-full">
        <button
          type="button"
          onClick={() => setSubMode("artists")}
          className="w-full min-h-[42px] px-3 py-1.5 rounded-lg text-xs font-medium bg-white text-[#111318] shadow-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
        >
          <Users className="w-3.5 h-3.5 shrink-0 text-[#2557D6]" />
          <span>个人 / 乐队（{artistDirectory.length}）</span>
        </button>
        <button
          type="button"
          onClick={() => setSubMode("series")}
          className="w-full min-h-[42px] px-3 py-1.5 rounded-lg text-xs font-medium text-[#5B6270] hover:text-[#111318] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
        >
          <Layers className="w-3.5 h-3.5 shrink-0" />
          <span>合辑系列（{compilationCount + cachedSeries.length}）</span>
        </button>
      </div>

      {/* Creation Bar: Cover-to-Artist + Name Input + 新建 */}
      <div className="mt-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pb-4 border-b border-[#E2E5EA]">
        <p className="text-xs text-[#5B6270] hidden lg:block">
          上传任意黑胶封面识别艺人，或直接输入艺术家名新建档案
        </p>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full lg:w-auto">
          <button
            type="button"
            disabled={isLoading}
            onClick={() => newArtistCoverUploadRef.current?.click()}
            className="min-h-[44px] px-4 py-2 rounded-lg border border-[#2557D6] bg-white hover:bg-[#F6F7F8] disabled:opacity-50 text-[#2557D6] text-sm font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <ImagePlus className="w-4 h-4 shrink-0" />
            <span>传封面识艺人</span>
          </button>

          <form onSubmit={handleLookupSubmit} className="flex items-center gap-2 flex-1">
            <input
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="输入任意艺术家名称新建档案..."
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

      {fetchError && (
        <div className="mt-4 p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs flex items-center justify-between gap-3">
          <span>{fetchError}</span>
          <button
            type="button"
            onClick={() => setFetchError(null)}
            className="text-[#991B1B] hover:underline shrink-0 cursor-pointer"
          >
            关闭
          </button>
        </div>
      )}

      {artistDirectory.length > 0 && (
        <div className="mt-4 space-y-3">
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
                  placeholder="在已归档艺人的列表中筛选..."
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

            {uncachedArtists.length > 0 && (
              <button
                type="button"
                disabled={Boolean(batchCachingProgress)}
                onClick={() => void handleBatchCacheAll()}
                className="min-h-[44px] px-4 py-2 rounded-lg border border-[#E2E5EA] bg-white hover:bg-[#EBEDF0] disabled:opacity-60 text-sm font-medium text-[#111318] inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                {batchCachingProgress ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#2557D6]" />
                    <span className="tabular-nums">
                      正在离线缓存 ({batchCachingProgress.done}/{batchCachingProgress.total})
                    </span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4 text-[#2557D6]" />
                    <span className="tabular-nums">
                      一键离线缓存全部档案（{uncachedArtists.length} 位）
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
              aria-label="艺人列表视图切换"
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
                  setDirectoryPageSize(Number(e.target.value) as DirectoryPageSizeOption)
                }
                className="min-h-[42px] px-2.5 py-1.5 rounded-lg border border-[#E2E5EA] bg-white text-xs sm:text-sm text-[#111318] focus:outline-none focus:border-[#2557D6] cursor-pointer"
              >
                <option value={20}>20 张/页</option>
                <option value={50}>50 张/页</option>
                <option value={100}>100 张/页</option>
                <option value={0}>全部显示</option>
              </select>

              <select
                aria-label="艺人排序方式"
                value={directorySortMode}
                onChange={(e) => setDirectorySortMode(e.target.value as DirectorySortMode)}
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
        <div className="mt-8 py-14 text-center bg-white border border-[#E2E5EA] rounded-2xl px-4">
          <Users className="w-10 h-10 text-[#8D95A5] mx-auto mb-3" />
          <p className="text-base font-semibold text-[#111318]">还没有可展示的艺术家</p>
          <p className="text-sm text-[#5B6270] mt-1">
            先拍照添加黑胶唱片，点击上方「传封面识艺人」，或输入音乐人姓名新建档案
          </p>
        </div>
      ) : (
        <>
          {directoryLayout === "list" ? (
            <div className="mt-5 bg-white border border-[#E2E5EA] rounded-2xl divide-y divide-[#E2E5EA] overflow-hidden">
              {pagedDirectory.map((item) => {
                const cached = findCachedArtist(item.name);
                const hasValidCache = isProfileValid(cached);
                const reconciledCard = hasValidCache
                  ? reconcileArtistWithVinyls(cached, vinyls)
                  : null;
                const totalCore = reconciledCard
                  ? cached?.customTotalAlbums && cached.customTotalAlbums > 0
                    ? Math.floor(cached.customTotalAlbums)
                    : reconciledCard.totalCount
                  : 0;
                const ownedNum = reconciledCard ? reconciledCard.ownedCount : item.ownedCount;
                const isConfirming = confirmDeleteArtistKey === item.artistKey;
                return (
                  <div key={item.artistKey} className="px-4 py-3 hover:bg-[#F6F7F8] transition-colors">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectArtistName(item.name)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                      >
                        <div className="w-11 h-11 rounded-lg overflow-hidden bg-[#EBEDF0] border border-[#E2E5EA] shrink-0">
                          <CoverImage
                            src={cached?.coverImage || item.covers[0]}
                            alt={item.name}
                            title={item.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <h2 className="font-display text-sm font-semibold text-[#111318] group-hover:text-[#2557D6] truncate">
                              {item.name}
                            </h2>
                            <span
                              className={`text-[11px] shrink-0 ${
                                hasValidCache ? "text-[#15803D]" : "text-[#8D95A5]"
                              }`}
                            >
                              {hasValidCache ? "已缓存" : "待缓存"}
                            </span>
                          </div>
                          <p className="text-xs text-[#5B6270] mt-0.5 tabular-nums truncate">
                            已收 {ownedNum} 张 · 累计听 {item.totalSpins} 次
                            {totalCore > 0 ? ` · 核心共 ${totalCore} 张` : ""}
                            {item.genres.size > 0 ? ` · ${Array.from(item.genres).join(" / ")}` : ""}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDeleteArtistKey((prev) =>
                              prev === item.artistKey ? null : item.artistKey
                            )
                          }
                          aria-label={`删除歌手 ${item.name}`}
                          title="从档案移除"
                          className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-[#8D95A5] hover:text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectArtistName(item.name)}
                          aria-label={`查看 ${item.name}`}
                          className="min-w-[32px] min-h-[38px] flex items-center justify-center text-[#8D95A5] hover:text-[#2557D6] cursor-pointer"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {isConfirming && (
                      <div className="mt-2.5 pt-2.5 border-t border-[#E2E5EA] flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs text-[#991B1B] font-medium">移出歌手档案？</span>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteArtistKey(null)}
                            className="min-h-[34px] px-2.5 py-1 rounded-md border border-[#E2E5EA] bg-white text-xs text-[#111318] cursor-pointer"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteArtistKey(null);
                              void onDeleteArtist(item.artistKey, item.name, false);
                            }}
                            className="min-h-[34px] px-2.5 py-1 rounded-md bg-[#DC2626] text-white text-xs font-medium cursor-pointer"
                          >
                            {item.ownedCount > 0 ? "仅移出档案" : "删除"}
                          </button>
                          {item.ownedCount > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteArtistKey(null);
                                void onDeleteArtist(item.artistKey, item.name, true);
                              }}
                              className="min-h-[34px] px-2.5 py-1 rounded-md bg-[#991B1B] text-white text-xs font-medium cursor-pointer"
                            >
                              并删 {item.ownedCount} 张唱片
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
              className={`mt-6 grid ${
                directoryLayout === "single"
                  ? "grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
                  : directoryLayout === "grid2"
                    ? "grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5"
                    : directoryLayout === "grid3"
                      ? "grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-4"
                      : "grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2 sm:gap-3"
              }`}
            >
              {pagedDirectory.map((item) => {
                const cached = findCachedArtist(item.name);
                const hasValidCache = isProfileValid(cached);
                const reconciledCard = hasValidCache
                  ? reconcileArtistWithVinyls(cached, vinyls)
                  : null;
                const totalCore = reconciledCard
                  ? cached?.customTotalAlbums && cached.customTotalAlbums > 0
                    ? Math.floor(cached.customTotalAlbums)
                    : reconciledCard.totalCount
                  : 0;
                const ownedNum = reconciledCard ? reconciledCard.ownedCount : item.ownedCount;
                const isConfirming = confirmDeleteArtistKey === item.artistKey;
                const isSingle = directoryLayout === "single";
                const isGrid2 = directoryLayout === "grid2";
                const isGrid3 = directoryLayout === "grid3";
                const isGrid4 = directoryLayout === "grid4";

                return (
                  <article
                    key={item.artistKey}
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
                        onClick={() => onSelectArtistName(item.name)}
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
                          src={cached?.coverImage || item.covers[0]}
                          alt={item.name}
                          title={item.name}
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
                          onClick={() => onSelectArtistName(item.name)}
                          className="text-left w-full cursor-pointer"
                        >
                          <h2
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
                            {item.name}
                          </h2>
                        </button>

                        {isGrid4 ? (
                          <p className="mt-0.5 text-[10px] sm:text-[11px] text-[#5B6270] truncate tabular-nums">
                            {ownedNum}张 · {item.totalSpins}次
                          </p>
                        ) : isGrid3 ? (
                          <p className="mt-0.5 text-[11px] text-[#5B6270] truncate tabular-nums">
                            已收 {ownedNum} 张 · {item.totalSpins} 次
                          </p>
                        ) : (
                          <>
                            <p className="mt-1 text-xs text-[#5B6270] truncate tabular-nums">
                              已收 {ownedNum} 张 · 累计听 {item.totalSpins} 次
                              {totalCore > 0 ? ` · 核心共 ${totalCore} 张` : ""}
                            </p>
                            <p className="mt-0.5 text-[11px] sm:text-xs truncate">
                              <span
                                className={hasValidCache ? "text-[#15803D]" : "text-[#8D95A5]"}
                              >
                                {hasValidCache ? "已本地缓存" : "点击下载并缓存"}
                              </span>
                              {item.genres.size > 0 && (
                                <span className="text-[#8D95A5]">
                                  {" · "}
                                  {Array.from(item.genres).join(" / ")}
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
                            onClick={() => setConfirmDeleteArtistKey(null)}
                            className="min-h-[28px] px-1.5 py-0.5 rounded border border-[#E2E5EA] bg-white text-[10px] sm:text-[11px] text-[#111318] cursor-pointer"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteArtistKey(null);
                              void onDeleteArtist(item.artistKey, item.name, false);
                            }}
                            className="min-h-[28px] px-1.5 py-0.5 rounded bg-[#DC2626] text-white text-[10px] sm:text-[11px] font-medium cursor-pointer"
                          >
                            {item.ownedCount > 0 ? "移出" : "删除"}
                          </button>
                          {item.ownedCount > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteArtistKey(null);
                                void onDeleteArtist(item.artistKey, item.name, true);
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
                              hasValidCache ? "text-[#15803D]" : "text-[#8D95A5]"
                            } ${isGrid4 ? "text-[10px]" : "text-[11px]"}`}
                          >
                            {isGrid4 || isGrid3
                              ? hasValidCache
                                ? "已缓存"
                                : "待缓存"
                              : totalCore > 0
                                ? `进度 ${ownedNum}/${totalCore}`
                                : `已收 ${ownedNum} 张`}
                          </span>

                          <div className="flex items-center shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDeleteArtistKey((prev) =>
                                  prev === item.artistKey ? null : item.artistKey
                                )
                              }
                              aria-label={`删除歌手 ${item.name}`}
                              title="从档案移除"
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
                                onClick={() => onSelectArtistName(item.name)}
                                aria-label={`查看 ${item.name}`}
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
                ? `当前展示全部 ${filteredDirectory.length} 位艺人`
                : `第 ${safeDirectoryPage} / ${totalDirectoryPages} 页 · 显示第 ${dirRangeStart}–${dirRangeEnd} 位（共 ${filteredDirectory.length} 位）`}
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
    </section>
  );
}
