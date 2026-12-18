import type { WorldProgressionFilterMap } from '../../shared/worldProgression';

export interface FavoriteServerEntry {
  rowId: string;
  name: string;
  addr: string;
  port: number;
  region: string;
  platformName: string;
  addedAt: number;
}

export interface FilterState {
  search: string;
  searchType: 'name' | 'tags' | 'host';
  sort: 'none' | 'players' | 'name' | 'maxconnections' | 'version';
  order: 'desc' | 'asc';
  pageSize: number;
  region: string;
  platform: string;
  mode: string;
  intent: string;
  season: string;
  pvp: string;
  mods: string;
  password: string;
  hostType: string;
  population: string;
  worldLayers: string;
  worldProgression: WorldProgressionFilterMap;
  ip: string;
  country: string;
  city: string;
  isp: string;
  favoritesOnly: boolean;
}

export const DEFAULT_FILTER_STATE: FilterState = {
  search: '',
  searchType: 'name',
  sort: 'players',
  order: 'desc',
  pageSize: 50,
  region: 'all',
  platform: 'all',
  mode: 'all',
  intent: 'all',
  season: 'all',
  pvp: 'all',
  mods: 'all',
  password: 'all',
  hostType: 'all',
  population: 'all',
  worldLayers: 'all',
  worldProgression: {},
  ip: '',
  country: '',
  city: '',
  isp: '',
  favoritesOnly: false,
};

const KEYS = {
  FAVORITES: 'dst_sl_favorites_v1',
};

export function loadFavorites(): FavoriteServerEntry[] {
  try {
    const raw = localStorage.getItem(KEYS.FAVORITES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveFavorites(list: FavoriteServerEntry[]): void {
  localStorage.setItem(KEYS.FAVORITES, JSON.stringify(list));
}
