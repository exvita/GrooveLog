import { useCallback, useEffect, useRef, useState } from "react";
import { AmbientEffects } from "./components/AmbientEffects";
import { ApiSettingsModal } from "./components/ApiSettingsModal";
import { ArtistProfileView, reconcileArtistWithVinyls } from "./components/ArtistProfileView";
import { BackupModal } from "./components/BackupModal";
import { CaptureDrawer } from "./components/CaptureDrawer";
import { OfflineBanner } from "./components/PWAInstallButton";
import { RecommendationsView } from "./components/RecommendationsView";
import {
  isSeriesProfileValid,
  reconcileSeriesWithVinyls,
} from "./components/SeriesCatalogView";
import type { SeriesTarget } from "./components/SeriesCatalogView";
import { SettingsView } from "./components/SettingsView";
import { StatsView } from "./components/StatsView";
import { TopBarAndNav } from "./components/TopBarAndNav";
import { VinylDetailDrawer } from "./components/VinylDetailDrawer";
import { VinylShelfView } from "./components/VinylShelfView";
import {
  apiFetch,
  safeReadJsonResponse,
  getActiveApiSummaryLabel,
  hasCustomApiConfig,
} from "./lib/apiClient";
import {
  applyThemeToDocument,
  clearThemeMedia,
  getCurrentChineseZodiacInfo,
  getDefaultThemeSettings,
  getThemeMedia,
  loadThemeSettings,
  saveThemeMedia,
  saveThemeSettings,
} from "./lib/theme";
import type { ThemeSettings } from "./lib/theme";
import { ThemeRuntimeContext } from "./lib/themeContext";
import {
  addListeningLog,
  clearAllDatabaseStores,
  createId,
  deleteArtistProfile,
  deleteListeningLog,
  deleteSeriesProfile,
  deleteVinylAndLogs,
  deleteWishlistItem,
  getAllArtists,
  getAllLogs,
  getAllSeries,
  getAllVinyls,
  getAllWishlist,
  getCachedRecommendations,
  getHiddenArchiveKeys,
  isAlbumTitleMatch,
  isArtistMatch,
  isSeriesNameMatch,
  isVariousArtists,
  normalizeArtistKey,
  normalizeSeriesKey,
  saveArtistProfile,
  saveCachedRecommendations,
  saveSeriesProfile,
  saveVinyl,
  saveWishlistItem,
  setHiddenArchiveKeys,
} from "./lib/db";
import type { CachedRecommendationBundle, HiddenArchiveKeys } from "./lib/db";
import { buildSampleCollection } from "./lib/sampleData";
import type {
  ArtistProfile,
  ListeningLog,
  NavTab,
  RecommendationBundle,
  SeriesProfile,
  SeriesVolumeItem,
  VinylRecord,
  WishlistItem,
} from "./types/vinyl";

