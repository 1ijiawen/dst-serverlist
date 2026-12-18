import type { ServerGeoInfo } from '../../shared/types';

export interface SelectOption {
  value: string;
  label: string;
}

export function formatGeoTooltip(geo?: ServerGeoInfo): string {
  if (!geo) return '未知地区';
  const loc = [geo.province, geo.city].filter(Boolean).join('');
  const parts = [geo.countryName];
  if (loc && loc !== geo.countryName) parts.push(loc);
  if (geo.isp) parts.push(`ISP: ${geo.isp}`);
  return parts.join(' ');
}

export function formatGeoShort(geo?: ServerGeoInfo): string {
  if (!geo) return '';
  const loc = [geo.province.replace(/[省市]$/, ''), geo.city.replace(/市$/, '')]
    .filter(Boolean)
    .join('');
  const place = loc && loc !== geo.countryName ? loc : geo.countryName;
  return geo.isp ? `${place}·${geo.isp}` : place;
}

export const REGION_META: Record<string, { label: string; short: string; badge: string }> = {
  'ap-east-1': { label: '亚太东部 (香港)', short: '亚太东', badge: '🇭🇰' },
  'ap-southeast-1': { label: '亚太东南 (新加坡)', short: '亚太南', badge: '🇸🇬' },
  'us-east-1': { label: '北美东部 (弗吉尼亚)', short: '北美东', badge: '🇺🇸' },
  'eu-central-1': { label: '欧洲中部 (法兰克福)', short: '欧洲中', badge: '🇪🇺' },
};

export const PLATFORM_LABELS: Record<string, string> = {
  Steam: 'Steam',
  Rail: 'WeGame',
  PSN: 'PlayStation',
  XBone: 'Xbox',
  Switch: 'Switch',
};

export const SEASON_META: Record<string, { label: string; color: string }> = {
  autumn: { label: '秋季', color: '#e68a3e' },
  winter: { label: '冬季', color: '#6ec5e9' },
  spring: { label: '春季', color: '#79c979' },
  summer: { label: '夏季', color: '#f2c14e' },
  '': { label: '未知季节', color: '#9c8b73' },
};

export const MODE_LABELS: Record<string, string> = {
  survival: '生存模式',
  endless: '无尽模式',
  wilderness: '荒野模式',
  lavaarena: '熔炉模式',
  quagmire: '暴食模式',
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
};

export const DST_CHARACTERS: Record<string, { name: string; color: string; short: string }> = {
  wilson: { name: '威尔逊', color: '#d8c4a0', short: '威' },
  willow: { name: '薇洛', color: '#e86f4c', short: '洛' },
  wolfgang: { name: '沃尔夫冈', color: '#d69e66', short: '沃' },
  wendy: { name: '温迪', color: '#b4a5d6', short: '温' },
  wx78: { name: '机器人 WX-78', color: '#94b5b0', short: '机' },
  wickerbottom: { name: '薇克巴顿 (老奶奶)', color: '#c4a682', short: '奶' },
  woodie: { name: '伍迪', color: '#c25747', short: '伍' },
  wes: { name: '韦斯', color: '#d9d9d9', short: '韦' },
  waxwell: { name: '麦斯威尔', color: '#8f7d99', short: '麦' },
  wathgrithr: { name: '薇格弗德 (女武神)', color: '#e3965d', short: '武' },
  webber: { name: '韦伯', color: '#8c8a9e', short: '蛛' },
  winona: { name: '薇诺娜', color: '#d48259', short: '诺' },
  warly: { name: '沃利 (大厨)', color: '#d9b578', short: '厨' },
  wortox: { name: '沃拓克斯 (恶魔)', color: '#d15454', short: '魔' },
  wormwood: { name: '沃姆伍德 (植物人)', color: '#7db86b', short: '植' },
  wurt: { name: '沃特 (鱼人)', color: '#78b8a8', short: '鱼' },
  walter: { name: '沃尔特', color: '#9ab074', short: '童' },
  wanda: { name: '旺达', color: '#d6a4c2', short: '旺' },
  wonkey: { name: '芜猴', color: '#b88f5e', short: '猴' },
};

