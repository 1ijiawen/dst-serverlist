import React from 'react';
import { BarChart3, Globe } from 'lucide-react';
import { CampfireLogo } from './DstIcons';

export type PageTab = 'list' | 'stats';

interface NavbarProps {
  activeTab: PageTab;
  onChangeTab: (tab: PageTab) => void;
  totalServers: number;
  totalPlayers: number;
  favoritesCount: number;
  onJumpFavorites: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  onChangeTab,
  totalServers,
  totalPlayers,
  favoritesCount,
  onJumpFavorites,
}) => {
  return (
    <header className="dst-navbar">
      <div className="dst-navbar-inner">
        <div className="dst-brand" onClick={() => onChangeTab('list')} role="button" tabIndex={0}>
          <CampfireLogo size={36} />
          <div>
            <div className="dst-brand-title">饥荒服务器查询</div>
            <div className="dst-brand-sub">DST Global Server Browser</div>
          </div>
        </div>

        <nav className="dst-nav-links" aria-label="主导航">
          <button
            type="button"
            className={`dst-nav-tab ${activeTab === 'list' ? 'active' : ''}`}
            onClick={() => onChangeTab('list')}
          >
            <Globe size={15} />
            服务器列表
          </button>
          <button
            type="button"
            className={`dst-nav-tab ${activeTab === 'stats' ? 'active' : ''}`}
            onClick={() => onChangeTab('stats')}
          >
            <BarChart3 size={15} />
            数据统计
          </button>
        </nav>

        <div className="dst-nav-right">
          <div className="dst-live-pill" title="来自 Klei 官方 CDN 全球实时聚合数据">
            <span className="dst-live-dot" />
            <span>
              房间 <strong>{totalServers.toLocaleString()}</strong>
            </span>
            <span>·</span>
            <span>
              在线 <strong>{totalPlayers.toLocaleString()}</strong> 人
            </span>
          </div>

          <button
            type="button"
            className="dst-token-btn"
            onClick={onJumpFavorites}
            title="快速筛选已收藏的服务器"
          >
            <img
              src={favoritesCount > 0 ? '/dst-assets/ui/star_on.png' : '/dst-assets/ui/star_off.png'}
              alt=""
              style={{ width: 16, height: 16 }}
            />
            收藏 ({favoritesCount})
          </button>
        </div>
      </div>
    </header>
  );
};
