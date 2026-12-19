import type { DstServerSummary } from './types.js';

export type VersionStatus = 'latest' | 'outdated' | 'beta' | 'unknown';

export interface KleiBuildsSnapshot {
  release: number | null;
  beta: number | null;
}

export interface LatestVersionInfo {
  globalLatest: number | null;
  betaVersion: number | null;
  byPlatform: Record<string, number>;
  source: 'klei-builds' | 'live-servers' | 'hybrid';
  updatedAt: number;
}

function parsePositiveInt(val: unknown): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) && val > 0 ? Math.trunc(val) : null;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const num = Number.parseInt(trimmed, 10);
    return Number.isFinite(num) && num > 0 ? num : null;
  }
  return null;
}

function maxIntFromArray(arr: unknown): number | null {
  if (!Array.isArray(arr)) return null;
  let max: number | null = null;
  for (const item of arr) {
    const num = parsePositiveInt(item);
    if (num !== null && (max === null || num > max)) {
      max = num;
    }
  }
  return max;
}

export function parseBuildsJson(raw: unknown): KleiBuildsSnapshot {
  if (!raw || typeof raw !== 'object') {
    return { release: null, beta: null };
  }
  const obj = raw as Record<string, unknown>;
  const release = maxIntFromArray(obj.release);
  const rawBeta = maxIntFromArray(obj.updatebeta);
  const beta = rawBeta !== null && rawBeta > (release ?? 0) ? rawBeta : null;
  return { release, beta };
}

function pickModeOrThresholdHighest(
  counts: Map<number, number>,
  total: number,
  minAbsolute: number,
  minRatio: number
): number | null {
  if (counts.size === 0 || total <= 0) return null;
  const threshold = Math.max(minAbsolute, Math.ceil(total * minRatio));

  let highestMeetingThreshold: number | null = null;
  let modeVersion: number | null = null;
  let modeCount = -1;

  for (const [version, count] of counts) {
    if (count >= threshold && (highestMeetingThreshold === null || version > highestMeetingThreshold)) {
      highestMeetingThreshold = version;
    }
    if (count > modeCount || (count === modeCount && (modeVersion === null || version > modeVersion))) {
      modeCount = count;
      modeVersion = version;
    }
  }

  return highestMeetingThreshold ?? modeVersion;
}

function inferPlatformReleaseVersion(
  servers: Array<Pick<DstServerSummary, 'platformName' | 'v' | 'kleiofficial'>>,
  betaOnlyVersion: number | null
): number | null {
  const officialCounts = new Map<number, number>();
  let officialTotal = 0;
  const allCounts = new Map<number, number>();
  let allTotal = 0;

  for (const s of servers) {
    const v = Number(s.v);
    if (!Number.isFinite(v) || v <= 0) continue;
    const vInt = Math.trunc(v);
    if (betaOnlyVersion !== null && vInt === betaOnlyVersion) continue;

    allTotal++;
    allCounts.set(vInt, (allCounts.get(vInt) ?? 0) + 1);

    if (s.kleiofficial) {
      officialTotal++;
      officialCounts.set(vInt, (officialCounts.get(vInt) ?? 0) + 1);
    }
  }

  if (officialTotal >= 2) {
    return pickModeOrThresholdHighest(officialCounts, officialTotal, 2, 0.25);
  }
  return pickModeOrThresholdHighest(allCounts, allTotal, 3, 0.05);
}

export function computeLatestVersions(
  servers: Array<Pick<DstServerSummary, 'platformName' | 'v' | 'kleiofficial'>>,
  builds?: KleiBuildsSnapshot | null,
  now = Date.now()
): LatestVersionInfo {
  const betaOnlyVersion =
    builds?.beta && builds.beta > (builds.release ?? 0) ? builds.beta : null;

  const grouped = new Map<string, Array<Pick<DstServerSummary, 'platformName' | 'v' | 'kleiofficial'>>>();
  for (const s of servers) {
    const platform = s.platformName || 'Steam';
    let list = grouped.get(platform);
    if (!list) {
      list = [];
      grouped.set(platform, list);
    }
    list.push(s);
  }

  const byPlatform: Record<string, number> = {};
  let dominantPlatform: string | null = null;
  let dominantCount = 0;

  for (const [platform, list] of grouped) {
    const inferred = inferPlatformReleaseVersion(list, betaOnlyVersion);
    if (inferred !== null) {
      byPlatform[platform] = inferred;
      if (list.length > dominantCount) {
        dominantCount = list.length;
        dominantPlatform = platform;
      }
    }
  }

  const buildsRelease = builds?.release ?? null;
  if (buildsRelease !== null) {
    byPlatform.Steam =
      byPlatform.Steam !== undefined
        ? Math.max(buildsRelease, byPlatform.Steam)
        : buildsRelease;
  }

  const dominantPlatformVersion =
    dominantPlatform !== null ? byPlatform[dominantPlatform] ?? null : null;
  const globalLatest = byPlatform.Steam ?? buildsRelease ?? dominantPlatformVersion ?? null;
  const betaVersion =
    builds?.beta && (!globalLatest || builds.beta > globalLatest) ? builds.beta : null;

  const source: LatestVersionInfo['source'] =
    buildsRelease !== null && servers.length > 0
      ? 'hybrid'
      : buildsRelease !== null
        ? 'klei-builds'
        : 'live-servers';

  return {
    globalLatest,
    betaVersion,
    byPlatform,
    source,
    updatedAt: now,
  };
}

export function getServerVersionStatus(
  version: number,
  platformName: string,
  info?: LatestVersionInfo | null
): { status: VersionStatus; latestVersion: number | null } {
  const latestVersion =
    info?.byPlatform?.[platformName] ??
    (platformName === 'Steam' || platformName === 'Rail'
      ? info?.globalLatest ?? null
      : null);

  if (!Number.isFinite(version) || version <= 0 || latestVersion === null) {
    return { status: 'unknown', latestVersion };
  }

  const vInt = Math.trunc(version);
  if (vInt === latestVersion) {
    return { status: 'latest', latestVersion };
  }
  if (vInt < latestVersion) {
    return { status: 'outdated', latestVersion };
  }
  if ((info?.betaVersion && vInt === info.betaVersion) || vInt - latestVersion <= 50000) {
    return { status: 'beta', latestVersion };
  }
  return { status: 'unknown', latestVersion };
}
