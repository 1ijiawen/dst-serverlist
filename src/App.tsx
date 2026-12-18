import React, { useCallback, useEffect, useState } from 'react';
import type { DstServerSummary } from '../shared/types';
import { Navbar, type PageTab } from './components/Navbar';
import { ServerListPage } from './components/ServerListPage';
import { ServerDetailModal } from './components/ServerDetailModal';
import { StatsPage } from './components/StatsPage';
import {
  DEFAULT_FILTER_STATE,
  loadFavorites,
  saveFavorites,
  type FavoriteServerEntry,
  type FilterState,
} from './utils/storage';

const ICP_RECORD = ''; // 如需展示 ICP 备案号，直接填写在此处

interface ToastItem {
  id: number;
  text: string;
}

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<PageTab>('list');
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTER_STATE);

  const [favorites, setFavorites] = useState<FavoriteServerEntry[]>(() => loadFavorites());

  const [totalServers, setTotalServers] = useState(0);
  const [totalPlayers, setTotalPlayers] = useState(0);

  const [detailServer, setDetailServer] = useState<DstServerSummary | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const handleGlobalStatsUpdate = useCallback(
    (servers: number, players: number) => {
      setTotalServers(servers);
      setTotalPlayers(players);
    },
    []
  );

  const handleToggleFavorite = useCallback(
    (server: DstServerSummary) => {
      setFavorites((prev) => {
        const exists = prev.some((f) => f.rowId === server.rowId);
        let next: FavoriteServerEntry[];
        if (exists) {
          next = prev.filter((f) => f.rowId !== server.rowId);
          pushToast(`已取消收藏：${server.name}`);
        } else {
          next = [
            {
              rowId: server.rowId,
              name: server.name,
              addr: server.addr,
              port: server.port,
              region: server.region,
              platformName: server.platformName,
              addedAt: Date.now(),
            },
            ...prev,
          ];
          pushToast(`已加入收藏夹：${server.name}`);
        }
        saveFavorites(next);
        return next;
      });
    },
    [pushToast]
  );

  const handleFilterByTag = useCallback(
    (tag: string) => {
      setFilters((prev) => ({
        ...prev,
        favoritesOnly: false,
        searchType: 'tags',
        search: tag,
      }));
      setActiveTab('list');
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      pushToast(`正在按标签筛选：${tag}`);
    },
    [pushToast]
  );

  const handleJumpFavorites = () => {
    setActiveTab('list');
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    setFilters((prev) => ({
      ...prev,
      favoritesOnly: !prev.favoritesOnly,
    }));
  };

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [activeTab]);

  return (
    <div className="dst-app">
      <Navbar
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        totalServers={totalServers}
        totalPlayers={totalPlayers}
        favoritesCount={favorites.length}
        onJumpFavorites={handleJumpFavorites}
      />

      <main className="dst-main">
        {activeTab === 'list' && (
          <ServerListPage
            filters={filters}
            setFilters={setFilters}
            favorites={favorites}
            onToggleFavorite={handleToggleFavorite}
            onOpenDetail={(s) => setDetailServer(s)}
            onGlobalStatsUpdate={handleGlobalStatsUpdate}
            onToast={pushToast}
          />
        )}

        {activeTab === 'stats' && (
          <StatsPage onClickTag={handleFilterByTag} onToast={pushToast} />
        )}
      </main>

      <footer className="dst-footer">
        © {new Date().getFullYear()} 饥荒服务器查询 · 非官方玩家工具 · Don&apos;t Starve Together ©
        Klei Entertainment
        {ICP_RECORD && (
          <>
            {' '}
            ·{' '}
            <a href="https://beian.miit.gov.cn/" target="_blank" rel="noreferrer">
              {ICP_RECORD}
            </a>
          </>
        )}
      </footer>

      {detailServer && (
        <ServerDetailModal
          server={detailServer}
          isFavorite={favorites.some((f) => f.rowId === detailServer.rowId)}
          onToggleFavorite={handleToggleFavorite}
          onClose={() => setDetailServer(null)}
          onFilterByTag={handleFilterByTag}
          onToast={pushToast}
        />
      )}

      {/* DST Toast Notifications */}
      <div className="dst-toast-container" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="dst-toast">
            🔥 {t.text}
          </div>
        ))}
      </div>
    </div>
  );
};

export default App;