export const FILTER_OPTIONS = {
  region: [
    { value: 'all', label: '任意区域' },
    { value: 'ap-east-1', label: '亚太东 (香港)' },
    { value: 'ap-southeast-1', label: '亚太南 (新加坡)' },
    { value: 'us-east-1', label: '北美东 (美国)' },
    { value: 'eu-central-1', label: '欧洲中 (德国)' },
  ],
  intent: [
    { value: 'all', label: '任意' },
    { value: 'survival', label: '生存' },
    { value: 'endless', label: '无尽' },
    { value: 'relaxed', label: '轻松' },
    { value: 'wilderness', label: '荒野' },
    { value: 'lightsout', label: '暗无天日' },
    { value: 'cooperative', label: '合作' },
    { value: 'social', label: '社交' },
  ],
  mode: [
    { value: 'all', label: '任意' },
    { value: 'survival', label: '生存' },
    { value: 'endless', label: '无尽' },
    { value: 'wilderness', label: '荒野' },
    { value: 'lavaarena', label: '熔炉' },
    { value: 'quagmire', label: '暴食' },
  ],
  season: [
    { value: 'all', label: '任意' },
    { value: 'autumn', label: '秋季' },
    { value: 'winter', label: '冬季' },
    { value: 'spring', label: '春季' },
    { value: 'summer', label: '夏季' },
  ],
  platform: [
    { value: 'all', label: '任意' },
    { value: 'Steam', label: 'Steam' },
    { value: 'Rail', label: 'WeGame' },
    { value: 'PSN', label: 'PlayStation' },
    { value: 'Switch', label: 'Switch' },
  ],
  pvp: [
    { value: 'all', label: '任意' },
    { value: 'on', label: '开启' },
    { value: 'off', label: '关闭' },
  ],
  mods: [
    { value: 'all', label: '任意' },
    { value: 'on', label: '开启' },
    { value: 'off', label: '关闭' },
  ],
  password: [
    { value: 'all', label: '任意' },
    { value: 'yes', label: '需要' },
    { value: 'no', label: '不需要' },
  ],
  hostType: [
    { value: 'all', label: '任意' },
    { value: 'dedicated', label: '专用服务器' },
    { value: 'client', label: '客户端自建' },
    { value: 'official', label: 'Klei官方' },
    { value: 'clan', label: '群组服务器' },
    { value: 'clanonly', label: '仅限群组成员' },
    { value: 'friends', label: '仅限好友' },
  ],
  population: [
    { value: 'all', label: '任意' },
    { value: 'nonempty', label: '>0% (非空)' },
    { value: 'notfull', label: '<100% (未满)' },
    { value: 'under50', label: '<50% (未过半)' },
    { value: 'over50', label: '>50% (半数以上)' },
  ],
  worldLayers: [
    { value: 'all', label: '任意' },
    { value: 'single', label: '单层世界' },
    { value: 'dual', label: '双层世界' },
    { value: 'multi', label: '多层世界' },
  ],
  sort: [
    { value: 'players', label: '按玩家数量' },
    { value: 'name', label: '按服务器名称' },
    { value: 'maxconnections', label: '按人数上限' },
    { value: 'version', label: '按游戏版本号' },
    { value: 'none', label: '无排序要求' },
  ],
  order: [
    { value: 'desc', label: '降序' },
    { value: 'asc', label: '升序' },
  ],
  pageSize: [
    { value: '25', label: '25' },
    { value: '50', label: '50' },
    { value: '100', label: '100' },
  ],
} as const;

export function buildConnectCommand(addr: string, port: number): string {
  return `c_connect("${addr}",${port || 10999})`;
}

export function formatTime(ts: number): string {
  if (!ts) return '同步中...';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function getCharacterInfo(prefab: string) {
  const key = prefab.toLowerCase();
  return (
    DST_CHARACTERS[key] ?? {
      name: prefab ? `模组角色 (${prefab})` : '选人中 / 未知',
      color: '#d4a259',
      short: prefab ? prefab.slice(0, 1).toUpperCase() : '?',
    }
  );
}
