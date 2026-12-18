import fs from 'node:fs';
import path from 'node:path';
import type {
  HistoryBucketCount,
  HistoryRange,
  ServerStatsResponse,
  StatsHistoryPoint,
  StatsHistoryResponse,
} from '../shared/types.js';

export interface HistoryStoreOptions {
  filePath?: string;
  sampleIntervalMs?: number;
  retentionDays?: number;
}

const RANGE_MS: Record<HistoryRange, number> = {
  '6h': 6 * 3600 * 1000,
  '24h': 24 * 3600 * 1000,
  '7d': 7 * 24 * 3600 * 1000,
};

const DEFAULT_HISTORY_FILE_PATH = 'data/history-stats.jsonl';
const DEFAULT_SAMPLE_INTERVAL_MS = 300_000;
const DEFAULT_RETENTION_DAYS = 7;

const COMPACT_EXPIRED_THRESHOLD = 100;
const SEVEN_DAY_DOWNSAMPLE_THRESHOLD = 336;
const SEVEN_DAY_BUCKET_MS = 30 * 60 * 1000;

function toBucketRecord(
  buckets: Array<{ key: string; servers: number; players: number }>
): Record<string, HistoryBucketCount> {
  const out: Record<string, HistoryBucketCount> = {};
  for (const b of buckets) {
    out[b.key] = { servers: b.servers, players: b.players };
  }
  return out;
}

function downsampleBuckets(points: StatsHistoryPoint[], bucketMs: number): StatsHistoryPoint[] {
  const groups = new Map<number, StatsHistoryPoint[]>();
  for (const p of points) {
    const bucketKey = Math.floor(p.ts / bucketMs) * bucketMs;
    let list = groups.get(bucketKey);
    if (!list) {
      list = [];
      groups.set(bucketKey, list);
    }
    list.push(p);
  }

  const result: StatsHistoryPoint[] = [];
  for (const list of groups.values()) {
    const n = list.length;
    if (n === 1) {
      result.push(list[0]);
      continue;
    }

    let tsSum = 0;
    let totalServersSum = 0;
    let totalPlayersSum = 0;
    let activeServersSum = 0;
    let moddedServersSum = 0;
    let dedicatedServersSum = 0;

    const regionSums = new Map<string, { servers: number; players: number; count: number }>();
    const platformSums = new Map<string, { servers: number; players: number; count: number }>();

    for (const p of list) {
      tsSum += p.ts;
      totalServersSum += p.totalServers;
      totalPlayersSum += p.totalPlayers;
      activeServersSum += p.activeServers;
      moddedServersSum += p.moddedServers;
      dedicatedServersSum += p.dedicatedServers;

      for (const [k, v] of Object.entries(p.byRegion)) {
        const cur = regionSums.get(k) ?? { servers: 0, players: 0, count: 0 };
        cur.servers += v.servers;
        cur.players += v.players;
        cur.count += 1;
        regionSums.set(k, cur);
      }
      for (const [k, v] of Object.entries(p.byPlatform)) {
        const cur = platformSums.get(k) ?? { servers: 0, players: 0, count: 0 };
        cur.servers += v.servers;
        cur.players += v.players;
        cur.count += 1;
        platformSums.set(k, cur);
      }
    }

    const byRegion: Record<string, HistoryBucketCount> = {};
    for (const [k, v] of regionSums) {
      byRegion[k] = {
        servers: Math.round(v.servers / v.count),
        players: Math.round(v.players / v.count),
      };
    }

    const byPlatform: Record<string, HistoryBucketCount> = {};
    for (const [k, v] of platformSums) {
      byPlatform[k] = {
        servers: Math.round(v.servers / v.count),
        players: Math.round(v.players / v.count),
      };
    }

    result.push({
      ts: Math.round(tsSum / n),
      totalServers: Math.round(totalServersSum / n),
      totalPlayers: Math.round(totalPlayersSum / n),
      activeServers: Math.round(activeServersSum / n),
      moddedServers: Math.round(moddedServersSum / n),
      dedicatedServers: Math.round(dedicatedServersSum / n),
      byRegion,
      byPlatform,
    });
  }

  result.sort((a, b) => a.ts - b.ts);
  return result;
}

export class HistoryStore {
  private readonly filePath: string;
  private readonly sampleIntervalMs: number;
  private readonly retentionDays: number;
  private readonly retentionMs: number;
  private points: StatsHistoryPoint[] = [];
  private uncompactedExpired = 0;
  private dirtyOnDisk = false;

  constructor(options: HistoryStoreOptions = {}) {
    const rawPath = options.filePath ?? DEFAULT_HISTORY_FILE_PATH;
    this.filePath = path.resolve(process.cwd(), rawPath);
    const interval = Number(options.sampleIntervalMs ?? DEFAULT_SAMPLE_INTERVAL_MS);
    const days = Number(options.retentionDays ?? DEFAULT_RETENTION_DAYS);
    this.sampleIntervalMs =
      Number.isFinite(interval) && interval > 0 ? interval : DEFAULT_SAMPLE_INTERVAL_MS;
    this.retentionDays = Number.isFinite(days) && days > 0 ? days : DEFAULT_RETENTION_DAYS;
    this.retentionMs = this.retentionDays * 24 * 3600 * 1000;
  }

