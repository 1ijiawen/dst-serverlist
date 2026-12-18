import type express from 'express';
import { normalizeFavoriteEndpoint } from '../shared/favorites.js';
import type { DstServerSummary } from '../shared/types.js';
import {
  matchesWorldProgressionMask,
  parseWorldProgressionQuery,
} from '../shared/worldProgression.js';

const zhCollator = new Intl.Collator('zh-CN');

function parseCsvSet(raw: unknown): Set<string> {
  const str = String(raw ?? '').trim();
  if (!str) return new Set();
  return new Set(
    str
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

function compareRowId(a: DstServerSummary, b: DstServerSummary): number {
  return a.rowId < b.rowId ? -1 : a.rowId > b.rowId ? 1 : 0;
}

export function parseTrustProxy(raw?: string): boolean | number | string {
  const trimmed = raw?.trim();
  if (!trimmed) return 1;
  const lower = trimmed.toLowerCase();
  if (lower === 'false' || lower === '0') return false;
  if (lower === 'true') return true;
  if (/^\d+$/.test(trimmed)) return Number.parseInt(trimmed, 10);
  return trimmed;
}

// Lightweight in-memory per-IP rate limiter (zero external dependencies)
export function createRateLimiter(options: {
  windowMs: number;
  max: number;
  message: string;
  maxEntries?: number;
}): express.RequestHandler {
  const maxEntries = options.maxEntries ?? 10_000;
  const hits = new Map<string, { count: number; resetAt: number }>();

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [ip, rec] of hits) {
      if (rec.resetAt <= now) hits.delete(ip);
    }
  }, 60_000);
  cleanup.unref();

  return (req, res, next) => {
    const now = Date.now();
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    let rec = hits.get(ip);
    if (!rec || rec.resetAt <= now) {
      if (rec) {
        hits.delete(ip);
      } else if (hits.size >= maxEntries) {
        for (const [k, v] of hits) {
          if (v.resetAt <= now) hits.delete(k);
        }
        if (hits.size >= maxEntries) {
          const evictTarget = Math.max(1, Math.floor(maxEntries * 0.1));
          let evicted = 0;
          for (const k of hits.keys()) {
            hits.delete(k);
            evicted++;
            if (evicted >= evictTarget) break;
          }
        }
      }
      rec = { count: 1, resetAt: now + options.windowMs };
      hits.set(ip, rec);
      return next();
    }

    rec.count += 1;
    if (rec.count > options.max) {
      const retryAfterSec = Math.max(1, Math.ceil((rec.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        success: false,
        error: `${options.message}（约 ${retryAfterSec} 秒后重试）`,
      });
      return;
    }
    next();
  };
}

