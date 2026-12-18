import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Info, RefreshCw, Search, SlidersHorizontal, Trash2, X } from 'lucide-react';
import type { DstServerSummary, ServerListResponse } from '../../shared/types';
import {
  buildFavoriteQueryParams,
  findMatchingFavorite,
  isFavoriteServerMatch,
  normalizeFavoriteEndpoint,
} from '../../shared/favorites';
import { serializeWorldProgressionFilter } from '../../shared/worldProgression';
import {
  buildConnectCommand,
  FILTER_OPTIONS,
  formatGeoTooltip,
  formatTime,
  REGION_META,
} from '../utils/dstMeta';
import {
  DEFAULT_FILTER_STATE,
  type FavoriteServerEntry,
  type FilterState,
} from '../utils/storage';
import { copyToClipboard } from '../utils/clipboard';
import {
  HostBadge,
  LockBadge,
  ModBadge,
  ModeBadge,
  PausedBadge,
  PlatformBadge,
  PvpBadge,
  SeasonBadge,
} from './DstIcons';
import { DstSpinner } from './DstSpinner';
import { DstText } from './DstText';
import { WorldProgressionPicker } from './WorldProgressionPicker';

interface ServerListPageProps {
  filters: FilterState;
  setFilters: React.Dispatch<React.SetStateAction<FilterState>>;
  favorites: FavoriteServerEntry[];
  onToggleFavorite: (server: DstServerSummary) => void;
  onRemoveFavorite: (fav: FavoriteServerEntry) => void;
  onRemoveOfflineFavorites: (list: FavoriteServerEntry[]) => void;
  onReconcileFavorites: (servers: DstServerSummary[]) => void;
  onOpenDetail: (server: DstServerSummary) => void;
  onGlobalStatsUpdate: (totalServers: number, totalPlayers: number) => void;
  onToast: (msg: string) => void;
}