function isValidArtistRecord(profile: ArtistProfile | undefined): boolean {
  if (!profile) return false;
  if (!profile.name || /WAIT!|Do NOT include|```/i.test(profile.name)) return false;
  if (!Array.isArray(profile.biography) || profile.biography.length === 0) return false;
  if (!Array.isArray(profile.discography) || profile.discography.length === 0) return false;
  return true;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>("shelf");
  const [isLoaded, setIsLoaded] = useState(false);

  const [vinyls, setVinyls] = useState<VinylRecord[]>([]);
  const [logs, setLogs] = useState<ListeningLog[]>([]);
  const [artists, setArtists] = useState<ArtistProfile[]>([]);
  const [seriesList, setSeriesList] = useState<SeriesProfile[]>([]);
  const [hiddenKeys, setHiddenKeys] = useState<HiddenArchiveKeys>({
    artists: [],
    series: [],
  });
  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);

  const [selectedVinylId, setSelectedVinylId] = useState<string | null>(null);
  const [selectedArtistName, setSelectedArtistName] = useState<string | null>(null);
  const [selectedSeriesTarget, setSelectedSeriesTarget] =
    useState<SeriesTarget | null>(null);
  const [recommendationBundle, setRecommendationBundle] =
    useState<CachedRecommendationBundle | null>(null);
  const [ambientPick, setAmbientPick] = useState<{
    vinylId: string;
    blurb: string;
  } | null>(null);

  const [isCaptureOpen, setIsCaptureOpen] = useState(false);
  const [pendingCaptureFile, setPendingCaptureFile] = useState<File | null>(null);
  const [isManualCapture, setIsManualCapture] = useState(false);
  const [capturePrefill, setCapturePrefill] = useState<{
    title?: string;
    artist?: string;
    year?: string;
    genre?: string;
    isCompilation?: boolean;
    seriesName?: string;
  } | null>(null);
  const [isBackupOpen, setIsBackupOpen] = useState(false);
  const [isApiSettingsOpen, setIsApiSettingsOpen] = useState(false);
  const [hasCustomApi, setHasCustomApi] = useState(() => hasCustomApiConfig());
  const [apiSummaryLabel, setApiSummaryLabel] = useState(() =>
    getActiveApiSummaryLabel()
  );

  const [themeSettings, setThemeSettings] = useState<ThemeSettings>(() =>
    loadThemeSettings()
  );
  const [customBgUrl, setCustomBgUrl] = useState<string | null>(null);
  const [systemDarkTick, setSystemDarkTick] = useState(0);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const vinylsRef = useRef<VinylRecord[]>([]);

  const resolvedPalette = applyThemeToDocument(themeSettings);

  useEffect(() => {
    saveThemeSettings(themeSettings);
    applyThemeToDocument(themeSettings);
    if (customBgUrl && themeSettings.hasCustomBgImage) {
      document.documentElement.setAttribute("data-has-bg", "true");
    } else {
      document.documentElement.removeAttribute("data-has-bg");
    }
  }, [themeSettings, customBgUrl, systemDarkTick]);

  useEffect(() => {
    const mql = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mql) return;
    const onChange = () => setSystemDarkTick((t) => t + 1);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    let active = true;
    void getThemeMedia("bgImage").then((bg) => {
      if (!active) return;
      setCustomBgUrl(bg);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    vinylsRef.current = vinyls;
  }, [vinyls]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  const loadAllStores = useCallback(async () => {
    const [v, l, a, s, w, recs, hidden] = await Promise.all([
      getAllVinyls(),
      getAllLogs(),
      getAllArtists(),
      getAllSeries(),
      getAllWishlist(),
      getCachedRecommendations(),
      getHiddenArchiveKeys(),
    ]);
    vinylsRef.current = v;
    setVinyls(v);
    setLogs(l);
    setArtists(a);
    setSeriesList(s);
    setWishlist(w);
    setRecommendationBundle(recs);
    setHiddenKeys(hidden);
    setIsLoaded(true);
  }, []);

  useEffect(() => {
    void loadAllStores();
  }, [loadAllStores]);

  const selectedVinyl = vinyls.find((v) => v.id === selectedVinylId) || null;

  const prefetchArtistProfileInBackground = useCallback(
    async (artistName: string, ownedTitles: string[]) => {
      try {
        const key = normalizeArtistKey(artistName);
        const existing = artists.find(
          (a) => a.artistKey === key || isArtistMatch(a.name, artistName)
        );
        if (isValidArtistRecord(existing)) return;

        const res = await apiFetch("/api/artist/profile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ artistName, ownedTitles }),
        });
        if (!res.ok) return;
        const payload = await safeReadJsonResponse<any>(res);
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
        const profile = reconcileArtistWithVinyls(baseProfile, vinylsRef.current).profile;
        if (isValidArtistRecord(profile)) {
          await saveArtistProfile(profile);
          setArtists((prev) => {
            const exists = prev.some((a) => a.artistKey === profile.artistKey);
            return exists
              ? prev.map((a) => (a.artistKey === profile.artistKey ? profile : a))
              : [profile, ...prev];
          });
        }
      } catch {
        // Silent background warmup; user can still load on demand
      }
    },
    [artists]
  );

  const prefetchSeriesProfileInBackground = useCallback(
    async (record: VinylRecord, ownedTitles: string[]) => {
      try {
        const candidateName = (record.seriesName || "").trim();
        const existing = seriesList.find(
          (s) =>
            (candidateName &&
              (s.seriesKey === normalizeSeriesKey(candidateName) ||
                isSeriesNameMatch(s.seriesName, candidateName) ||
                isAlbumTitleMatch(s.seriesName, candidateName))) ||
            s.volumes.some((vol) => isAlbumTitleMatch(vol.title, record.title))
        );
        if (isSeriesProfileValid(existing)) {
          let nextVinyls = vinylsRef.current;
          if (!record.seriesName && existing.seriesName) {
            const updatedRecord: VinylRecord = {
              ...record,
              isCompilation: true,
              seriesName: existing.seriesName,
            };
            await saveVinyl(updatedRecord);
            nextVinyls = vinylsRef.current.map((v) =>
              v.id === updatedRecord.id ? updatedRecord : v
            );
            vinylsRef.current = nextVinyls;
            setVinyls(nextVinyls);
          }
          const reconciledExisting = reconcileSeriesWithVinyls(existing, nextVinyls);
          if (reconciledExisting.addedVolumes) {
            await saveSeriesProfile(reconciledExisting.profile);
            setSeriesList((prev) =>
              prev.map((s) =>
                s.seriesKey === reconciledExisting.profile.seriesKey
                  ? reconciledExisting.profile
                  : s
              )
            );
          }
          return;
        }

        const res = await apiFetch("/api/series/profile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            seriesName: candidateName || undefined,
            albumTitle: record.title,
            coverImage: record.coverImage?.startsWith("data:image")
              ? record.coverImage
              : undefined,
            ownedTitles,
          }),
        });
        if (!res.ok) return;
        const payload = await safeReadJsonResponse<any>(res);
        const resolvedName = String(
          payload.seriesName || candidateName || record.title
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

        const profile = reconcileSeriesWithVinyls(baseProfile, vinylsRef.current).profile;

        if (isSeriesProfileValid(profile)) {
          await saveSeriesProfile(profile);
          setSeriesList((prev) => {
            const exists = prev.some((s) => s.seriesKey === profile.seriesKey);
            return exists
              ? prev.map((s) => (s.seriesKey === profile.seriesKey ? profile : s))
              : [profile, ...prev];
          });
          if (record.seriesName !== profile.seriesName) {
            const updatedRecord: VinylRecord = {
              ...record,
              isCompilation: true,
              seriesName: profile.seriesName,
            };
            await saveVinyl(updatedRecord);
            const nextVinyls = vinylsRef.current.map((v) =>
              v.id === updatedRecord.id ? updatedRecord : v
            );
            vinylsRef.current = nextVinyls;
            setVinyls(nextVinyls);
          }
        }
      } catch {
        // Silent background warmup
      }
    },
    [seriesList]
  );

  async function handleSaveNewVinyl(draft: Omit<VinylRecord, "id" | "createdAt">) {
    const newRecord: VinylRecord = {
      ...draft,
      id: createId("vinyl"),
      createdAt: Date.now(),
    };
    await saveVinyl(newRecord);
    const updatedVinyls = [newRecord, ...vinylsRef.current];
    vinylsRef.current = updatedVinyls;
    setVinyls(updatedVinyls);

    // Auto-remove matching item from wishlist if the user just acquired it
    const matchingWish = wishlist.find(
      (w) =>
        (isArtistMatch(w.artist, newRecord.artist) ||
          Boolean(newRecord.isCompilation)) &&
        isAlbumTitleMatch(w.title, newRecord.title)
    );
    if (matchingWish) {
      await deleteWishlistItem(matchingWish.id);
      setWishlist((prev) => prev.filter((w) => w.id !== matchingWish.id));
    }

    showToast(`已收录《${newRecord.title}》到唱片架`);

    const isComp = Boolean(
      newRecord.isCompilation ||
        newRecord.seriesName ||
        isVariousArtists(newRecord.artist)
    );

    if (isComp) {
      unhideSeriesIfNeeded({
        seriesName: newRecord.seriesName || "",
        albumTitle: newRecord.title,
      });
      const relatedTitles = updatedVinyls
        .filter(
          (v) =>
            v.id === newRecord.id ||
            (newRecord.seriesName &&
              v.seriesName &&
              normalizeSeriesKey(v.seriesName) ===
                normalizeSeriesKey(newRecord.seriesName))
        )
        .map((v) => v.title);
      setTimeout(() => {
        void prefetchSeriesProfileInBackground(newRecord, relatedTitles);
      }, 2000);
    } else {
      unhideArtistIfNeeded(newRecord.artist);
      // Quietly pre-cache artist biography & discography locally so opening it later is instant
      const ownedTitles = updatedVinyls
        .filter((v) => isArtistMatch(v.artist, newRecord.artist))
        .map((v) => v.title);
      setTimeout(() => {
        void prefetchArtistProfileInBackground(newRecord.artist, ownedTitles);
      }, 2000);
    }
  }

  async function handleSpinVinyl(vinyl: VinylRecord, note?: string) {
    const now = Date.now();
    const latest = vinylsRef.current.find((v) => v.id === vinyl.id) || vinyl;
    const log: ListeningLog = {
      id: createId("log"),
      vinylId: latest.id,
      playedAt: now,
      note,
    };
    const updated: VinylRecord = {
      ...latest,
      playCount: (latest.playCount || 0) + 1,
      lastPlayedAt: now,
    };

    vinylsRef.current = vinylsRef.current.map((v) =>
      v.id === latest.id ? updated : v
    );
    setVinyls(vinylsRef.current);
    setLogs((prev) => [log, ...prev]);

    await Promise.all([saveVinyl(updated), addListeningLog(log)]);
    showToast(`已记录聆听《${latest.title}》（累计 ${updated.playCount} 次）`);
  }

  async function handlePatchVinyl(
    vinylId: string,
    patch: Partial<VinylRecord>,
    silent = false
  ) {
    const latest = vinylsRef.current.find((v) => v.id === vinylId);
    if (!latest) return;
    const merged: VinylRecord = {
      ...latest,
      ...patch,
    };
    vinylsRef.current = vinylsRef.current.map((v) =>
      v.id === vinylId ? merged : v
    );
    setVinyls(vinylsRef.current);
    await saveVinyl(merged);
    if (!silent) {
      showToast("唱片档案已更新");
    }
  }

  async function handleUpdateVinyl(updated: VinylRecord) {
    const latest = vinylsRef.current.find((v) => v.id === updated.id);
    const merged: VinylRecord = latest
      ? {
          ...updated,
          playCount: latest.playCount,
          lastPlayedAt: latest.lastPlayedAt,
        }
      : updated;
    vinylsRef.current = vinylsRef.current.map((v) =>
      v.id === merged.id ? merged : v
    );
    setVinyls(vinylsRef.current);
    await saveVinyl(merged);
    showToast("唱片档案已更新");
  }

  async function handleBatchUpdateGenres(
    sourceGenres: string[],
    targetGenre: string
  ): Promise<number> {
    const cleanTarget = targetGenre.trim();
    if (!cleanTarget || sourceGenres.length === 0) return 0;

    const sourceSet = new Set(sourceGenres);
    const updatedRecords: VinylRecord[] = [];
    const nextVinyls = vinylsRef.current.map((v) => {
      const currentGenre = (v.genre || "Other").trim() || "Other";
      if (sourceSet.has(currentGenre) && currentGenre !== cleanTarget) {
        const next = { ...v, genre: cleanTarget };
        updatedRecords.push(next);
        return next;
      }
      return v;
    });

    if (updatedRecords.length === 0) return 0;

    vinylsRef.current = nextVinyls;
    setVinyls(nextVinyls);
    await Promise.all(updatedRecords.map((item) => saveVinyl(item)));

    if (sourceGenres.length > 1) {
      showToast(
        `已将 ${sourceGenres.length} 个流派合并为「${cleanTarget}」（更新 ${updatedRecords.length} 张唱片）`
      );
    } else {
      showToast(
        `流派已更名为「${cleanTarget}」（更新 ${updatedRecords.length} 张唱片）`
      );
    }
    return updatedRecords.length;
  }

  async function handleDeleteVinyl(vinylId: string) {
    await deleteVinylAndLogs(vinylId);
    vinylsRef.current = vinylsRef.current.filter((v) => v.id !== vinylId);
    setVinyls(vinylsRef.current);
    setLogs((prev) => prev.filter((l) => l.vinylId !== vinylId));
    setSelectedVinylId(null);
    showToast("已从唱片架移除");
  }

  async function handleDeleteLog(logId: string, vinylId: string) {
    await deleteListeningLog(logId);
    setLogs((prev) => prev.filter((l) => l.id !== logId));
    const target = vinylsRef.current.find((v) => v.id === vinylId);
    if (target && target.playCount > 0) {
      const updated = { ...target, playCount: target.playCount - 1 };
      vinylsRef.current = vinylsRef.current.map((v) =>
        v.id === vinylId ? updated : v
      );
      setVinyls(vinylsRef.current);
      await saveVinyl(updated);
    }
  }

  const handleSaveArtistProfile = useCallback(async (profile: ArtistProfile) => {
    await saveArtistProfile(profile);
    setArtists((prev) => {
      const exists = prev.some((a) => a.artistKey === profile.artistKey);
      return exists
        ? prev.map((a) => (a.artistKey === profile.artistKey ? profile : a))
        : [profile, ...prev];
    });
  }, []);

  async function handleDeleteArtist(
    artistKey: string,
    artistName: string,
    alsoDeleteVinyls: boolean
  ) {
    // Delete cached profile(s) matching this artist
    const matchingProfiles = artists.filter(
      (a) => a.artistKey === artistKey || isArtistMatch(a.name, artistName)
    );
    await Promise.all([
      deleteArtistProfile(artistKey),
      ...matchingProfiles.map((p) => deleteArtistProfile(p.artistKey)),
    ]);
    setArtists((prev) =>
      prev.filter(
        (a) => a.artistKey !== artistKey && !isArtistMatch(a.name, artistName)
      )
    );

    if (alsoDeleteVinyls) {
      const toDelete = vinyls.filter((v) => isArtistMatch(v.artist, artistName));
      await Promise.all(toDelete.map((v) => deleteVinylAndLogs(v.id)));
      const deleteIds = new Set(toDelete.map((v) => v.id));
      setVinyls((prev) => prev.filter((v) => !deleteIds.has(v.id)));
      setLogs((prev) => prev.filter((l) => !deleteIds.has(l.vinylId)));
      if (selectedVinylId && deleteIds.has(selectedVinylId)) {
        setSelectedVinylId(null);
      }
      showToast(`已移除「${artistName}」档案及其 ${toDelete.length} 张唱片`);
    } else {
      const hasRemainingVinyls = vinyls.some((v) =>
        isArtistMatch(v.artist, artistName)
      );
      if (hasRemainingVinyls && !hiddenKeys.artists.includes(artistKey)) {
        const nextHidden: HiddenArchiveKeys = {
          ...hiddenKeys,
          artists: [...hiddenKeys.artists, artistKey],
        };
        setHiddenKeys(nextHidden);
        await setHiddenArchiveKeys(nextHidden);
      }
      showToast(`已将「${artistName}」移出艺术家档案`);
    }
  }

  const handleSaveSeriesProfile = useCallback(async (profile: SeriesProfile) => {
    await saveSeriesProfile(profile);
    setSeriesList((prev) => {
      const exists = prev.some((s) => s.seriesKey === profile.seriesKey);
      return exists
        ? prev.map((s) => (s.seriesKey === profile.seriesKey ? profile : s))
        : [profile, ...prev];
    });
  }, []);

  async function handleDeleteSeries(
    seriesKey: string,
    seriesName: string,
    vinylIds: string[],
    alsoDeleteVinyls: boolean
  ) {
    const matchingSeries = seriesList.filter(
      (s) => s.seriesKey === seriesKey || isAlbumTitleMatch(s.seriesName, seriesName)
    );
    await Promise.all([
      deleteSeriesProfile(seriesKey),
      ...matchingSeries.map((s) => deleteSeriesProfile(s.seriesKey)),
    ]);
    setSeriesList((prev) =>
      prev.filter(
        (s) =>
          s.seriesKey !== seriesKey && !isAlbumTitleMatch(s.seriesName, seriesName)
      )
    );

    if (alsoDeleteVinyls && vinylIds.length > 0) {
      const deleteIds = new Set(vinylIds);
      await Promise.all(vinylIds.map((id) => deleteVinylAndLogs(id)));
      setVinyls((prev) => prev.filter((v) => !deleteIds.has(v.id)));
      setLogs((prev) => prev.filter((l) => !deleteIds.has(l.vinylId)));
      if (selectedVinylId && deleteIds.has(selectedVinylId)) {
        setSelectedVinylId(null);
      }
      showToast(`已移除「${seriesName}」系列及其 ${vinylIds.length} 张唱片`);
    } else {
      if (vinylIds.length > 0 && !hiddenKeys.series.includes(seriesKey)) {
        const nextHidden: HiddenArchiveKeys = {
          ...hiddenKeys,
          series: [...hiddenKeys.series, seriesKey],
        };
        setHiddenKeys(nextHidden);
        await setHiddenArchiveKeys(nextHidden);
      }
      showToast(`已将「${seriesName}」移出合辑系列档案`);
    }
  }

  const handleLinkVinylToSeries = useCallback(
    async (vinylId: string, seriesName: string) => {
      const target = vinylsRef.current.find((v) => v.id === vinylId);
      if (!target) return;
      const updated: VinylRecord = {
        ...target,
        isCompilation: true,
        seriesName,
      };
      await saveVinyl(updated);
      const nextVinyls = vinylsRef.current.map((v) => (v.id === vinylId ? updated : v));
      vinylsRef.current = nextVinyls;
      setVinyls(nextVinyls);
      showToast(`已将《${target.title}》归入「${seriesName}」`);
    },
    [showToast]
  );

  async function handleUpdateRecommendations(bundle: RecommendationBundle) {
    const cached = await saveCachedRecommendations(bundle);
    setRecommendationBundle(cached);
    showToast("风格推荐已更新并保存至本地");
  }

  async function handleAddToWishlist(item: Omit<WishlistItem, "id" | "addedAt">) {
    const exists = wishlist.some(
      (w) => isArtistMatch(w.artist, item.artist) && isAlbumTitleMatch(w.title, item.title)
    );
    if (exists) return;

    const newItem: WishlistItem = {
      ...item,
      id: createId("wish"),
      addedAt: Date.now(),
    };
    await saveWishlistItem(newItem);
    setWishlist((prev) => [newItem, ...prev]);
    showToast(`已将《${newItem.title}》加入想收清单`);
  }

  async function handleRemoveFromWishlist(id: string) {
    await deleteWishlistItem(id);
    setWishlist((prev) => prev.filter((w) => w.id !== id));
  }

  async function handleLoadSampleCollection() {
    const sample = buildSampleCollection();
    await Promise.all([
      ...sample.vinyls.map((v) => saveVinyl(v)),
      ...sample.logs.map((l) => addListeningLog(l)),
      ...sample.artists.map((a) => saveArtistProfile(a)),
      ...sample.wishlist.map((w) => saveWishlistItem(w)),
    ]);
    await loadAllStores();
    showToast("已加载 4 张示例黑胶，点击唱片或艺人可体验完整功能");
  }

  async function handleClearAllData() {
    await clearAllDatabaseStores();
    setVinyls([]);
    setLogs([]);
    setArtists([]);
    setSeriesList([]);
    setHiddenKeys({ artists: [], series: [] });
    setWishlist([]);
    setRecommendationBundle(null);
    setAmbientPick(null);
    setSelectedVinylId(null);
    setSelectedArtistName(null);
    setSelectedSeriesTarget(null);
  }

  function unhideArtistIfNeeded(artistName: string) {
    const key = normalizeArtistKey(artistName);
    if (hiddenKeys.artists.includes(key)) {
      const next: HiddenArchiveKeys = {
        ...hiddenKeys,
        artists: hiddenKeys.artists.filter((k) => k !== key),
      };
      setHiddenKeys(next);
      void setHiddenArchiveKeys(next);
    }
  }

  function unhideSeriesIfNeeded(target: SeriesTarget | null) {
    if (!target) return;
    const candidate = (target.seriesName || target.albumTitle || "").trim();
    if (!candidate) return;
    const key = normalizeSeriesKey(candidate);
    if (hiddenKeys.series.includes(key)) {
      const next: HiddenArchiveKeys = {
        ...hiddenKeys,
        series: hiddenKeys.series.filter((k) => k !== key),
      };
      setHiddenKeys(next);
      void setHiddenArchiveKeys(next);
    }
  }

  function handleNavigateToArtist(artistName: string) {
    if (isVariousArtists(artistName)) {
      handleNavigateToSeries({ seriesName: "", albumTitle: artistName });
      return;
    }
    unhideArtistIfNeeded(artistName);
    setSelectedSeriesTarget(null);
    setSelectedArtistName(artistName);
    setActiveTab("artists");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleNavigateToSeries(target: SeriesTarget) {
    unhideSeriesIfNeeded(target);
    setSelectedArtistName(null);
    setSelectedSeriesTarget(target);
    setActiveTab("artists");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleOpenCapture(
    prefill?: {
      title?: string;
      artist?: string;
      year?: string;
      genre?: string;
      isCompilation?: boolean;
      seriesName?: string;
    },
    manual = false
  ) {
    setPendingCaptureFile(null);
    setIsManualCapture(manual);
    setCapturePrefill(prefill || null);
    setIsCaptureOpen(true);
  }

  function handleDirectImageFile(file: File) {
    setCapturePrefill(null);
    setIsManualCapture(false);
    setPendingCaptureFile(file);
    setIsCaptureOpen(true);
  }

  function handleUpdateTheme(updater: (prev: ThemeSettings) => ThemeSettings) {
    setThemeSettings((prev) => updater(prev));
  }

  async function handleImportBgImage(file: File) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("读取图片文件失败"));
      reader.readAsDataURL(file);
    });
    await saveThemeMedia("bgImage", dataUrl);
    setCustomBgUrl(dataUrl);
    setThemeSettings((prev) => ({
      ...prev,
      preset: "custom",
      hasCustomBgImage: true,
      customBgName: file.name,
    }));
  }

  async function handleClearBgImage() {
    await clearThemeMedia("bgImage");
    setCustomBgUrl(null);
    setThemeSettings((prev) => ({
      ...prev,
      hasCustomBgImage: false,
      customBgName: "",
    }));
  }

  async function handleResetTheme() {
    await clearThemeMedia("bgImage");
    setCustomBgUrl(null);
    setThemeSettings(getDefaultThemeSettings());
  }

  const zodiacInfo = getCurrentChineseZodiacInfo();

  return (
    <ThemeRuntimeContext.Provider
      value={{
        preset: themeSettings.preset,
        effectType: resolvedPalette.effect,
        effectsEnabled: themeSettings.effectsEnabled,
        isDark: resolvedPalette.isDark,
        zodiacLabel: zodiacInfo.label,
      }}
    >
    <div className="gl-app-shell min-h-dvh w-full overflow-x-clip bg-[#F6F7F8] text-[#111318] flex flex-col relative">
      {customBgUrl && themeSettings.hasCustomBgImage && (
        <div aria-hidden="true" className="fixed inset-0 pointer-events-none z-0">
          <img
            src={customBgUrl}
            alt=""
            className="w-full h-full object-cover"
          />
          <div
            className="absolute inset-0"
            style={{
              backgroundColor: resolvedPalette.isDark
                ? `rgba(10, 12, 16, ${themeSettings.overlayOpacity})`
                : `rgba(246, 247, 248, ${themeSettings.overlayOpacity})`,
            }}
          />
        </div>
      )}

      <div className="relative z-10 flex flex-col flex-1 min-h-dvh">
      <AmbientEffects
        effectType={resolvedPalette.effect}
        enabled={themeSettings.effectsEnabled}
        isDark={resolvedPalette.isDark}
      />
      <TopBarAndNav
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab !== "artists") {
            setSelectedArtistName(null);
            setSelectedSeriesTarget(null);
          }
        }}
        onOpenManualCapture={() => handleOpenCapture(undefined, true)}
        onDirectImageFile={handleDirectImageFile}
      />
      <OfflineBanner />

      <main className="flex-1 pb-24 md:pb-12">
        {!isLoaded ? (
          <div className="max-w-7xl mx-auto px-4 md:px-6 py-16 text-center text-sm text-[#5B6270]">
            正在读取本地黑胶档案库...
          </div>
        ) : (
          <>
            {activeTab === "shelf" && (
              <VinylShelfView
                vinyls={vinyls}
                onSpinVinyl={(v) => void handleSpinVinyl(v)}
                onSelectVinyl={(v) => setSelectedVinylId(v.id)}
                onDeleteVinyl={handleDeleteVinyl}
                onSelectArtist={handleNavigateToArtist}
                onSelectSeries={handleNavigateToSeries}
                onOpenManualCapture={() => handleOpenCapture(undefined, true)}
                onDirectImageFile={handleDirectImageFile}
                onLoadSampleCollection={() => void handleLoadSampleCollection()}
                onOpenSettings={() => setActiveTab("settings")}
              />
            )}

            {activeTab === "artists" && (
              <ArtistProfileView
                vinyls={vinyls}
                cachedArtists={artists}
                cachedSeries={seriesList}
                hiddenArtistKeys={hiddenKeys.artists}
                hiddenSeriesKeys={hiddenKeys.series}
                wishlist={wishlist}
                selectedArtistName={selectedArtistName}
                selectedSeriesTarget={selectedSeriesTarget}
                onSelectArtistName={(name) => {
                  if (name) unhideArtistIfNeeded(name);
                  setSelectedArtistName(name);
                }}
                onSelectSeriesTarget={(target) => {
                  unhideSeriesIfNeeded(target);
                  setSelectedSeriesTarget(target);
                }}
                onSaveArtistProfile={handleSaveArtistProfile}
                onSaveSeriesProfile={handleSaveSeriesProfile}
                onDeleteArtist={handleDeleteArtist}
                onDeleteSeries={handleDeleteSeries}
                onDeleteVinyl={handleDeleteVinyl}
                onLinkVinylToSeries={handleLinkVinylToSeries}
                onSelectVinyl={(v) => setSelectedVinylId(v.id)}
                onAddToWishlist={handleAddToWishlist}
                onOpenCaptureForAlbum={(album) => handleOpenCapture(album)}
              />
            )}

            {activeTab === "stats" && (
              <StatsView
                vinyls={vinyls}
                logs={logs}
                wishlist={wishlist}
                ambientPick={ambientPick}
                onAmbientPickChange={setAmbientPick}
                onSelectVinyl={(v) => setSelectedVinylId(v.id)}
                onSpinVinyl={(v) => void handleSpinVinyl(v)}
                onUpdateGenres={handleBatchUpdateGenres}
              />
            )}

            {activeTab === "discover" && (
              <RecommendationsView
                vinyls={vinyls}
                wishlist={wishlist}
                recommendationBundle={recommendationBundle}
                onUpdateRecommendations={(b) => void handleUpdateRecommendations(b)}
                onAddToWishlist={handleAddToWishlist}
                onRemoveFromWishlist={handleRemoveFromWishlist}
                onOpenArtistProfile={handleNavigateToArtist}
                onOpenCaptureForAlbum={(album) => handleOpenCapture(album)}
              />
            )}

            {activeTab === "settings" && (
              <SettingsView
                vinylCount={vinyls.length}
                logsCount={logs.length}
                archivesCount={artists.length + seriesList.length}
                hasCustomApi={hasCustomApi}
                apiSummaryLabel={apiSummaryLabel}
                onOpenApiSettings={() => setIsApiSettingsOpen(true)}
                onOpenBackup={() => setIsBackupOpen(true)}
                themeSettings={themeSettings}
                onUpdateTheme={handleUpdateTheme}
                onImportBgImage={handleImportBgImage}
                onClearBgImage={handleClearBgImage}
                onResetTheme={handleResetTheme}
              />
            )}
          </>
        )}
      </main>

      <CaptureDrawer
        isOpen={isCaptureOpen}
        onClose={() => {
          setIsCaptureOpen(false);
          setPendingCaptureFile(null);
          setIsManualCapture(false);
          setCapturePrefill(null);
        }}
        onSaveVinyl={handleSaveNewVinyl}
        initialFile={pendingCaptureFile}
        initialManual={isManualCapture}
        onConsumeInitialFile={() => setPendingCaptureFile(null)}
        prefillAlbum={capturePrefill}
      />

      <VinylDetailDrawer
        vinyl={selectedVinyl}
        logs={logs}
        onClose={() => setSelectedVinylId(null)}
        onSpinVinyl={handleSpinVinyl}
        onUpdateVinyl={handleUpdateVinyl}
        onPatchVinyl={handlePatchVinyl}
        onDeleteVinyl={handleDeleteVinyl}
        onDeleteLog={handleDeleteLog}
        onOpenArtistProfile={handleNavigateToArtist}
        onOpenSeriesCatalog={handleNavigateToSeries}
      />

      <BackupModal
        isOpen={isBackupOpen}
        onClose={() => setIsBackupOpen(false)}
        onReloadAll={async () => {
          await loadAllStores();
          setHasCustomApi(hasCustomApiConfig());
          setApiSummaryLabel(getActiveApiSummaryLabel());
        }}
        onClearAll={handleClearAllData}
      />

      <ApiSettingsModal
        isOpen={isApiSettingsOpen}
        onClose={() => setIsApiSettingsOpen(false)}
        onConfigChanged={() => {
          setHasCustomApi(hasCustomApiConfig());
          setApiSummaryLabel(getActiveApiSummaryLabel());
        }}
      />

      {/* Non-blocking Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-[#111318] text-white text-xs font-medium shadow-lg max-w-[90vw] truncate"
        >
          {toastMessage}
        </div>
      )}
      </div>
    </div>
    </ThemeRuntimeContext.Provider>
  );
}