  load(now = Date.now()): void {
    this.points = [];
    this.uncompactedExpired = 0;
    this.dirtyOnDisk = false;

    if (!fs.existsSync(this.filePath)) return;

    const cutoff = now - this.retentionMs;
    const raw = fs.readFileSync(this.filePath, 'utf8');
    const lines = raw.split(/\r?\n/);
    let droppedMalformedOrExpired = 0;

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const obj = JSON.parse(trimmed) as Partial<StatsHistoryPoint>;
        if (
          typeof obj.ts !== 'number' ||
          typeof obj.totalServers !== 'number' ||
          typeof obj.totalPlayers !== 'number'
        ) {
          droppedMalformedOrExpired++;
          continue;
        }
        if (obj.ts < cutoff) {
          droppedMalformedOrExpired++;
          continue;
        }
        this.points.push({
          ts: obj.ts,
          totalServers: obj.totalServers,
          totalPlayers: obj.totalPlayers,
          activeServers: Number(obj.activeServers ?? 0),
          moddedServers: Number(obj.moddedServers ?? 0),
          dedicatedServers: Number(obj.dedicatedServers ?? 0),
          byRegion: obj.byRegion && typeof obj.byRegion === 'object' ? obj.byRegion : {},
          byPlatform: obj.byPlatform && typeof obj.byPlatform === 'object' ? obj.byPlatform : {},
        });
      } catch {
        droppedMalformedOrExpired++;
      }
    }

    this.points.sort((a, b) => a.ts - b.ts);
    if (droppedMalformedOrExpired > 0) {
      this.uncompactedExpired = droppedMalformedOrExpired;
      this.dirtyOnDisk = true;
    }
  }

  record(stats: ServerStatsResponse, force = false): boolean {
    if (!stats || stats.totalServers <= 0) return false;
    const ts = stats.updatedAt > 0 ? stats.updatedAt : Date.now();
    const last = this.points.length > 0 ? this.points[this.points.length - 1] : null;
    if (!force && last && ts - last.ts < this.sampleIntervalMs) {
      return false;
    }

    const point: StatsHistoryPoint = {
      ts,
      totalServers: stats.totalServers,
      totalPlayers: stats.totalPlayers,
      activeServers: stats.activeServers,
      moddedServers: stats.moddedServers,
      dedicatedServers: stats.dedicatedServers,
      byRegion: toBucketRecord(stats.byRegion),
      byPlatform: toBucketRecord(stats.byPlatform),
    };

    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.appendFileSync(this.filePath, `${JSON.stringify(point)}\n`, 'utf8');
    } catch (err) {
      console.warn('[HistoryStore] Failed to append history point:', (err as Error).message);
      return false;
    }

    this.points.push(point);
    if (last && point.ts < last.ts) {
      this.points.sort((a, b) => a.ts - b.ts);
      this.dirtyOnDisk = true;
    }

    const pruned = this.pruneInMemory(ts);
    if (pruned > 0) {
      this.uncompactedExpired += pruned;
      this.dirtyOnDisk = true;
    }
    if (this.uncompactedExpired >= COMPACT_EXPIRED_THRESHOLD) {
      this.compact(ts);
    }

    return true;
  }

  private pruneInMemory(now: number): number {
    const cutoff = now - this.retentionMs;
    let firstValid = 0;
    while (firstValid < this.points.length && this.points[firstValid].ts < cutoff) {
      firstValid++;
    }
    if (firstValid > 0) {
      this.points.splice(0, firstValid);
    }
    return firstValid;
  }

  compact(now = Date.now()): void {
    const pruned = this.pruneInMemory(now);
    if (pruned > 0) {
      this.dirtyOnDisk = true;
    }
    if (!this.dirtyOnDisk) return;

    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmpPath = `${this.filePath}.tmp`;
      const content =
        this.points.length > 0
          ? `${this.points.map((p) => JSON.stringify(p)).join('\n')}\n`
          : '';
      fs.writeFileSync(tmpPath, content, 'utf8');
      fs.renameSync(tmpPath, this.filePath);
      this.uncompactedExpired = 0;
      this.dirtyOnDisk = false;
    } catch (err) {
      console.warn('[HistoryStore] Failed to compact history file:', (err as Error).message);
    }
  }

  query(range: HistoryRange = '24h', now = Date.now()): StatsHistoryResponse {
    const windowMs = RANGE_MS[range] ?? RANGE_MS['24h'];
    const startTs = now - windowMs;
    const sliced = this.points.filter((p) => p.ts >= startTs);

    const points =
      range === '7d' && sliced.length > SEVEN_DAY_DOWNSAMPLE_THRESHOLD
        ? downsampleBuckets(sliced, SEVEN_DAY_BUCKET_MS)
        : sliced;

    return {
      success: true,
      range,
      sampleIntervalMs: this.sampleIntervalMs,
      retentionDays: this.retentionDays,
      pointCount: points.length,
      points,
    };
  }
}
