import officialDict from './dstWorldgenOfficial.json';

interface OfficialWorldgenDict {
  keys: Record<string, string>;
  values: Record<string, string>;
}

const OFFICIAL = officialDict as OfficialWorldgenDict;

export const WORLD_LOCATION_LABELS: Record<string, string> = {
  forest: '地上世界 (森林)',
  cave: '地下世界 (洞穴)',
  lavaarena: '熔炉竞技场',
  quagmire: '暴食小镇',
};

// Preferred concise Chinese overrides on top of official PO entries
const KEY_OVERRIDES: Record<string, string> = {
  spawnmode: '出生模式',
  portalresurection: '绚丽之门复活',
  ghostenabled: '死亡变为灵魂',
  ghostsanitydrain: '灵魂理智惩罚',
  resettime: '死亡重置倒计时',
  basicresource_regrowth: '基础资源再生',
  extrastartingitems: '额外初始物资',
  seasonalstartingitems: '季节起始物品',
  drop_everything_ondespawn: '换人掉落物品',
  lessdamagetaken: '玩家受到伤害',
  temperaturedamage: '过冷/过热伤害',
  hunger: '饥饿伤害',
  darkness: '黑暗伤害',
  healthpenalty: '最大生命值惩罚',
  spawnprotection: '出生防怪物保护',
  world_size: '世界大小',
  start_location: '出生点地形',
  task_set: '地形生物群落',
  prefabswaps_start: '初始资源多样化',
  wildfires: '自燃野火',
  autumn: '秋季长度',
  winter: '冬季长度',
  spring: '春季长度',
  summer: '夏季长度',
  day: '昼夜长度',
  regrowth: '世界整体再生',
};

const TOGGLE_LIKE_KEYS = new Set([
  'portalresurection',
  'ghostenabled',
  'ghostsanitydrain',
  'basicresource_regrowth',
  'healthpenalty',
  'seasonalstartingitems',
  'spawnprotection',
  'rifts_enabled',
  'rifts_enabled_cave',
  'wanderingtrader_enabled',
  'acidrain_enabled',
]);

const VALUE_OVERRIDES: Record<string, string> = {
  never: '无',
  ocean_never: '无',
  none: '无',
  disabled: '关闭',
  false: '关闭',
  enabled: '开启',
  true: '开启',
  default: '默认',
  ocean_default: '默认',
  ocean_rare: '较少',
  ocean_uncommon: '较少',
  ocean_often: '较多',
  ocean_mostly: '大量',
  ocean_always: '大量',
  ocean_insane: '极多',
  rare: '较少',
  uncommon: '较少',
  few: '较少',
  less: '较少',
  often: '较多',
  many: '较多',
  more: '较多',
  mostly: '大量',
  always: '总是',
  tons: '极多',
  insane: '极多',
  veryslow: '极慢',
  slow: '较慢',
  fast: '较快',
  veryfast: '极快',
  veryshort: '极短',
  short: '较短',
  long: '较长',
  verylong: '极长',
  noseason: '无此季',
  random: '随机',
  small: '小',
  medium: '中',
  large: '大',
  huge: '巨大',
  classic: '经典',
  fixed: '绚丽之门',
  scatter: '随机出生点',
  caves: '洞穴',
  cave_default: '地下',
  nonlethal: '非致命',
  all: '全部掉落',
};

export function translateWorldLocation(location: string): string {
  return WORLD_LOCATION_LABELS[location.toLowerCase()] ?? location;
}

export function translateWorldgenKey(key: string): string {
  const lower = key.toLowerCase();
  return KEY_OVERRIDES[lower] ?? OFFICIAL.keys[lower] ?? key;
}

export function translateWorldgenValue(val: string, key = ''): string {
  const lower = val.toLowerCase();
  const keyLower = key.toLowerCase();

  if (TOGGLE_LIKE_KEYS.has(keyLower) || keyLower.endsWith('_enabled')) {
    if (lower === 'always' || lower === 'enabled' || lower === 'true') return '开启';
    if (lower === 'never' || lower === 'none' || lower === 'disabled' || lower === 'false') {
      return '关闭';
    }
  }

  return VALUE_OVERRIDES[lower] ?? OFFICIAL.values[lower] ?? val;
}

export function getWorldgenValueTone(val: string): 'positive' | 'negative' | 'neutral' {
  const v = val.toLowerCase();
  if (
    v === 'never' ||
    v === 'ocean_never' ||
    v === 'none' ||
    v === 'disabled' ||
    v === 'false' ||
    v === 'noseason'
  ) {
    return 'negative';
  }
  if (
    v === 'always' ||
    v === 'ocean_always' ||
    v === 'enabled' ||
    v === 'true' ||
    v === 'tons' ||
    v === 'mostly' ||
    v === 'ocean_mostly' ||
    v === 'often' ||
    v === 'ocean_often' ||
    v === 'more'
  ) {
    return 'positive';
  }
  return 'neutral';
}