export const ServerListPage: React.FC<ServerListPageProps> = ({
  filters,
  setFilters,
  favorites,
  onToggleFavorite,
  onRemoveFavorite,
  onRemoveOfflineFavorites,
  onReconcileFavorites,
  onOpenDetail,
  onGlobalStatsUpdate,
  onToast,
}) => {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState(filters.search);
  const [ipInput, setIpInput] = useState(filters.ip);
  const [countryInput, setCountryInput] = useState(filters.country);
  const [cityInput, setCityInput] = useState(filters.city);
  const [ispInput, setIspInput] = useState(filters.isp);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [wpPickerOpen, setWpPickerOpen] = useState(false);

  const wpActiveCount = Object.keys(filters.worldProgression || {}).length;
  const activeFilterCount = [
    filters.region !== 'all',
    filters.intent !== 'all',
    filters.mode !== 'all',
    filters.season !== 'all',
    filters.platform !== 'all',
    filters.pvp !== 'all',
    filters.mods !== 'all',
    filters.password !== 'all',
    filters.hostType !== 'all',
    filters.population !== 'all',
    filters.worldLayers !== 'all',
    wpActiveCount > 0,
    Boolean(filters.ip.trim()),
    Boolean(filters.country.trim()),
    Boolean(filters.city.trim()),
    Boolean(filters.isp.trim()),
    filters.favoritesOnly,
  ].filter(Boolean).length;
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resp, setResp] = useState<ServerListResponse | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Sync external filter jumps (e.g. clicking a tag on Stats page or Favorites button)
  useEffect(() => {
    setSearchInput(filters.search);
    setIpInput(filters.ip);
    setCountryInput(filters.country);
    setCityInput(filters.city);
    setIspInput(filters.isp);
  }, [filters.search, filters.ip, filters.country, filters.city, filters.isp]);

  const favoriteQueryPayload = useMemo(() => buildFavoriteQueryParams(favorites), [favorites]);
  const activeFavoriteIds = filters.favoritesOnly ? favoriteQueryPayload.favoriteIds : '';
  const activeFavoriteSessions = filters.favoritesOnly ? favoriteQueryPayload.favoriteSessions : '';
  const activeFavoriteEndpoints = filters.favoritesOnly
    ? favoriteQueryPayload.favoriteEndpoints
    : '';

  const fetchServers = useCallback(
    async (targetPage: number, forceRefresh = false) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          pageSize: String(filters.pageSize),
          sort: filters.sort,
          order: filters.order,
          search: filters.search,
          searchType: filters.searchType,
          region: filters.region,
          platform: filters.platform,
          mode: filters.mode,
          intent: filters.intent,
          season: filters.season,
          pvp: filters.pvp,
          mods: filters.mods,
          password: filters.password,
          hostType: filters.hostType,
          population: filters.population,
          worldLayers: filters.worldLayers,
          ip: filters.ip,
          country: filters.country,
          city: filters.city,
          isp: filters.isp,
        });
        const wpQuery = serializeWorldProgressionFilter(filters.worldProgression || {});
        if (wpQuery) {
          params.set('worldProgression', wpQuery);
        }
        if (filters.favoritesOnly) {
          params.set('favoritesOnly', 'true');
          params.set('favoriteIds', activeFavoriteIds);
          if (activeFavoriteSessions) {
            params.set('favoriteSessions', activeFavoriteSessions);
          }
          if (activeFavoriteEndpoints) {
            params.set('favoriteEndpoints', activeFavoriteEndpoints);
          }
        }
        if (forceRefresh) {
          params.set('refresh', '1');
        }

        const r = await fetch(`/api/servers?${params.toString()}`, { signal: ctrl.signal });
        const json = (await r.json()) as ServerListResponse & { error?: string };
        if (!r.ok || !json.success) {
          throw new Error(json.error || `请求失败 (HTTP ${r.status})`);
        }
        setResp(json);
        setPage(json.page);
        onGlobalStatsUpdate(json.total, json.totalPlayers);
        onReconcileFavorites(json.data);
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setError((err as Error).message || '加载服务器列表失败');
      } finally {
        setLoading(false);
      }
    },
    [
      filters,
      activeFavoriteIds,
      activeFavoriteSessions,
      activeFavoriteEndpoints,
      onGlobalStatsUpdate,
      onReconcileFavorites,
    ]
  );

  useEffect(() => {
    fetchServers(page, false);
  }, [fetchServers, page]);

  const updateFilter = <K extends keyof FilterState>(key: K, value: FilterState[K]) => {
    setPage(1);
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setFilters((prev) => ({
      ...prev,
      search: searchInput.trim(),
      ip: ipInput.trim(),
      country: countryInput.trim(),
      city: cityInput.trim(),
      isp: ispInput.trim(),
    }));
  };

  const handleResetFilters = () => {
    setPage(1);
    setSearchInput('');
    setIpInput('');
    setCountryInput('');
    setCityInput('');
    setIspInput('');
    setFilters(DEFAULT_FILTER_STATE);
    onToast('过滤器已重置为默认状态');
  };

  const handleCopyConnect = async (
    e: React.MouseEvent,
    server: Pick<DstServerSummary, 'addr' | 'port'>
  ) => {
    e.stopPropagation();
    const cmd = buildConnectCommand(server.addr, server.port);
    const ok = await copyToClipboard(cmd);
    if (ok) {
      onToast(`已复制直连指令：${cmd}`);
    } else {
      onToast(`复制失败，请手动复制：${cmd}`);
    }
  };

  const handleManualRefresh = () => {
    fetchServers(page, true);
    onToast('正在向 Klei 官方 CDN 同步最新全球房间...');
  };

  const totalPages = resp?.totalPages ?? 1;
  const servers = resp?.data ?? [];
  const hasExtraFilters = [
    filters.region !== 'all',
    filters.intent !== 'all',
    filters.mode !== 'all',
    filters.season !== 'all',
    filters.platform !== 'all',
    filters.pvp !== 'all',
    filters.mods !== 'all',
    filters.password !== 'all',
    filters.hostType !== 'all',
    filters.population !== 'all',
    filters.worldLayers !== 'all',
    wpActiveCount > 0,
    Boolean(filters.search.trim()),
    Boolean(filters.ip.trim()),
    Boolean(filters.country.trim()),
    Boolean(filters.city.trim()),
    Boolean(filters.isp.trim()),
  ].some(Boolean);
  const offlineFavorites =
    filters.favoritesOnly && !loading && !error && resp && !hasExtraFilters && resp.totalPages === 1
      ? favorites.filter((fav) => !servers.some((srv) => isFavoriteServerMatch(fav, srv)))
      : [];

  return (
    <div>
      {/* Top 3-Column Control Bar (matching dst.liuyh.com layout) */}
      <section className="dst-panel dst-top-controls">
        {/* Column 1: Search */}
        <form className="dst-ctrl-col" onSubmit={handleSearchSubmit}>
          <div className="dst-ctrl-title">
            <span>选择检索范围并进行查找</span>
          </div>
          <div className="dst-radio-group">
            <label className="dst-radio-label">
              <input
                type="radio"
                name="searchType"
                checked={filters.searchType === 'name'}
                onChange={() => updateFilter('searchType', 'name')}
              />
              服务器名称
            </label>
            <label className="dst-radio-label">
              <input
                type="radio"
                name="searchType"
                checked={filters.searchType === 'tags'}
                onChange={() => updateFilter('searchType', 'tags')}
              />
              服务器标签
            </label>
            <label className="dst-radio-label">
              <input
                type="radio"
                name="searchType"
                checked={filters.searchType === 'host'}
                onChange={() => updateFilter('searchType', 'host')}
              />
              服主 ID
            </label>
          </div>
          <div className="dst-search-row">
            <input
              type="text"
              className="dst-input"
              placeholder={
                filters.searchType === 'name'
                  ? '输入房间名称关键词（回车搜索）...'
                  : filters.searchType === 'tags'
                  ? '输入标签关键词，如 洞穴 / 简体中文 / insight...'
                  : '输入服主 Klei ID，如 KU_...'
              }
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
            <button type="submit" className="dst-btn-square" title="立即搜索" aria-label="搜索">
              <img src="/dst-assets/ui/icon_search.png" alt="搜索" style={{ width: 20, height: 20 }} />
            </button>
          </div>
        </form>

        {/* Column 2: Sorting + Refresh */}
        <div className="dst-ctrl-col">
          <div className="dst-ctrl-title">
            <span>选择排序方式</span>
          </div>
          <div className="dst-sort-grid">
            <div className="dst-sort-spinners">
              <DstSpinner
                value={filters.sort}
                options={FILTER_OPTIONS.sort}
                onChange={(v) => updateFilter('sort', v as FilterState['sort'])}
                ariaLabel="排序字段"
              />
              <DstSpinner
                value={filters.order}
                options={FILTER_OPTIONS.order}
                onChange={(v) => updateFilter('order', v as FilterState['order'])}
                ariaLabel="排序方向"
              />
            </div>
            <button
              type="button"
              className="dst-btn dst-refresh-btn"
              onClick={handleManualRefresh}
              disabled={loading}
              title="强制刷新全球服务器数据"
            >
              <img
                src="/dst-assets/ui/icon_refresh.png"
                alt=""
                className="dst-ui-icon"
                style={{ width: 18, height: 18, filter: 'brightness(0.15)' }}
              />
              <span>刷新</span>
            </button>
          </div>
        </div>

        {/* Column 3: Status Metadata */}
        <div className="dst-ctrl-col" style={{ justifyContent: 'center' }}>
          <div className="dst-update-meta">
            <div>
              数据更新时间：<strong style={{ color: '#e8be6b' }}>{formatTime(resp?.updatedAt ?? 0)}</strong>
            </div>
            <div className="dst-update-hint">
              双击房间查看详情（玩家 / Mod / 世界）
            </div>
          </div>
        </div>
      </section>

      {/* Main 2-Column Layout: Left Server List (or World Progression Picker) + Right Filter Sidebar */}
      <div className="dst-browser-grid">
        {wpPickerOpen ? (
          <WorldProgressionPicker
            value={filters.worldProgression || {}}
            onChange={(next) => updateFilter('worldProgression', next)}
            onClose={() => setWpPickerOpen(false)}
            matchedCount={resp?.filteredTotal}
            totalCount={filters.favoritesOnly ? favorites.length : resp?.total}
          />
        ) : (
        <section className="dst-panel dst-list-panel">
          <div className="dst-list-header">
            <div className="dst-panel-heading">
              <span>{filters.favoritesOnly ? '我的收藏服务器' : '全球服务器列表'}</span>
              {resp && (
                <span className="dst-count-badge">
                  {filters.favoritesOnly ? (
                    <>
                      在线 <strong>{resp.filteredTotal.toLocaleString()}</strong> / 收藏{' '}
                      {favorites.length.toLocaleString()} · 匹配人数{' '}
                      <strong>{resp.filteredPlayers.toLocaleString()}</strong>
                    </>
                  ) : (
                    <>
                      显示 <strong>{resp.filteredTotal.toLocaleString()}</strong> /{' '}
                      {resp.total.toLocaleString()} · 匹配人数{' '}
                      <strong>{resp.filteredPlayers.toLocaleString()}</strong>
                    </>
                  )}
                </span>
              )}
            </div>

            <div className="dst-pager-bar">
              <div className="dst-pager-group">
                <button
                  type="button"
                  className="dst-spinner-arrow dst-spinner-prev"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  title="上一页"
                  aria-label="上一页"
                />
                <input
                  type="number"
                  min={1}
                  max={totalPages}
                  className="dst-page-jump"
                  value={page}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (v >= 1 && v <= totalPages) setPage(v);
                  }}
                  aria-label="当前页码"
                />
                <span style={{ color: '#bfa886' }}>/ {totalPages}</span>
                <button
                  type="button"
                  className="dst-spinner-arrow dst-spinner-next"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  title="下一页"
                  aria-label="下一页"
                />
              </div>

              <div className="dst-pager-group">
                <span style={{ color: '#b69f7d', fontSize: 12 }}>单页</span>
                <DstSpinner
                  compact
                  value={String(filters.pageSize)}
                  options={FILTER_OPTIONS.pageSize}
                  onChange={(v) => updateFilter('pageSize', Number(v))}
                  ariaLabel="单页显示数量"
                />
              </div>

              <button
                type="button"
                className={`dst-btn dst-btn-sm dst-mobile-filter-btn ${mobileFiltersOpen ? '' : 'dst-btn-dark'}`}
                onClick={() => setMobileFiltersOpen((v) => !v)}
              >
                <SlidersHorizontal size={13} />
                <span>
                  {mobileFiltersOpen
                    ? '收起筛选'
                    : activeFilterCount > 0
                    ? `筛选 (${activeFilterCount})`
                    : '筛选'}
                </span>
              </button>
            </div>
          </div>

          <div className="dst-rows-scroll-anchor">
            <div className="dst-server-rows">
            {error && (
              <div className="dst-empty-state">
                <div style={{ color: '#ff9c8a', fontWeight: 700 }}>加载失败：{error}</div>
                <button type="button" className="dst-btn" onClick={handleManualRefresh}>
                  重新加载
                </button>
              </div>
            )}

            {!error && loading && servers.length === 0 && (
              <div className="dst-empty-state">
                <RefreshCw size={28} color="#e8be6b" />
                <div>正在从 Klei 全球节点同步实时服务器列表...</div>
              </div>
            )}

            {!error && !loading && servers.length === 0 && offlineFavorites.length === 0 && (
              <div className="dst-empty-state">
                <div style={{ fontSize: 15, color: '#e8be6b', fontWeight: 700 }}>
                  {filters.favoritesOnly && favorites.length === 0
                    ? '还没有收藏任何服务器'
                    : filters.favoritesOnly
                    ? '当前筛选条件下没有匹配的在线收藏服务器'
                    : '没有符合当前筛选条件的服务器'}
                </div>
                <div style={{ fontSize: 12.5 }}>
                  {filters.favoritesOnly && favorites.length === 0
                    ? '点击任意服务器右侧的星标即可加入收藏。'
                    : filters.favoritesOnly
                    ? '尝试放宽部分筛选条件或点击下方按钮重置。'
                    : '尝试放宽部分筛选条件或点击右侧的“重置”按钮。'}
                </div>
                {filters.favoritesOnly && favorites.length === 0 ? (
                  <button
                    type="button"
                    className="dst-btn dst-btn-sm"
                    onClick={() => updateFilter('favoritesOnly', false)}
                  >
                    返回全部服务器
                  </button>
                ) : (
                  <button type="button" className="dst-btn dst-btn-sm" onClick={handleResetFilters}>
                    重置全部过滤器
                  </button>
                )}
              </div>
            )}

            {servers.map((server) => {
              const isSelected = selectedRowId === server.rowId;
              const isFav = Boolean(findMatchingFavorite(favorites, server));
              const isFull =
                server.maxconnections > 0 && server.connected >= server.maxconnections;
              const ratio =
                server.maxconnections > 0
                  ? Math.min(100, Math.round((server.connected / server.maxconnections) * 100))
                  : 0;

              const geoTip = formatGeoTooltip(server.geo);
              const flagCode = server.geo?.countryCode?.toLowerCase() || '';

              return (
                <div
                  key={server.rowId}
                  className={`dst-server-row ${isSelected ? 'selected' : ''}`}
                  onClick={() => setSelectedRowId(server.rowId)}
                  onDoubleClick={() => onOpenDetail(server)}
                >
                  <div className="dst-row-main">
                    <div className="dst-row-name-line">
                      <span
                        className="dst-flag-wrap"
                        data-tooltip={geoTip}
                        aria-label={geoTip}
                      >
                        {flagCode ? (
                          <span className={`dst-flag fi fi-${flagCode}`} />
                        ) : (
                          <span className="dst-flag dst-flag-fallback">🌐</span>
                        )}
                      </span>
                      <span className="dst-row-name">
                        <DstText text={server.name} />
                      </span>
                    </div>
                  </div>

                  <div className="dst-row-badges">
                    <PlatformBadge platformName={server.platformName} />
                    <ModeBadge mode={server.mode} />
                    <SeasonBadge season={server.season} />
                    <HostBadge
                      dedicated={server.dedicated}
                      clienthosted={server.clienthosted}
                      kleiofficial={server.kleiofficial}
                      fo={server.fo}
                      clanonly={server.clanonly}
                    />
                    {server.mods && <ModBadge />}
                    {server.pvp && <PvpBadge />}
                    {server.password && <LockBadge />}
                    {server.serverpaused && <PausedBadge />}
                  </div>

                  <div className="dst-row-players">
                    <div
                      className={`dst-players-text ${
                        isFull ? 'full' : server.connected === 0 ? 'empty' : ''
                      }`}
                    >
                      <span>
                        {server.connected}/{server.maxconnections}
                      </span>
                      <img src="/dst-assets/ui/icon_players.png" alt="" className="dst-players-icon" />
                    </div>
                    <div className="dst-players-bar">
                      <div
                        className={`dst-players-fill ${isFull ? 'full' : ''}`}
                        style={{ width: `${ratio}%` }}
                      />
                    </div>
                  </div>

                  <div className="dst-row-actions">
                    <button
                      type="button"
                      className={`dst-row-action-btn ${isFav ? 'favorited' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite(server);
                      }}
                      title={isFav ? '取消收藏' : '收藏此服务器'}
                    >
                      <img
                        src={isFav ? '/dst-assets/ui/star_on.png' : '/dst-assets/ui/star_off.png'}
                        alt={isFav ? '已收藏' : '收藏'}
                        className="dst-star-img"
                      />
                    </button>
                    <button
                      type="button"
                      className="dst-row-action-btn"
                      onClick={(e) => handleCopyConnect(e, server)}
                      title={`一键复制直连指令: ${buildConnectCommand(server.addr, server.port)}`}
                    >
                      <Copy size={13} />
                    </button>
                    <button
                      type="button"
                      className="dst-row-action-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenDetail(server);
                      }}
                      title="查看服务器详情（概要 / 玩家 / 世界）"
                    >
                      <Info size={14} />
                    </button>
                  </div>
                </div>
              );
            })}

            {offlineFavorites.length > 0 && (
              <>
                <div className="dst-offline-section-bar">
                  <span className="dst-offline-section-title">
                    离线或未找到的收藏 ({offlineFavorites.length}) · 服务器可能已关闭或更换了地址
                  </span>
                  <button
                    type="button"
                    className="dst-btn dst-btn-dark dst-btn-sm"
                    onClick={() => onRemoveOfflineFavorites(offlineFavorites)}
                  >
                    <Trash2 size={13} />
                    清理离线收藏
                  </button>
                </div>

                {offlineFavorites.map((fav) => {
                  const directEndpoint = normalizeFavoriteEndpoint(fav.addr, fav.port);
                  const regionLabel = REGION_META[fav.region]?.short || fav.region;
                  return (
                    <div
                      key={`offline-${fav.rowId}-${fav.addedAt}`}
                      className="dst-server-row offline"
                    >
                      <div className="dst-row-main">
                        <div className="dst-row-name-line">
                          <span className="dst-row-name">
                            <DstText text={fav.name} />
                          </span>
                        </div>
                        {(regionLabel || directEndpoint) && (
                          <div className="dst-row-sub">
                            {regionLabel && <span>{regionLabel}</span>}
                            {directEndpoint && (
                              <span className="dst-row-sub-ip">{directEndpoint}</span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="dst-row-badges">
                        {fav.platformName && <PlatformBadge platformName={fav.platformName} />}
                        <span className="dst-offline-pill">离线 / 未在线</span>
                      </div>

                      <div className="dst-row-players">
                        <div className="dst-players-text empty">
                          <span>离线</span>
                        </div>
                      </div>

                      <div className="dst-row-actions">
                        <button
                          type="button"
                          className="dst-row-action-btn favorited"
                          onClick={() => onRemoveFavorite(fav)}
                          title="取消收藏"
                        >
                          <img
                            src="/dst-assets/ui/star_on.png"
                            alt="已收藏"
                            className="dst-star-img"
                          />
                        </button>
                        <button
                          type="button"
                          className="dst-row-action-btn"
                          disabled={!directEndpoint}
                          onClick={(e) => handleCopyConnect(e, fav)}
                          title={
                            directEndpoint
                              ? `一键复制直连指令: ${buildConnectCommand(fav.addr, fav.port)}`
                              : '该服务器无公网直连地址'
                          }
                        >
                          <Copy size={13} />
                        </button>
                        <button
                          type="button"
                          className="dst-row-action-btn"
                          onClick={() => {
                            setPage(1);
                            setSearchInput(fav.name);
                            setIpInput('');
                            setCountryInput('');
                            setCityInput('');
                            setIspInput('');
                            setFilters({
                              ...DEFAULT_FILTER_STATE,
                              searchType: 'name',
                              search: fav.name,
                            });
                          }}
                          title="按房名在全服列表中查找"
                        >
                          <Search size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </>
            )}
            </div>
          </div>
        </section>
        )}

        {/* Right Sidebar: Multi-Dimensional Filter Panel */}
        <aside className={`dst-panel dst-filter-sidebar ${mobileFiltersOpen ? 'mobile-open' : ''}`}>
          <div className="dst-filter-header">
            <div className="dst-panel-heading" style={{ fontSize: 16 }}>
              过滤
            </div>
            <div className="dst-filter-header-actions">
              <button
                type="button"
                className="dst-btn dst-btn-sm"
                onClick={handleResetFilters}
              >
                <img
                  src="/dst-assets/ui/icon_reset.png"
                  alt=""
                  className="dst-ui-icon"
                  style={{ width: 15, height: 15, filter: 'brightness(0.15)' }}
                />
                重设过滤
              </button>
              <button
                type="button"
                className="dst-btn dst-btn-dark dst-btn-sm dst-mobile-filter-close"
                onClick={() => setMobileFiltersOpen(false)}
                aria-label="收起筛选面板"
              >
                <X size={14} />
                收起
              </button>
            </div>
          </div>

          <div className="dst-filter-list">
            <div className="dst-filter-item">
              <span className="dst-filter-label">游戏区域:</span>
              <DstSpinner
                value={filters.region}
                options={FILTER_OPTIONS.region}
                onChange={(v) => updateFilter('region', v)}
                ariaLabel="游戏区域"
                highlightWhenNot="all"
              />
            </div>

            <div className="dst-filter-item">
              <span className="dst-filter-label">游戏风格:</span>
              <DstSpinner
                value={filters.intent}
                options={FILTER_OPTIONS.intent}
                onChange={(v) => updateFilter('intent', v)}
                ariaLabel="玩法风格"
                highlightWhenNot="all"
              />
            </div>

            <div className="dst-filter-item">
              <span className="dst-filter-label">世界进度:</span>
              <button
                type="button"
                className={`dst-wp-trigger-btn ${wpPickerOpen || wpActiveCount > 0 ? 'is-active' : ''}`}
                onClick={() => {
                  setWpPickerOpen((v) => !v);
                  setMobileFiltersOpen(false);
                }}
              >
                {wpPickerOpen
                  ? '选择中……'
                  : wpActiveCount > 0
                  ? `自定义 (${wpActiveCount})`
                  : '任意'}
              </button>
            </div>

            <div className="dst-filter-item">
              <span className="dst-filter-label">游戏模式:</span>
              <DstSpinner
                value={filters.mode}
                options={FILTER_OPTIONS.mode}
                onChange={(v) => updateFilter('mode', v)}
                ariaLabel="游戏模式"
                highlightWhenNot="all"
              />
            </div>

            <div className="dst-filter-item">
              <span className="dst-filter-label">季节:</span>
              <DstSpinner
                value={filters.season}
                options={FILTER_OPTIONS.season}
                onChange={(v) => updateFilter('season', v)}
                ariaLabel="季节"
                highlightWhenNot="all"
              />
            </div>

            <div className="dst-filter-item">
              <span className="dst-filter-label">游戏平台:</span>
              <DstSpinner
                value={filters.platform}
                options={FILTER_OPTIONS.platform}
                onChange={(v) => updateFilter('platform', v)}
                ariaLabel="游戏平台"
                highlightWhenNot="all"
              />
            </div>

            <div className="dst-filter-item">
              <span className="dst-filter-label">玩家对战:</span>
              <DstSpinner
                value={filters.pvp}
                options={FILTER_OPTIONS.pvp}
                onChange={(v) => updateFilter('pvp', v)}
                ariaLabel="启用PVP"
                highlightWhenNot="all"
              />
            </div>

            <div className="dst-filter-item">
              <span className="dst-filter-label">启用模组:</span>
              <DstSpinner
                value={filters.mods}
                options={FILTER_OPTIONS.mods}
                onChange={(v) => updateFilter('mods', v)}
                ariaLabel="启用Mod"
                highlightWhenNot="all"
              />
            </div>

            <div className="dst-filter-item">
              <span className="dst-filter-label">密码保护:</span>
              <DstSpinner
                value={filters.password}
                options={FILTER_OPTIONS.password}
                onChange={(v) => updateFilter('password', v)}
                ariaLabel="需要密码"
                highlightWhenNot="all"
              />
            </div>

            <div className="dst-filter-item">
              <span className="dst-filter-label">服务器类型:</span>
              <DstSpinner
                value={filters.hostType}
                options={FILTER_OPTIONS.hostType}
                onChange={(v) => updateFilter('hostType', v)}
                ariaLabel="服务器类型"
                highlightWhenNot="all"
              />
            </div>

            <div className="dst-filter-item">
              <span className="dst-filter-label">人数/上限:</span>
              <DstSpinner
                value={filters.population}
                options={FILTER_OPTIONS.population}
                onChange={(v) => updateFilter('population', v)}
                ariaLabel="人数上限比例"
                highlightWhenNot="all"
              />
            </div>

            <div className="dst-filter-item">
              <span className="dst-filter-label">世界层数:</span>
              <DstSpinner
                value={filters.worldLayers}
                options={FILTER_OPTIONS.worldLayers}
                onChange={(v) => updateFilter('worldLayers', v)}
                ariaLabel="世界层数"
                highlightWhenNot="all"
              />
            </div>

            <div className="dst-filter-divider" />

            <form
              className="dst-filter-item"
              onSubmit={(e) => {
                e.preventDefault();
                updateFilter('ip', ipInput.trim());
              }}
            >
              <span className="dst-filter-label">IP 地址</span>
              <input
                type="text"
                className="dst-input"
                placeholder="如 118.33."
                value={ipInput}
                onChange={(e) => setIpInput(e.target.value)}
                onBlur={() => {
                  if (ipInput.trim() !== filters.ip) {
                    updateFilter('ip', ipInput.trim());
                  }
                }}
              />
            </form>

            <form
              className="dst-filter-item"
              onSubmit={(e) => {
                e.preventDefault();
                updateFilter('country', countryInput.trim());
              }}
            >
              <span className="dst-filter-label">国家或地区</span>
              <input
                type="text"
                className="dst-input"
                placeholder="中英文名 / 代码"
                value={countryInput}
                onChange={(e) => setCountryInput(e.target.value)}
                onBlur={() => {
                  if (countryInput.trim() !== filters.country) {
                    updateFilter('country', countryInput.trim());
                  }
                }}
              />
            </form>

            <form
              className="dst-filter-item"
              onSubmit={(e) => {
                e.preventDefault();
                updateFilter('city', cityInput.trim());
              }}
            >
              <span className="dst-filter-label">城市</span>
              <input
                type="text"
                className="dst-input"
                placeholder="如 江苏 / 北京"
                value={cityInput}
                onChange={(e) => setCityInput(e.target.value)}
                onBlur={() => {
                  if (cityInput.trim() !== filters.city) {
                    updateFilter('city', cityInput.trim());
                  }
                }}
              />
            </form>

            <form
              className="dst-filter-item"
              onSubmit={(e) => {
                e.preventDefault();
                updateFilter('isp', ispInput.trim());
              }}
            >
              <span className="dst-filter-label">ISP</span>
              <input
                type="text"
                className="dst-input"
                placeholder="如 电信 / 联通 / 腾讯"
                value={ispInput}
                onChange={(e) => setIspInput(e.target.value)}
                onBlur={() => {
                  if (ispInput.trim() !== filters.isp) {
                    updateFilter('isp', ispInput.trim());
                  }
                }}
              />
            </form>
          </div>

          <button
            type="button"
            className="dst-btn dst-btn-sm dst-mobile-filter-done"
            onClick={() => setMobileFiltersOpen(false)}
          >
            完成并收起筛选
          </button>

          <div className="dst-tip-box">
            <strong style={{ color: '#e8be6b' }}>小提示：</strong>
            <br />• 点击下拉框中间文字可直接展开快速选择，也可用左右箭头切换。
            <br />• 复制直连代码后，在饥荒游戏主界面按 <code style={{ color: '#ffd875' }}>~</code>{' '}
            打开控制台，粘贴回车即可直连进入！
          </div>
        </aside>
      </div>
    </div>
  );
};
