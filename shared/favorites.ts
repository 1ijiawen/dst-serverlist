import type { DstServerSummary } from './types.js';

export interface FavoriteServerEntry {
  rowId: string;
  name: string;
  addr: string;
  port: number;
  region: string;
  platformName: string;
  addedAt: number;
  session?: string;
  host?: string;
}

const INVALID_HOSTS = new Set(['0.0.0.0', '127.0.0.1', '127.0.0.0', '::1', 'localhost']);

/**
 * Normalizes a server addr:port pair for stable fallback matching across rowId resets.
 * Rejects loopback/placeholder addresses so unrelated relay/LAN hosts never collide.
 */
export function normalizeFavoriteEndpoint(addr?: string, port?: number): string | null {
  const normalizedAddr = (addr ?? '').trim().toLowerCase();
  if (!normalizedAddr || !Number.isFinite(port) || Number(port) <= 0) {
    return null;
  }
  if (INVALID_HOSTS.has(normalizedAddr) || /^127\./.test(normalizedAddr)) {
    return null;
  }
  return `${normalizedAddr}:${Math.trunc(Number(port))}`;
}

export function isFavoriteServerMatch(
  fav: Pick<FavoriteServerEntry, 'rowId' | 'session' | 'addr' | 'port'>,
  server: Pick<DstServerSummary, 'rowId' | 'session' | 'addr' | 'port'>
): boolean {
  if (fav.rowId && server.rowId && fav.rowId === server.rowId) {
    return true;
  }
  const favSession = fav.session?.trim();
  const serverSession = server.session?.trim();
  if (favSession && serverSession && favSession === serverSession) {
    return true;
  }
  const favEndpoint = normalizeFavoriteEndpoint(fav.addr, fav.port);
  const serverEndpoint = normalizeFavoriteEndpoint(server.addr, server.port);
  return Boolean(favEndpoint && serverEndpoint && favEndpoint === serverEndpoint);
}

export function findMatchingFavorite(
  favorites: FavoriteServerEntry[],
  server: Pick<DstServerSummary, 'rowId' | 'session' | 'addr' | 'port'>
): FavoriteServerEntry | undefined {
  return favorites.find((fav) => isFavoriteServerMatch(fav, server));
}

export function buildFavoriteQueryParams(favorites: FavoriteServerEntry[]): {
  favoriteIds: string;
  favoriteSessions: string;
  favoriteEndpoints: string;
} {
  const ids = new Set<string>();
  const sessions = new Set<string>();
  const endpoints = new Set<string>();

  for (const fav of favorites) {
    const id = fav.rowId?.trim();
    if (id) ids.add(id);

    const session = fav.session?.trim();
    if (session) sessions.add(session);

    const endpoint = normalizeFavoriteEndpoint(fav.addr, fav.port);
    if (endpoint) endpoints.add(endpoint);
  }

  return {
    favoriteIds: Array.from(ids).join(','),
    favoriteSessions: Array.from(sessions).join(','),
    favoriteEndpoints: Array.from(endpoints).join(','),
  };
}

/**
 * Reconciles stored favorites with newly fetched online servers so legacy entries
 * gain session/host metadata and restarted servers update their stale rowId.
 * Returns the original array reference when nothing changed to avoid React churn.
 */
export function reconcileFavorites(
  favorites: FavoriteServerEntry[],
  onlineServers: DstServerSummary[]
): FavoriteServerEntry[] {
  if (favorites.length === 0 || onlineServers.length === 0) {
    return favorites;
  }

  const byRowId = new Map<string, DstServerSummary>();
  const bySession = new Map<string, DstServerSummary>();
  const byEndpoint = new Map<string, DstServerSummary>();

  for (const srv of onlineServers) {
    if (srv.rowId && !byRowId.has(srv.rowId)) {
      byRowId.set(srv.rowId, srv);
    }
    const sess = srv.session?.trim();
    if (sess && !bySession.has(sess)) {
      bySession.set(sess, srv);
    }
    const ep = normalizeFavoriteEndpoint(srv.addr, srv.port);
    if (ep && !byEndpoint.has(ep)) {
      byEndpoint.set(ep, srv);
    }
  }

  let changed = false;
  const seenRowIds = new Set<string>();
  const next: FavoriteServerEntry[] = [];

  for (const fav of favorites) {
    const sess = fav.session?.trim();
    const ep = normalizeFavoriteEndpoint(fav.addr, fav.port);
    const matched =
      (fav.rowId ? byRowId.get(fav.rowId) : undefined) ??
      (sess ? bySession.get(sess) : undefined) ??
      (ep ? byEndpoint.get(ep) : undefined);

    if (!matched) {
      next.push(fav);
      continue;
    }

    if (seenRowIds.has(matched.rowId)) {
      changed = true;
      continue;
    }
    seenRowIds.add(matched.rowId);

    const nextSession = matched.session || fav.session;
    const nextHost = matched.host || fav.host;

    const itemChanged =
      fav.rowId !== matched.rowId ||
      fav.name !== matched.name ||
      fav.addr !== matched.addr ||
      fav.port !== matched.port ||
      fav.region !== matched.region ||
      fav.platformName !== matched.platformName ||
      fav.session !== nextSession ||
      fav.host !== nextHost;

    if (itemChanged) {
      changed = true;
      next.push({
        rowId: matched.rowId,
        name: matched.name,
        addr: matched.addr,
        port: matched.port,
        region: matched.region,
        platformName: matched.platformName,
        addedAt: fav.addedAt,
        ...(nextSession ? { session: nextSession } : {}),
        ...(nextHost ? { host: nextHost } : {}),
      });
    } else {
      next.push(fav);
    }
  }

  return changed ? next : favorites;
}
