import zlib from 'node:zlib';
import type {
  DstServerDetail,
  DstServerSummary,
  SecondaryShard,
  ServerStatsResponse,
} from '../shared/types.js';
import { parseDayData, parseModsInfo, parsePlayersLua, parseWorldgen } from './luaParser.js';
import { lookupServerGeo } from './geoIp.js';
import { decodeWorldStateTags } from '../shared/worldProgression.js';
import {
  computeLatestVersions,
  getServerVersionStatus,
  parseBuildsJson,
  type KleiBuildsSnapshot,
  type LatestVersionInfo,
} from '../shared/versionStatus.js';

const DEFAULT_CDN_BASE = 'https://lobby-v2-cdn.klei.com';
const DEFAULT_DETAIL_URL_TEMPLATE = 'https://lobby-v2-{region}.klei.com/lobby/read';
const DEFAULT_BUILDS_URL = 'https://s3.amazonaws.com/dstbuilds/builds.json';
const BUILDS_CACHE_TTL_MS = 10 * 60 * 1000;
const BUILDS_RETRY_COOLDOWN_MS = 60 * 1000;
const DEFAULT_REGIONS = ['ap-east-1', 'ap-southeast-1', 'us-east-1', 'eu-central-1'];
export const PLATFORMS = ['Steam', 'Rail', 'PSN', 'XBone', 'Switch'] as const;
const MAX_DETAIL_CACHE_SIZE = 2000;

export interface KleiClientOptions {
  cdnBase?: string;
  lobbyProxyTemplate?: string;
  detailUrlTemplate?: string;
  buildsUrl?: string;
  fetchImpl?: typeof fetch;
  onRefresh?: (stats: ServerStatsResponse) => void;
}

export const REGION_LABELS: Record<string, string> = {
  'ap-east-1': '亚太东部 (香港)',
  'ap-southeast-1': '亚太东南 (新加坡)',
  'us-east-1': '北美东部 (弗吉尼亚)',
  'eu-central-1': '欧洲中部 (法兰克福)',
};

export const PLATFORM_LABELS: Record<string, string> = {
  Steam: 'Steam',
  Rail: 'WeGame',
  PSN: 'PlayStation',
  XBone: 'Xbox',
  Switch: 'Switch',
};

export const SEASON_LABELS: Record<string, string> = {
  autumn: '秋季',
  winter: '冬季',
  spring: '春季',
  summer: '夏季',
  mod_season: '模组季节',
  unknown: '未知',
};

export const MODE_LABELS: Record<string, string> = {
  survival: '生存',
  endless: '无尽',
  wilderness: '荒野',
  lavaarena: '熔炉',
  quagmire: '暴食',
  other: '其他',
};

export const INTENT_LABELS: Record<string, string> = {
  survival: '生存',
  endless: '无尽',
  relaxed: '轻松',
  wilderness: '荒野',
  lightsout: '暗无天日',
  cooperative: '合作',
  social: '社交',
  competitive: '竞争',
  madness: '疯狂',
  other: '其他',
};

interface RawKleiServer {
  __addr?: string;
  __rowId?: string;
  host?: string;
  name?: string;
  port?: number;
  connected?: number;
  maxconnections?: number;
  mode?: string;
  intent?: string;
  season?: string;
  platform?: number;
  v?: number;
  mods?: boolean;
  pvp?: boolean;
  password?: boolean;
  dedicated?: boolean;
  clienthosted?: boolean;
  clanonly?: boolean;
  fo?: boolean;
  lanonly?: boolean;
  kleiofficial?: boolean;
  allownewplayers?: boolean;
  serverpaused?: boolean;
  steamclanid?: string;
  tags?: string;
  secondaries?: Record<string, { __addr?: string; id?: string; port?: number; steamid?: string }>;
  session?: string;
  guid?: string;
  steamid?: string;
  ownernetid?: string;
  // Detail-only fields from lobby/read
  desc?: string;
  description?: string;
  tick?: number;
  players?: string;
  data?: string;
  mods_info?: unknown[];
  worldgen?: string | { str?: string };
}

