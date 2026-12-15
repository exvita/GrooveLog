import type {
  ArtistProfile,
  GrooveLogBackup,
  ListeningLog,
  RecommendationBundle,
  SeriesProfile,
  VinylRecord,
  WishlistItem,
} from "../types/vinyl";
import { getCustomApiConfig, saveCustomApiConfig } from "./apiClient";
import { loadStylusConfig, saveStylusConfig } from "./careLedger";

const DB_NAME = "groovelog_db";
const DB_VERSION = 3;

const STORES = {
  vinyls: "vinyls",
  logs: "listeningLogs",
  artists: "artists",
  series: "series",
  wishlist: "wishlist",
  meta: "meta",
} as const;

const RECOMMENDATION_CACHE_KEY = "latest_recommendations";

export interface CachedRecommendationBundle extends RecommendationBundle {
  updatedAt: number;
}

export function createId(prefix = "id"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function normalizeArtistKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export function normalizeSeriesKey(name: string): string {
  return name
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/^(the|a|an)\s+/i, "")
    .replace(/\s+/g, " ");
}

export function stripSeriesAlias(name: string): string {
  return name
    .normalize("NFKC")
    .replace(/\([^)]*\)/g, " ")
    .replace(/（[^）]*）/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/^(the|a|an)\s+/i, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function isSeriesNameMatch(nameA: string, nameB: string): boolean {
  const keyA = normalizeSeriesKey(nameA);
  const keyB = normalizeSeriesKey(nameB);
  if (!keyA || !keyB) return false;
  if (keyA === keyB) return true;
  const baseA = stripSeriesAlias(nameA);
  const baseB = stripSeriesAlias(nameB);
  if (!baseA || !baseB) return false;
  if (baseA === baseB) return true;
  if (baseA.length >= 6 && baseB.length >= 6) {
    return baseA.includes(baseB) || baseB.includes(baseA);
  }
  return false;
}

export function isVariousArtists(name: string): boolean {
  const n = name.trim().toLowerCase();
  return (
    n === "various artists" ||
    n === "various" ||
    n === "v.a." ||
    n === "va" ||
    n === "群星" ||
    n === "合辑" ||
    n === "多位艺人" ||
    n.includes("various artists")
  );
}

/**
 * Strips parenthetical translations like "Off Course (オフコース)" -> "off course"
 * so cached artist profiles match whether accessed from shelf or recommendations.
 */
export function stripArtistAlias(name: string): string {
  return name
    .normalize("NFKC")
    .replace(/\([^)]*\)/g, " ")
    .replace(/（[^）]*）/g, " ")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function isArtistMatch(nameA: string, nameB: string): boolean {
  const keyA = normalizeArtistKey(nameA);
  const keyB = normalizeArtistKey(nameB);
  if (!keyA || !keyB) return false;
  if (keyA === keyB) return true;
  const baseA = stripArtistAlias(nameA);
  const baseB = stripArtistAlias(nameB);
  return Boolean(baseA && baseB && baseA === baseB);
}

const ROMAN_MAP: Record<string, string> = {
  i: "1",
  ii: "2",
  iii: "3",
  iv: "4",
  v: "5",
  vi: "6",
  vii: "7",
  viii: "8",
  ix: "9",
  x: "10",
  xi: "11",
  xii: "12",
};

function parseNumericOrRoman(token: string): string | null {
  const lower = token.toLowerCase().trim();
  if (/^\d+$/.test(lower)) return String(parseInt(lower, 10));
  if (ROMAN_MAP[lower]) return ROMAN_MAP[lower];
  return null;
}

/**
 * Extracts a volume/part/edition index such as Vol. 2, Part II, III, No. 03, 上/下
 * so distinct installments like "自由曲選 I" and "自由曲選 II" never collide.
 */
export function extractVolumeOrPartToken(text: string): string | null {
  const norm = text.normalize("NFKC").trim();
  if (!norm) return null;

  const explicit = norm.match(
    /(?:vol(?:ume)?\.?|part|pt\.?|no\.?|disc|disk|第)\s*0*(\d{1,3}|xii|xi|ix|x|viii|vii|vi|iv|v|iii|ii|i)\b/i
  );
  if (explicit?.[1]) {
    return parseNumericOrRoman(explicit[1]);
  }

  const trailingRoman = norm.match(
    /(?:^|[\s:：\-–—(（【[])(xii|xi|ix|x|viii|vii|vi|iv|v|iii|ii|i)(?:\s*[)）】\]:：\-–—]|$)/i
  );
  if (trailingRoman?.[1]) {
    return parseNumericOrRoman(trailingRoman[1]);
  }

  const trailingNum = norm.match(/(?:^|[\s:：\-–—#])(\d{1,2})(?:\s*[:：\-–—]|$)/);
  if (trailingNum?.[1]) {
    const num = parseInt(trailingNum[1], 10);
    if (num >= 1 && num <= 50) return String(num);
  }

  if (/前編|上巻|\b上\b/.test(norm)) return "part_1";
  if (/後編|下巻|\b下\b/.test(norm)) return "part_2";
  if (/中巻|\b中\b/.test(norm)) return "part_mid";

  return null;
}

/**
 * Normalizes album titles so editions like "Kind of Blue (2015 Remaster)"
 * reliably match "Kind of Blue" in an artist's discography or series checklist.
 */
export function normalizeAlbumTitle(title: string): string {
  return title
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/（[^）]*）/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isAlbumTitleMatch(titleA: string, titleB: string): boolean {
  const tokenA = extractVolumeOrPartToken(titleA);
  const tokenB = extractVolumeOrPartToken(titleB);
  if (tokenA && tokenB && tokenA !== tokenB) {
    return false;
  }

  const a = normalizeAlbumTitle(titleA);
  const b = normalizeAlbumTitle(titleB);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4) {
    return a.includes(b) || b.includes(a);
  }
  return false;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORES.vinyls)) {
        db.createObjectStore(STORES.vinyls, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORES.logs)) {
        const logStore = db.createObjectStore(STORES.logs, { keyPath: "id" });
        logStore.createIndex("vinylId", "vinylId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.artists)) {
        db.createObjectStore(STORES.artists, { keyPath: "artistKey" });
      }
      if (!db.objectStoreNames.contains(STORES.series)) {
        db.createObjectStore(STORES.series, { keyPath: "seriesKey" });
      }
      if (!db.objectStoreNames.contains(STORES.wishlist)) {
        db.createObjectStore(STORES.wishlist, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORES.meta)) {
        db.createObjectStore(STORES.meta, { keyPath: "key" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("IndexedDB 打开失败"));
  });
}

function runTx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDatabase().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = operation(store);

        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error("数据库操作失败"));
        tx.oncomplete = () => db.close();
        tx.onerror = () => {
          db.close();
          reject(tx.error || new Error("事务执行失败"));
        };
      })
  );
}

