export type NavTab = "shelf" | "artists" | "stats" | "discover" | "settings";

export type DatabaseTier = "top1" | "top2" | "top3";

export interface TrackItem {
  disc?: number;
  number?: number;
  title: string;
  duration?: string;
}

export interface MusicPlatformLinks {
  appleMusic?: string;
  netease?: string;
  qqMusic?: string;
}

export interface AlbumSearchSource {
  name: string;
  url: string;
}

export interface AlbumSearchSummary {
  headline: string;
  overview: string;
  pressingNotes: string;
  listeningGuide: string;
  searchQuery: string;
  sources: AlbumSearchSource[];
  generatedAt: number;
}

export interface VinylRecord {
  id: string;
  title: string;
  artist: string;
  year: string;
  genre: string;
  label: string;
  format: string;
  moodTags: string[];
  keyTracks: string[];
  tracklist?: TrackItem[];
  musicLinks?: MusicPlatformLinks;
  searchSummary?: AlbumSearchSummary;
  coverImage: string;
  playCount: number;
  lastPlayedAt: number | null;
  createdAt: number;
  notes: string;
  rating?: number;
  discColor?: string;
  isCompilation?: boolean;
  seriesName?: string;
  lastCleanedAt?: number;
  innerSleeveChangedAt?: number;
  careNote?: string;
}

export interface ListeningLog {
  id: string;
  vinylId: string;
  playedAt: number;
  note?: string;
}

export interface ArtistMilestone {
  year: string;
  title: string;
  description: string;
}

export interface ArtistDiscographyItem {
  id: string;
  title: string;
  year: string;
  type: string;
  description: string;
  manualOwned?: boolean;
  excludedAutoMatch?: boolean;
}

export interface ArtistProfile {
  artistKey: string;
  name: string;
  origin: string;
  birthDate?: string;
  deathDate?: string;
  coverImage?: string;
  primaryGenres: string[];
  biography: string[];
  milestones: ArtistMilestone[];
  discography: ArtistDiscographyItem[];
  customTotalAlbums?: number;
  updatedAt: number;
}

export interface SeriesVolumeItem {
  id: string;
  volumeNumber: string;
  title: string;
  year: string;
  subtitle: string;
  highlights: string;
  manualOwned?: boolean;
  excludedAutoMatch?: boolean;
}

export interface SeriesProfile {
  seriesKey: string;
  seriesName: string;
  curatorOrLabel: string;
  eraAndStyle: string;
  coverImage?: string;
  overview: string[];
  volumes: SeriesVolumeItem[];
  customTotalVolumes?: number;
  updatedAt: number;
}

export interface WishlistItem {
  id: string;
  title: string;
  artist: string;
  year: string;
  genre: string;
  label?: string;
  reason: string;
  inspiredBy?: string;
  keyTracks?: string[];
  addedAt: number;
}

export interface IdentifiedAlbum {
  title: string;
  artist: string;
  year: string;
  genre: string;
  label: string;
  format: string;
  moodTags: string[];
  keyTracks: string[];
  tracklist?: TrackItem[];
  musicLinks?: MusicPlatformLinks;
  summary: string;
  confidence: string;
  isCompilation?: boolean;
  seriesName?: string;
  officialCoverImage?: string;
  officialCoverUrl?: string;
  officialCoverSource?: string;
  officialCoverVisualVerified?: boolean;
  officialCoverRejectedReason?: string;
  matchedDatabase?: DatabaseTier;
  matchedDatabaseLabel?: string;
}

export interface AlbumRecommendation {
  title: string;
  artist: string;
  year: string;
  genre: string;
  label: string;
  inspiredBy: string;
  reason: string;
  keyTracks: string[];
}

export interface RecommendationBundle {
  tasteInsight: string;
  recommendations: AlbumRecommendation[];
}

export interface GrooveLogBackup {
  version: number;
  exportedAt: number;
  vinyls: VinylRecord[];
  listeningLogs: ListeningLog[];
  artists: ArtistProfile[];
  series?: SeriesProfile[];
  wishlist: WishlistItem[];
  stylusConfig?: {
    stylusName: string;
    ratedHours: number;
    avgSpinMinutes: number;
    installedAt: number;
    baselineSpins: number;
  };
  apiConfig?: {
    apiBaseUrl: string;
    endpoints: Array<{
      id: string;
      name: string;
      presetId?: string;
      protocol: "gemini" | "openai_compatible" | "anthropic";
      baseUrl: string;
      model: string;
      apiKey: string;
      enabled: boolean;
    }>;
  };
}