export function filterServers(
  all: DstServerSummary[],
  query: Record<string, unknown>
): DstServerSummary[] {
  const search = String(query.search ?? '').trim().toLowerCase();
  const searchType = String(query.searchType ?? 'name');
  const region = String(query.region ?? 'all');
  const platform = String(query.platform ?? 'all');
  const mode = String(query.mode ?? 'all');
  const intent = String(query.intent ?? 'all');
  const season = String(query.season ?? 'all');
  const pvp = String(query.pvp ?? 'all');
  const mods = String(query.mods ?? 'all');
  const password = String(query.password ?? 'all');
  const hostType = String(query.hostType ?? 'all');
  const population = String(query.population ?? 'all');
  const worldLayers = String(query.worldLayers ?? 'all');
  const wpFilter = parseWorldProgressionQuery(String(query.worldProgression ?? ''));
  const ip = String(query.ip ?? '').trim().toLowerCase();
  const country = String(query.country ?? '').trim().toLowerCase();
  const city = String(query.city ?? '').trim().toLowerCase();
  const isp = String(query.isp ?? '').trim().toLowerCase();
  const favoritesOnly = String(query.favoritesOnly ?? '') === 'true';
  const favoriteIds = favoritesOnly ? parseCsvSet(query.favoriteIds) : null;
  const favoriteSessions = favoritesOnly ? parseCsvSet(query.favoriteSessions) : null;
  const favoriteEndpoints = favoritesOnly
    ? new Set(
        Array.from(parseCsvSet(query.favoriteEndpoints)).map((ep) => ep.toLowerCase())
      )
    : null;
  const hasAnyFavoriteCriteria = Boolean(
    favoriteIds?.size || favoriteSessions?.size || favoriteEndpoints?.size
  );

  return all.filter((s) => {
    if (favoritesOnly) {
      if (!hasAnyFavoriteCriteria) return false;
      const matchesId = Boolean(favoriteIds?.has(s.rowId));
      const matchesSession = Boolean(s.session && favoriteSessions?.has(s.session));
      const ep = normalizeFavoriteEndpoint(s.addr, s.port);
      const matchesEndpoint = Boolean(ep && favoriteEndpoints?.has(ep));
      if (!matchesId && !matchesSession && !matchesEndpoint) return false;
    }

    if (search) {
      if (searchType === 'tags') {
        if (!s.tagsRaw.toLowerCase().includes(search)) return false;
      } else if (searchType === 'host') {
        if (!s.host.toLowerCase().includes(search)) return false;
      } else {
        if (!s.name.toLowerCase().includes(search)) return false;
      }
    }

    if (region !== 'all' && s.region !== region) return false;
    if (platform !== 'all' && s.platformName !== platform) return false;
    if (mode !== 'all' && s.mode !== mode) return false;
    if (intent !== 'all' && s.intent !== intent) return false;
    if (season !== 'all') {
      if (season === 'unknown') {
        if (s.season) return false;
      } else if (s.season !== season) {
        return false;
      }
    }

    if (pvp === 'on' && !s.pvp) return false;
    if (pvp === 'off' && s.pvp) return false;

    if (mods === 'on' && !s.mods) return false;
    if (mods === 'off' && s.mods) return false;

    if (password === 'yes' && !s.password) return false;
    if (password === 'no' && s.password) return false;

    if (hostType !== 'all') {
      switch (hostType) {
        case 'dedicated':
          if (!s.dedicated || s.clienthosted) return false;
          break;
        case 'client':
          if (!s.clienthosted) return false;
          break;
        case 'official':
          if (!s.kleiofficial) return false;
          break;
        case 'clan':
          if (!s.steamclanid) return false;
          break;
        case 'clanonly':
          if (!s.clanonly) return false;
          break;
        case 'friends':
          if (!s.fo) return false;
          break;
      }
    }

    if (population !== 'all') {
      const ratio = s.maxconnections > 0 ? s.connected / s.maxconnections : 0;
      switch (population) {
        case 'nonempty':
          if (s.connected <= 0) return false;
          break;
        case 'notfull':
          if (s.maxconnections > 0 && s.connected >= s.maxconnections) return false;
          break;
        case 'under50':
          if (ratio >= 0.5) return false;
          break;
        case 'over50':
          if (ratio <= 0.5) return false;
          break;
      }
    }

    if (worldLayers !== 'all') {
      if (worldLayers === 'single' && s.secondariesCount !== 0) return false;
      if (worldLayers === 'dual' && s.secondariesCount !== 1) return false;
      if (worldLayers === 'multi' && s.secondariesCount < 2) return false;
    }

    if (
      wpFilter.hasFilters &&
      !matchesWorldProgressionMask(s.worldProgressionMask, wpFilter.mustMask, wpFilter.cantMask)
    ) {
      return false;
    }

    if (ip && !s.addr.toLowerCase().includes(ip)) return false;

    if (country) {
      const matchCountry =
        s.geo.countryName.toLowerCase().includes(country) ||
        s.geo.countryEn.toLowerCase().includes(country) ||
        s.geo.countryCode.toLowerCase() === country;
      if (!matchCountry) return false;
    }

    if (city) {
      const cityBlob = `${s.geo.province}${s.geo.city}`.toLowerCase();
      if (!cityBlob.includes(city)) return false;
    }

    if (isp && !s.geo.isp.toLowerCase().includes(isp)) return false;

    return true;
  });
}

export function sortServers(
  list: DstServerSummary[],
  sort: string,
  order: string
): DstServerSummary[] {
  if (sort === 'none') return list;
  const dir = order === 'asc' ? 1 : -1;
  const copy = [...list];
  copy.sort((a, b) => {
    let cmp = 0;
    switch (sort) {
      case 'players':
        cmp =
          (a.connected - b.connected) * dir ||
          (a.maxconnections - b.maxconnections) * dir;
        break;
      case 'name':
        cmp = zhCollator.compare(a.name, b.name) * dir;
        break;
      case 'maxconnections':
        cmp =
          (a.maxconnections - b.maxconnections) * dir ||
          (a.connected - b.connected) * dir;
        break;
      case 'version':
        cmp = (a.v - b.v) * dir || (a.connected - b.connected) * dir;
        break;
      default:
        return 0;
    }
    return cmp || compareRowId(a, b);
  });
  return copy;
}