export async function getAllVinyls(): Promise<VinylRecord[]> {
  const list = await runTx<VinylRecord[]>(STORES.vinyls, "readonly", (s) => s.getAll());
  return list.sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveVinyl(record: VinylRecord): Promise<void> {
  await runTx(STORES.vinyls, "readwrite", (s) => s.put(record));
}

export async function deleteVinylAndLogs(vinylId: string): Promise<void> {
  await runTx(STORES.vinyls, "readwrite", (s) => s.delete(vinylId));
  const logs = await getAllLogs();
  const toDelete = logs.filter((l) => l.vinylId === vinylId);
  if (toDelete.length > 0) {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORES.logs, "readwrite");
      const store = tx.objectStore(STORES.logs);
      for (const item of toDelete) {
        store.delete(item.id);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  }
}

export async function getAllLogs(): Promise<ListeningLog[]> {
  const logs = await runTx<ListeningLog[]>(STORES.logs, "readonly", (s) => s.getAll());
  return logs.sort((a, b) => b.playedAt - a.playedAt);
}

export async function addListeningLog(log: ListeningLog): Promise<void> {
  await runTx(STORES.logs, "readwrite", (s) => s.put(log));
}

export async function deleteListeningLog(logId: string): Promise<void> {
  await runTx(STORES.logs, "readwrite", (s) => s.delete(logId));
}

export async function getAllArtists(): Promise<ArtistProfile[]> {
  return runTx<ArtistProfile[]>(STORES.artists, "readonly", (s) => s.getAll());
}

export async function saveArtistProfile(profile: ArtistProfile): Promise<void> {
  await runTx(STORES.artists, "readwrite", (s) => s.put(profile));
}

export async function deleteArtistProfile(artistKey: string): Promise<void> {
  await runTx(STORES.artists, "readwrite", (s) => s.delete(artistKey));
}

export async function getAllSeries(): Promise<SeriesProfile[]> {
  return runTx<SeriesProfile[]>(STORES.series, "readonly", (s) => s.getAll());
}

export async function saveSeriesProfile(profile: SeriesProfile): Promise<void> {
  await runTx(STORES.series, "readwrite", (s) => s.put(profile));
}

export async function deleteSeriesProfile(seriesKey: string): Promise<void> {
  await runTx(STORES.series, "readwrite", (s) => s.delete(seriesKey));
}

const HIDDEN_ARCHIVE_META_KEY = "hidden_archive_keys";

export interface HiddenArchiveKeys {
  artists: string[];
  series: string[];
}

export async function getHiddenArchiveKeys(): Promise<HiddenArchiveKeys> {
  const record = await runTx<{ key: string; value: HiddenArchiveKeys } | undefined>(
    STORES.meta,
    "readonly",
    (s) => s.get(HIDDEN_ARCHIVE_META_KEY)
  );
  return {
    artists: Array.isArray(record?.value?.artists) ? record.value.artists : [],
    series: Array.isArray(record?.value?.series) ? record.value.series : [],
  };
}

export async function setHiddenArchiveKeys(value: HiddenArchiveKeys): Promise<void> {
  await runTx(STORES.meta, "readwrite", (s) =>
    s.put({ key: HIDDEN_ARCHIVE_META_KEY, value })
  );
}

export async function getAllWishlist(): Promise<WishlistItem[]> {
  const items = await runTx<WishlistItem[]>(STORES.wishlist, "readonly", (s) => s.getAll());
  return items.sort((a, b) => b.addedAt - a.addedAt);
}

export async function saveWishlistItem(item: WishlistItem): Promise<void> {
  await runTx(STORES.wishlist, "readwrite", (s) => s.put(item));
}

export async function deleteWishlistItem(id: string): Promise<void> {
  await runTx(STORES.wishlist, "readwrite", (s) => s.delete(id));
}

export async function getCachedRecommendations(): Promise<CachedRecommendationBundle | null> {
  const record = await runTx<{ key: string; value: CachedRecommendationBundle } | undefined>(
    STORES.meta,
    "readonly",
    (s) => s.get(RECOMMENDATION_CACHE_KEY)
  );
  return record?.value ?? null;
}

export async function saveCachedRecommendations(
  bundle: RecommendationBundle
): Promise<CachedRecommendationBundle> {
  const cached: CachedRecommendationBundle = {
    ...bundle,
    updatedAt: Date.now(),
  };
  await runTx(STORES.meta, "readwrite", (s) =>
    s.put({ key: RECOMMENDATION_CACHE_KEY, value: cached })
  );
  return cached;
}

export async function clearAllDatabaseStores(): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(
      [STORES.vinyls, STORES.logs, STORES.artists, STORES.series, STORES.wishlist, STORES.meta],
      "readwrite"
    );
    tx.objectStore(STORES.vinyls).clear();
    tx.objectStore(STORES.logs).clear();
    tx.objectStore(STORES.artists).clear();
    tx.objectStore(STORES.series).clear();
    tx.objectStore(STORES.wishlist).clear();
    tx.objectStore(STORES.meta).clear();
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function exportDatabaseBackup(): Promise<GrooveLogBackup> {
  const [vinyls, listeningLogs, artists, series, wishlist] = await Promise.all([
    getAllVinyls(),
    getAllLogs(),
    getAllArtists(),
    getAllSeries(),
    getAllWishlist(),
  ]);
  return {
    version: 3,
    exportedAt: Date.now(),
    vinyls,
    listeningLogs,
    artists,
    series,
    wishlist,
    stylusConfig: loadStylusConfig(),
    apiConfig: getCustomApiConfig(),
  };
}

export async function importDatabaseBackup(
  backup: GrooveLogBackup,
  mode: "merge" | "replace"
): Promise<void> {
  if (!backup || !Array.isArray(backup.vinyls)) {
    throw new Error("备份文件格式不正确。");
  }
  if (mode === "replace") {
    await clearAllDatabaseStores();
  }
  if (backup.stylusConfig && typeof backup.stylusConfig === "object") {
    saveStylusConfig(backup.stylusConfig);
  }
  if (backup.apiConfig && typeof backup.apiConfig === "object") {
    const incomingEndpoints = Array.isArray(backup.apiConfig.endpoints)
      ? backup.apiConfig.endpoints
      : [];
    const incomingBaseUrl =
      typeof backup.apiConfig.apiBaseUrl === "string"
        ? backup.apiConfig.apiBaseUrl
        : "";
    if (mode === "replace") {
      saveCustomApiConfig({
        apiBaseUrl: incomingBaseUrl,
        endpoints: incomingEndpoints,
      });
    } else {
      const existing = getCustomApiConfig();
      const mergedEndpoints = [...existing.endpoints];
      const seenKeys = new Set(
        existing.endpoints.map(
          (e) => `${e.protocol}|${e.baseUrl}|${e.model}|${e.apiKey}`
        )
      );
      for (const ep of incomingEndpoints) {
        if (!ep || typeof ep !== "object") continue;
        const sig = `${ep.protocol}|${ep.baseUrl || ""}|${ep.model || ""}|${ep.apiKey || ""}`;
        if (!seenKeys.has(sig)) {
          seenKeys.add(sig);
          mergedEndpoints.push(ep);
        }
      }
      saveCustomApiConfig({
        apiBaseUrl: existing.apiBaseUrl || incomingBaseUrl,
        endpoints: mergedEndpoints,
      });
    }
  }
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(
      [STORES.vinyls, STORES.logs, STORES.artists, STORES.series, STORES.wishlist],
      "readwrite"
    );
    const vStore = tx.objectStore(STORES.vinyls);
    const lStore = tx.objectStore(STORES.logs);
    const aStore = tx.objectStore(STORES.artists);
    const sStore = tx.objectStore(STORES.series);
    const wStore = tx.objectStore(STORES.wishlist);

    for (const v of backup.vinyls || []) vStore.put(v);
    for (const l of backup.listeningLogs || []) lStore.put(l);
    for (const a of backup.artists || []) aStore.put(a);
    for (const s of backup.series || []) sStore.put(s);
    for (const w of backup.wishlist || []) wStore.put(w);

    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error("导入失败"));
    };
  });
}
