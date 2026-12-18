export interface SecondaryShard {
  id: string;
  addr: string;
  port: number;
  steamid?: string;
}

export interface ServerGeoInfo {
  countryCode: string;
  countryName: string;
  countryEn: string;
  province: string;
  city: string;
  isp: string;
}

export interface DstServerSummary {
  rowId: string;
  region: string;
  platformName: string;
  platform: number;
  name: string;
  addr: string;
  port: number;
  host: string;
  connected: number;
  maxconnections: number;
  mode: string;
  intent: string;
  season: string;
  v: number;
  mods: boolean;
  pvp: boolean;
  password: boolean;
  dedicated: boolean;
  clienthosted: boolean;
  clanonly: boolean;
  fo: boolean;
  lanonly: boolean;
  kleiofficial: boolean;
  allownewplayers: boolean;
  serverpaused: boolean;
  steamclanid: string;
  tags: string[];
  tagsRaw: string;
  worldProgressionMask: number | null;
  secondariesCount: number;
  secondaries: SecondaryShard[];
  session: string;
  guid: string;
  steamid: string;
  ownernetid?: string;
  geo: ServerGeoInfo;
}

export interface DstPlayerInfo {
  name: string;
  prefab: string;
  colour: string;
  netid: string;
  eventlevel?: number;
}

export interface DstModInfo {
  id: string;
  workshopId?: string;
  name: string;
  version: string;
  compatibleVersion: string;
  required: boolean;
}

export interface DstDayData {
  day: number;
  daysElapsedInSeason: number;
  daysLeftInSeason: number;
}

export interface DstWorldShardConfig {
  index: number;
  location: string;
  name: string;
  playstyle: string;
  overrides: Record<string, string>;
}

export interface DstServerDetail extends DstServerSummary {
  description: string;
  tick?: number;
  dayData: DstDayData | null;
  players: DstPlayerInfo[];
  modsList: DstModInfo[];
  worldgenRaw: string;
  worldgenDecoded: string;
  worldConfigs: DstWorldShardConfig[];
  detailSource: 'klei-lobby-read' | 'cdn-fallback';
  detailNotice?: string;
}

export interface ServerListResponse {
  success: boolean;
  updatedAt: number;
  total: number;
  filteredTotal: number;
  totalPlayers: number;
  filteredPlayers: number;
  page: number;
  pageSize: number;
  totalPages: number;
  hasKleiToken: boolean;
  data: DstServerSummary[];
}

export interface StatBucket {
  key: string;
  label: string;
  servers: number;
  players: number;
}

export interface ServerStatsResponse {
  success: boolean;
  updatedAt: number;
  totalServers: number;
  totalPlayers: number;
  activeServers: number;
  fullServers: number;
  moddedServers: number;
  pvpServers: number;
  passwordServers: number;
  dedicatedServers: number;
  byRegion: StatBucket[];
  byPlatform: StatBucket[];
  bySeason: StatBucket[];
  byMode: StatBucket[];
  byIntent: StatBucket[];
  byVersion: Array<{ version: string; servers: number; players: number }>;
  topTags: Array<{ tag: string; count: number }>;
  worldLayers: Array<{ key: string; label: string; servers: number }>;
  playerDistribution: Array<{ bucket: string; servers: number }>;
}

export type HistoryRange = '6h' | '24h' | '7d';

export interface HistoryBucketCount {
  servers: number;
  players: number;
}

export interface StatsHistoryPoint {
  ts: number;
  totalServers: number;
  totalPlayers: number;
  activeServers: number;
  moddedServers: number;
  dedicatedServers: number;
  byRegion: Record<string, HistoryBucketCount>;
  byPlatform: Record<string, HistoryBucketCount>;
}

export interface StatsHistoryResponse {
  success: boolean;
  range: HistoryRange;
  sampleIntervalMs: number;
  retentionDays: number;
  pointCount: number;
  points: StatsHistoryPoint[];
}

export interface ServerQueryParams {
  search?: string;
  searchType?: 'name' | 'tags' | 'host';
  sort?: 'none' | 'players' | 'name' | 'maxconnections' | 'version';
  order?: 'desc' | 'asc';
  page?: number;
  pageSize?: number;
  region?: string;
  platform?: string;
  mode?: string;
  intent?: string;
  season?: string;
  pvp?: string;
  mods?: string;
  password?: string;
  hostType?: string;
  population?: string;
  worldLayers?: string;
  worldProgression?: string;
  ip?: string;
  country?: string;
  city?: string;
  isp?: string;
  favoritesOnly?: boolean;
  favoriteIds?: string[];
}
