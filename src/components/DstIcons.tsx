import React from 'react';
import { MODE_LABELS, PLATFORM_LABELS, SEASON_META } from '../utils/dstMeta';

export const CampfireLogo: React.FC<{ size?: number }> = ({ size = 38 }) => (
  <img
    src="/dst-assets/ui/dst_game_icon.png"
    width={size}
    height={size}
    alt="饥荒联机版"
    className="dst-campfire-img"
    aria-hidden="true"
  />
);

export const SeasonBadge: React.FC<{ season: string }> = ({ season }) => {
  const s = season.toLowerCase();
  const meta = SEASON_META[s] ?? SEASON_META[''];
  const src =
    s === 'autumn'
      ? '/dst-assets/ui/season_autumn.png'
      : s === 'winter'
      ? '/dst-assets/ui/season_winter.png'
      : s === 'spring'
      ? '/dst-assets/ui/season_spring.png'
      : s === 'summer'
      ? '/dst-assets/ui/season_summer.png'
      : '/dst-assets/ui/season_unknown.png';

  return (
    <img
      src={src}
      alt={meta.label}
      className="dst-game-icon-tile"
      title={`季节: ${meta.label}`}
    />
  );
};

export const PlatformBadge: React.FC<{ platformName: string }> = ({ platformName }) => {
  const label = PLATFORM_LABELS[platformName] ?? platformName;
  const src =
    platformName === 'Steam'
      ? '/dst-assets/ui/platform_steam.png'
      : platformName === 'Rail'
      ? '/dst-assets/ui/platform_rail.svg'
      : platformName === 'PSN'
      ? '/dst-assets/ui/platform_psn.svg'
      : platformName === 'Switch'
      ? '/dst-assets/ui/platform_switch.svg'
      : '/dst-assets/ui/platform_xbox.svg';

  return (
    <img
      src={src}
      alt={label}
      className="dst-game-icon-tile"
      title={`平台: ${label}`}
    />
  );
};

export const ModeBadge: React.FC<{ mode: string }> = ({ mode }) => {
  const m = (mode || 'survival').toLowerCase();
  const label = MODE_LABELS[m] ?? mode;
  const src =
    m === 'endless'
      ? '/dst-assets/ui/mode_endless.png'
      : m === 'wilderness'
      ? '/dst-assets/ui/mode_wilderness.png'
      : m === 'lavaarena'
      ? '/dst-assets/ui/mode_lavaarena.png'
      : m === 'quagmire'
      ? '/dst-assets/ui/mode_quagmire.png'
      : '/dst-assets/ui/mode_survival.png';

  return (
    <img
      src={src}
      alt={label}
      className="dst-game-icon-tile"
      title={`游戏模式: ${label}`}
    />
  );
};

export const HostBadge: React.FC<{
  dedicated: boolean;
  clienthosted: boolean;
  kleiofficial: boolean;
  fo: boolean;
  clanonly: boolean;
}> = ({ dedicated, clienthosted, kleiofficial, fo, clanonly }) => {
  if (kleiofficial) {
    return (
      <img
        src="/dst-assets/ui/icon_official.png"
        alt="Klei官方"
        className="dst-game-icon-tile"
        title="Klei 官方服务器"
      />
    );
  }
  if (dedicated && !clienthosted) {
    return (
      <img
        src="/dst-assets/ui/icon_dedicated.png"
        alt="专用服务器"
        className="dst-game-icon-tile"
        title="专用服务器 (Dedicated)"
      />
    );
  }
  if (fo) {
    return (
      <img
        src="/dst-assets/ui/icon_friend.png"
        alt="仅限好友"
        className="dst-game-icon-tile"
        title="仅限好友"
      />
    );
  }
  if (clanonly) {
    return (
      <img
        src="/dst-assets/ui/icon_clan.png"
        alt="仅限群组"
        className="dst-game-icon-tile"
        title="仅限群组成员"
      />
    );
  }
  return (
    <img
      src="/dst-assets/ui/icon_cloud.png"
      alt="客户端自建"
      className="dst-game-icon-tile"
      title="客户端自建房间"
    />
  );
};

export const ModBadge: React.FC = () => (
  <img
    src="/dst-assets/ui/icon_mods.png"
    alt="开启Mod"
    className="dst-game-icon-tile"
    title="已启用 Mod"
  />
);

export const PvpBadge: React.FC = () => (
  <img
    src="/dst-assets/ui/icon_pvp.png"
    alt="开启PVP"
    className="dst-game-icon-tile"
    title="已开启 PVP"
  />
);

export const LockBadge: React.FC = () => (
  <img
    src="/dst-assets/ui/icon_password.png"
    alt="需要密码"
    className="dst-game-icon-tile"
    title="需要密码进入"
  />
);

export const PausedBadge: React.FC = () => (
  <img
    src="/dst-assets/ui/icon_paused.png"
    alt="已暂停"
    className="dst-game-icon-tile"
    title="服务器已暂停"
  />
);

export const LayersBadge: React.FC<{ count: number }> = ({ count }) => {
  const total = count + 1;
  if (total <= 1) return null;
  return (
    <span
      className="dst-layers-tile"
      title={`${total} 层世界（含 ${count} 个从世界/洞穴）`}
    >
      <img src="/dst-assets/ui/icon_caves.png" alt="多层世界" className="dst-game-icon-tile" />
      <span className="dst-layers-pill">{total}</span>
    </span>
  );
};