function normalizePlatformName(rawName: string, platformNum?: number): string {
  if (rawName) return rawName;
  switch (platformNum) {
    case 1: return 'Steam';
    case 2: return 'PSN';
    case 4: return 'Rail';
    case 16: return 'XBone';
    case 32: return 'Switch';
    default: return 'Steam';
  }
}

function normalizeServer(raw: RawKleiServer, region: string, platformKey: string): DstServerSummary {
  const tagsRaw = typeof raw.tags === 'string' ? raw.tags : '';
  const tags = tagsRaw
    ? tagsRaw
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
    : [];

  const secondaries: SecondaryShard[] = [];
  if (raw.secondaries && typeof raw.secondaries === 'object') {
    for (const [key, shard] of Object.entries(raw.secondaries)) {
      if (!shard || typeof shard !== 'object') continue;
      secondaries.push({
        id: String(shard.id ?? key),
        addr: String(shard.__addr ?? raw.__addr ?? ''),
        port: Number(shard.port ?? 0),
        steamid: shard.steamid ? String(shard.steamid) : undefined,
      });
    }
  }

  const platformName = normalizePlatformName(platformKey, raw.platform);
  const addr = String(raw.__addr ?? '');

  return {
    rowId: String(raw.__rowId ?? `${region}-${addr}-${raw.port ?? 0}`),
    region,
    platformName,
    platform: Number(raw.platform ?? 1),
    name: String(raw.name ?? '未命名服务器'),
    addr,
    port: Number(raw.port ?? 10999),
    host: String(raw.host ?? ''),
    connected: Number(raw.connected ?? 0),
    maxconnections: Number(raw.maxconnections ?? 0),
    mode: String(raw.mode ?? 'survival').toLowerCase(),
    intent: String(raw.intent ?? 'survival').toLowerCase(),
    season: String(raw.season ?? '').toLowerCase(),
    v: Number(raw.v ?? 0),
    mods: Boolean(raw.mods),
    pvp: Boolean(raw.pvp),
    password: Boolean(raw.password),
    dedicated: Boolean(raw.dedicated),
    clienthosted: Boolean(raw.clienthosted),
    clanonly: Boolean(raw.clanonly),
    fo: Boolean(raw.fo),
    lanonly: Boolean(raw.lanonly),
    kleiofficial: Boolean(raw.kleiofficial),
    allownewplayers: raw.allownewplayers !== false,
    serverpaused: Boolean(raw.serverpaused),
    steamclanid: String(raw.steamclanid ?? ''),
    tags,
    tagsRaw,
    worldProgressionMask: decodeWorldStateTags(tags),
    secondariesCount: secondaries.length,
    secondaries,
    session: String(raw.session ?? ''),
    guid: String(raw.guid ?? ''),
    steamid: String(raw.steamid ?? ''),
    ownernetid: raw.ownernetid ? String(raw.ownernetid) : undefined,
    geo: lookupServerGeo(addr, platformName, region),
  };
}

type FetchJsonResult<T> = { ok: true; data: T } | { ok: false; error: string };

async function fetchJsonGz<T>(
  fetchImpl: typeof fetch,
  url: string,
  timeoutMs = 15000
): Promise<FetchJsonResult<T>> {
  try {
    const res = await fetchImpl(url, {
      headers: {
        'User-Agent': 'DST-ServerList-Browser/1.0',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0) {
      return { ok: false, error: 'Empty body' };
    }
    const text =
      buf[0] === 0x1f && buf[1] === 0x8b
        ? zlib.gunzipSync(buf).toString('utf8')
        : buf.toString('utf8');
    return { ok: true, data: JSON.parse(text) as T };
  } catch (err) {
    const msg = (err as Error).message || 'Fetch error';
    console.warn(`[KleiCDN] Failed fetching ${url}:`, msg);
    return { ok: false, error: msg };
  }
}

export class KleiServerCache {
  private servers: DstServerSummary[] = [];
  private byRowId = new Map<string, DstServerSummary>();
  private partitionCache = new Map<string, DstServerSummary[]>();
  private totalPlayers = 0;
  private statsSnapshot: ServerStatsResponse | null = null;
  private buildsSnapshot: KleiBuildsSnapshot | null = null;
  private buildsFetchedAt = 0;
  private buildsAttemptedAt = 0;
  private latestVersionInfo: LatestVersionInfo = {
    globalLatest: null,
    betaVersion: null,
    byPlatform: {},
    source: 'live-servers',
    updatedAt: 0,
  };
  private updatedAt = 0;
  private isRefreshing = false;
  private refreshPromise: Promise<void> | null = null;
  private detailCache = new Map<
    string,
    { detail: DstServerDetail; fetchedAt: number; expiresAt: number }
  >();
  private detailInFlight = new Map<string, Promise<DstServerDetail | null>>();
  private cacheTtlMs: number;
  private detailCacheTtlMs: number;
  private readonly minForceRefreshIntervalMs = 15000;
  private readonly minDetailForceRefreshMs = 5000;
  private regions: string[] = DEFAULT_REGIONS;
  private readonly cdnBase: string;
  private readonly lobbyProxyTemplate: string;
  private readonly detailUrlTemplate: string;
  private readonly buildsUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly onRefresh?: (stats: ServerStatsResponse) => void;

  constructor(cacheTtlMs = 45000, detailCacheTtlMs = 20000, options: KleiClientOptions = {}) {
    this.cacheTtlMs = cacheTtlMs;
    this.detailCacheTtlMs = detailCacheTtlMs;
    this.cdnBase = (
      options.cdnBase ??
      process.env.KLEI_CDN_BASE ??
      DEFAULT_CDN_BASE
    )
      .trim()
      .replace(/\/+$/, '') || DEFAULT_CDN_BASE;
    this.lobbyProxyTemplate = (
      options.lobbyProxyTemplate ??
      process.env.KLEI_LOBBY_PROXY_TEMPLATE ??
      ''
    ).trim();
    this.detailUrlTemplate = (
      options.detailUrlTemplate ??
      process.env.KLEI_DETAIL_URL_TEMPLATE ??
      DEFAULT_DETAIL_URL_TEMPLATE
    ).trim() || DEFAULT_DETAIL_URL_TEMPLATE;
    this.buildsUrl = (
      options.buildsUrl !== undefined
        ? options.buildsUrl
        : process.env.KLEI_BUILDS_URL !== undefined
          ? process.env.KLEI_BUILDS_URL
          : DEFAULT_BUILDS_URL
    ).trim();
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.onRefresh = options.onRefresh;
  }

  getUpdatedAt(): number {
    return this.updatedAt;
  }

  getLatestVersions(): LatestVersionInfo {
    return this.latestVersionInfo;
  }

  getServersSync(): DstServerSummary[] {
    return this.servers;
  }

  getTotalPlayers(): number {
    return this.totalPlayers;
  }

  getStats(): ServerStatsResponse {
    if (!this.statsSnapshot) {
      this.statsSnapshot = this.computeStats();
    }
    return this.statsSnapshot;
  }

  getServerByRowId(rowId: string): DstServerSummary | undefined {
    return this.byRowId.get(rowId);
  }

  async ensureFresh(force = false): Promise<DstServerSummary[]> {
    const now = Date.now();
    const isStale = now - this.updatedAt > this.cacheTtlMs || this.servers.length === 0;
    const allowForce =
      force &&
      (this.servers.length === 0 || now - this.updatedAt >= this.minForceRefreshIntervalMs);
    if (allowForce || isStale) {
      if (!this.refreshPromise) {
        this.refreshPromise = this.refreshAll().finally(() => {
          this.refreshPromise = null;
        });
      }
      // If we already have cached data and this isn't an allowed forced refresh, return cached immediately while refreshing in background
      if (!allowForce && this.servers.length > 0) {
        return this.servers;
      }
      await this.refreshPromise;
    }
    return this.servers;
  }

  private async refreshBuildsIfNeeded(): Promise<void> {
    if (!this.buildsUrl) return;
    const now = Date.now();
    if (this.buildsSnapshot && now - this.buildsFetchedAt < BUILDS_CACHE_TTL_MS) {
      return;
    }
    if (now - this.buildsAttemptedAt < BUILDS_RETRY_COOLDOWN_MS) {
      return;
    }
    this.buildsAttemptedAt = now;
    try {
      const res = await fetchJsonGz<unknown>(this.fetchImpl, this.buildsUrl, 5000);
      if (res.ok) {
        const parsed = parseBuildsJson(res.data);
        if (parsed.release !== null || parsed.beta !== null) {
          this.buildsSnapshot = parsed;
          this.buildsFetchedAt = Date.now();
        }
      }
    } catch (err) {
      console.warn('[KleiBuilds] Refresh failed:', (err as Error).message);
    }
  }

  async refreshAll(): Promise<void> {
    if (this.isRefreshing) return;
    this.isRefreshing = true;
    const start = Date.now();
    try {
      const buildsTask = this.refreshBuildsIfNeeded();

      // Refresh active regions list
      const capRes = await fetchJsonGz<{ LobbyRegions?: Array<{ Region: string }> }>(
        this.fetchImpl,
        `${this.cdnBase}/regioncapabilities-v2.json`,
        10000
      );
      if (capRes.ok && capRes.data?.LobbyRegions && capRes.data.LobbyRegions.length > 0) {
        const nextRegions = capRes.data.LobbyRegions.map((r) => r.Region).filter(Boolean);
        if (nextRegions.length > 0) {
          this.regions = nextRegions;
          const activeRegions = new Set(nextRegions);
          for (const partKey of this.partitionCache.keys()) {
            const [r] = partKey.split(':');
            if (!activeRegions.has(r)) {
              this.partitionCache.delete(partKey);
            }
          }
        }
      }

      const tasks: Array<
        Promise<{
          region: string;
          platform: string;
          ok: boolean;
          items: RawKleiServer[];
        }>
      > = [];

      for (const region of this.regions) {
        for (const platform of PLATFORMS) {
          const url = this.lobbyProxyTemplate
            ? this.lobbyProxyTemplate
                .replace(/\{region\}/g, region)
                .replace(/\{platform\}/g, platform)
            : `${this.cdnBase}/${region}-${platform}.json.gz`;

          tasks.push(
            fetchJsonGz<{ GET?: RawKleiServer[] }>(this.fetchImpl, url, 20000).then((res) => ({
              region,
              platform,
              ok: res.ok,
              items: res.ok && Array.isArray(res.data?.GET) ? res.data.GET : [],
            }))
          );
        }
      }

      const results = await Promise.all(tasks);
      let succeededPartitions = 0;
      let failedPartitions = 0;

      for (const { region, platform, ok, items } of results) {
        const partKey = `${region}:${platform}`;
        if (ok) {
          succeededPartitions++;
          this.partitionCache.set(
            partKey,
            items.map((raw) => normalizeServer(raw, region, platform))
          );
        } else {
          failedPartitions++;
        }
      }

      if (succeededPartitions === 0 && this.servers.length > 0) {
        console.warn(
          `[KleiCDN] All ${failedPartitions} partitions failed; retaining previous snapshot (${this.servers.length} servers)`
        );
        return;
      }

      const dedup = new Map<string, DstServerSummary>();
      for (const region of this.regions) {
        for (const platform of PLATFORMS) {
          const partItems = this.partitionCache.get(`${region}:${platform}`);
          if (!partItems) continue;
          for (const item of partItems) {
            const existing = dedup.get(item.rowId);
            if (!existing || item.connected > existing.connected) {
              dedup.set(item.rowId, item);
            }
          }
        }
      }

      if (dedup.size > 0 || (succeededPartitions > 0 && failedPartitions === 0)) {
        await buildsTask;
        const list = Array.from(dedup.values());
        let playersSum = 0;
        for (const s of list) playersSum += s.connected;

        const updatedAt = Date.now();
        this.servers = list;
        this.byRowId = dedup;
        this.totalPlayers = playersSum;
        this.updatedAt = updatedAt;
        this.latestVersionInfo = computeLatestVersions(list, this.buildsSnapshot, updatedAt);
        this.statsSnapshot = this.computeStats();

        console.log(
          `[KleiCDN] Synced ${list.length} servers across ${this.regions.length} regions in ${
            Date.now() - start
          }ms (ok=${succeededPartitions}, retained=${failedPartitions})`
        );

        if (this.onRefresh) {
          try {
            this.onRefresh(this.statsSnapshot);
          } catch (err) {
            console.warn('[KleiCDN] onRefresh callback failed:', (err as Error).message);
          }
        }
      }
    } finally {
      this.isRefreshing = false;
    }
  }

  private setDetailCache(
    cacheKey: string,
    entry: { detail: DstServerDetail; fetchedAt: number; expiresAt: number }
  ): void {
    const now = Date.now();
    if (this.detailCache.has(cacheKey)) {
      this.detailCache.delete(cacheKey);
    } else if (this.detailCache.size >= MAX_DETAIL_CACHE_SIZE) {
      for (const [k, v] of this.detailCache) {
        if (v.expiresAt <= now) {
          this.detailCache.delete(k);
        }
      }
      while (this.detailCache.size >= MAX_DETAIL_CACHE_SIZE) {
        const oldestKey = this.detailCache.keys().next().value;
        if (oldestKey === undefined) break;
        this.detailCache.delete(oldestKey);
      }
    }
    this.detailCache.set(cacheKey, entry);
  }

  private attachVersionStatus(detail: DstServerDetail): DstServerDetail {
    const { status, latestVersion } = getServerVersionStatus(
      detail.v,
      detail.platformName,
      this.latestVersionInfo
    );
    return {
      ...detail,
      versionStatus: status,
      latestVersion,
    };
  }

  async getServerDetail(
    rowId: string,
    regionHint?: string,
    customToken?: string,
    forceRefresh = false
  ): Promise<DstServerDetail | null> {
    await this.ensureFresh(false);
    const summary = this.byRowId.get(rowId);
    const region = regionHint || summary?.region || 'ap-east-1';
    const token = (customToken || process.env.KLEI_TOKEN || '').trim();

    const cacheKey = `${region}:${rowId}:${token ? 'auth' : 'public'}`;
    const now = Date.now();
    const cached = this.detailCache.get(cacheKey);
    if (cached) {
      if (!forceRefresh && cached.expiresAt > now) {
        this.detailCache.delete(cacheKey);
        this.detailCache.set(cacheKey, cached);
        return this.attachVersionStatus(cached.detail);
      }
      if (forceRefresh && now - cached.fetchedAt < this.minDetailForceRefreshMs) {
        this.detailCache.delete(cacheKey);
        this.detailCache.set(cacheKey, cached);
        return this.attachVersionStatus(cached.detail);
      }
    }

    const existingInFlight = this.detailInFlight.get(cacheKey);
    if (existingInFlight) {
      const detail = await existingInFlight;
      return detail ? this.attachVersionStatus(detail) : null;
    }

    const task = this.fetchServerDetailUncached(
      cacheKey,
      rowId,
      region,
      token,
      summary
    ).finally(() => {
      if (this.detailInFlight.get(cacheKey) === task) {
        this.detailInFlight.delete(cacheKey);
      }
    });

    this.detailInFlight.set(cacheKey, task);
    const detail = await task;
    return detail ? this.attachVersionStatus(detail) : null;
  }

  private async fetchServerDetailUncached(
    cacheKey: string,
    rowId: string,
    region: string,
    token: string,
    summary: DstServerSummary | undefined
  ): Promise<DstServerDetail | null> {
    // If we have a Klei Token, query Klei's official lobby/read API for full player/mod/day/worldgen data
    if (token) {
      try {
        const url = this.detailUrlTemplate.replace(/\{region\}/g, region);
        const res = await this.fetchImpl(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'DST-ServerList-Browser/1.0',
          },
          body: JSON.stringify({
            __gameId: 'DontStarveTogether',
            __token: token,
            query: {
              __rowId: rowId,
            },
          }),
          signal: AbortSignal.timeout(12000),
        });

        if (res.ok) {
          const payload = (await res.json()) as { GET?: RawKleiServer[] };
          const rawDetail = payload?.GET?.[0];
          if (rawDetail) {
            const base = summary ?? normalizeServer(rawDetail, region, '');
            const worldgenRaw =
              typeof rawDetail.worldgen === 'string'
                ? rawDetail.worldgen
                : rawDetail.worldgen?.str ?? '';
            const parsedWorldgen = parseWorldgen(worldgenRaw);

            const detailTagsRaw =
              typeof rawDetail.tags === 'string' ? rawDetail.tags : base.tagsRaw;
            const detailTags =
              typeof rawDetail.tags === 'string'
                ? detailTagsRaw
                    .split(',')
                    .map((t) => t.trim())
                    .filter(Boolean)
                : base.tags;

            const detail: DstServerDetail = {
              ...base,
              name: rawDetail.name ? String(rawDetail.name) : base.name,
              connected:
                typeof rawDetail.connected === 'number' ? rawDetail.connected : base.connected,
              maxconnections:
                typeof rawDetail.maxconnections === 'number'
                  ? rawDetail.maxconnections
                  : base.maxconnections,
              season: rawDetail.season ? String(rawDetail.season).toLowerCase() : base.season,
              v: typeof rawDetail.v === 'number' && rawDetail.v > 0 ? rawDetail.v : base.v,
              serverpaused:
                typeof rawDetail.serverpaused === 'boolean'
                  ? rawDetail.serverpaused
                  : base.serverpaused,
              allownewplayers:
                typeof rawDetail.allownewplayers === 'boolean'
                  ? rawDetail.allownewplayers
                  : base.allownewplayers,
              tags: detailTags,
              tagsRaw: detailTagsRaw,
              worldProgressionMask: decodeWorldStateTags(detailTags),
              description: String(rawDetail.desc ?? rawDetail.description ?? ''),
              tick: typeof rawDetail.tick === 'number' ? rawDetail.tick : undefined,
              dayData: parseDayData(rawDetail.data),
              players: parsePlayersLua(rawDetail.players),
              modsList: parseModsInfo(rawDetail.mods_info),
              worldgenRaw,
              worldgenDecoded: parsedWorldgen.decodedLua,
              worldConfigs: parsedWorldgen.shards,
              detailSource: 'klei-lobby-read',
            };
            const savedAt = Date.now();
            this.setDetailCache(cacheKey, {
              detail,
              fetchedAt: savedAt,
              expiresAt: savedAt + this.detailCacheTtlMs,
            });
            return detail;
          }
        } else {
          console.warn(`[KleiRead] HTTP ${res.status} for ${rowId} in ${region}`);
        }
      } catch (err) {
        console.warn(`[KleiRead] Error fetching ${rowId}:`, (err as Error).message);
      }
    }

    if (!summary) return null;

    // Fallback: return rich CDN summary data with clear explanation for live players/mods
    const fallbackDetail: DstServerDetail = {
      ...summary,
      description: '',
      dayData: null,
      players: [],
      modsList: [],
      worldgenRaw: '',
      worldgenDecoded: '',
      worldConfigs: [],
      detailSource: 'cdn-fallback',
      detailNotice: token
        ? 'Klei 详情接口暂时无响应，当前显示公开列表快照数据，可稍后点击刷新重试。'
        : '服务端未配置 KLEI_TOKEN，当前仅显示公开列表快照数据；配置后可查看实时玩家、天数、Mod 与世界规则。',
    };

    const fallbackSavedAt = Date.now();
    this.setDetailCache(cacheKey, {
      detail: fallbackDetail,
      fetchedAt: fallbackSavedAt,
      expiresAt: fallbackSavedAt + 8000,
    });
    return fallbackDetail;
  }

  computeStats(): ServerStatsResponse {
    const servers = this.servers;
    let totalPlayers = 0;
    let activeServers = 0;
    let fullServers = 0;
    let moddedServers = 0;
    let pvpServers = 0;
    let passwordServers = 0;
    let dedicatedServers = 0;

    const regionMap = new Map<string, { servers: number; players: number }>();
    const platformMap = new Map<string, { servers: number; players: number }>();
    const seasonMap = new Map<string, { servers: number; players: number }>();
    const modeMap = new Map<string, { servers: number; players: number }>();
    const intentMap = new Map<string, { servers: number; players: number }>();
    const versionMap = new Map<string, { servers: number; players: number }>();
    const tagMap = new Map<string, number>();

    let singleLayer = 0;
    let dualLayer = 0;
    let multiLayer = 0;

    const popBuckets = [
      { bucket: '0 人 (空房)', servers: 0 },
      { bucket: '1-2 人', servers: 0 },
      { bucket: '3-6 人', servers: 0 },
      { bucket: '7-12 人', servers: 0 },
      { bucket: '13+ 人', servers: 0 },
    ];

    const inc = (map: Map<string, { servers: number; players: number }>, k: string, p: number) => {
      const cur = map.get(k) ?? { servers: 0, players: 0 };
      cur.servers += 1;
      cur.players += p;
      map.set(k, cur);
    };

    for (const s of servers) {
      totalPlayers += s.connected;
      if (s.connected > 0) activeServers++;
      if (s.maxconnections > 0 && s.connected >= s.maxconnections) fullServers++;
      if (s.mods) moddedServers++;
      if (s.pvp) pvpServers++;
      if (s.password) passwordServers++;
      if (s.dedicated && !s.clienthosted) dedicatedServers++;

      inc(regionMap, s.region, s.connected);
      inc(platformMap, s.platformName, s.connected);
      const seasonKey = !s.season
        ? 'unknown'
        : s.season === 'autumn' ||
            s.season === 'winter' ||
            s.season === 'spring' ||
            s.season === 'summer'
          ? s.season
          : 'mod_season';
      inc(seasonMap, seasonKey, s.connected);
      inc(modeMap, MODE_LABELS[s.mode] ? s.mode : 'other', s.connected);
      inc(intentMap, INTENT_LABELS[s.intent] ? s.intent : 'other', s.connected);
      if (s.v > 0) inc(versionMap, String(s.v), s.connected);

      if (s.secondariesCount === 0) singleLayer++;
      else if (s.secondariesCount === 1) dualLayer++;
      else multiLayer++;

      if (s.connected === 0) popBuckets[0].servers++;
      else if (s.connected <= 2) popBuckets[1].servers++;
      else if (s.connected <= 6) popBuckets[2].servers++;
      else if (s.connected <= 12) popBuckets[3].servers++;
      else popBuckets[4].servers++;

      for (const rawTag of s.tags) {
        const tag = rawTag.trim();
        if (!tag || tag.startsWith('WS:') || tag.length > 28) continue;
        tagMap.set(tag, (tagMap.get(tag) ?? 0) + 1);
      }
    }

    const toBuckets = (
      map: Map<string, { servers: number; players: number }>,
      labels: Record<string, string>
    ) =>
      Array.from(map.entries())
        .map(([key, v]) => ({
          key,
          label: labels[key] ?? key,
          servers: v.servers,
          players: v.players,
        }))
        .sort((a, b) => b.servers - a.servers);

    const byVersion = Array.from(versionMap.entries())
      .map(([version, v]) => ({ version, servers: v.servers, players: v.players }))
      .sort((a, b) => b.servers - a.servers)
      .slice(0, 10);

    const topTags = Array.from(tagMap.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 24);

    return {
      success: true,
      updatedAt: this.updatedAt,
      totalServers: servers.length,
      totalPlayers,
      activeServers,
      fullServers,
      moddedServers,
      pvpServers,
      passwordServers,
      dedicatedServers,
      byRegion: toBuckets(regionMap, REGION_LABELS),
      byPlatform: toBuckets(platformMap, PLATFORM_LABELS),
      bySeason: toBuckets(seasonMap, SEASON_LABELS),
      byMode: toBuckets(modeMap, MODE_LABELS),
      byIntent: toBuckets(intentMap, INTENT_LABELS),
      byVersion,
      topTags,
      worldLayers: [
        { key: 'single', label: '单层世界', servers: singleLayer },
        { key: 'dual', label: '双层世界 (地上+洞穴)', servers: dualLayer },
        { key: 'multi', label: '多层世界 (3+层)', servers: multiLayer },
      ],
      playerDistribution: popBuckets,
      latestVersions: this.latestVersionInfo,
    };
  }
}
