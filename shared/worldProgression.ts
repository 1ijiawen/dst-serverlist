/**
 * Official Don't Starve Together World Progression ("WS:") tag codec & metadata.
 * Mirrors Klei's `CreateWorldStateTag("WS:", "images/worldprogressionfilters.xml")`
 * from `scripts/mainfunctions.lua` and official Simplified Chinese strings from `chinese_s.po`.
 */

export type WorldProgressionKey =
  | 'CELESTIAL_ORB_FOUND'
  | 'CELESTIAL_PORTAL_BUILT'
  | 'CRABBY_HERMIT_HAPPY'
  | 'LUNAR_RIFTS_ACTIVE'
  | 'ATRIUM_KEY_FOUND'
  | 'ARCHIVES_ENERGIZED'
  | 'SHADOW_RIFTS_ACTIVE'
  | 'VAULT_KEY_FOUND';

export type WorldProgressionSetting = 'any' | 'must' | 'cant';

export type WorldProgressionFilterMap = Partial<
  Record<WorldProgressionKey, Exclude<WorldProgressionSetting, 'any'>>
>;

export interface WorldProgressionItem {
  key: WorldProgressionKey;
  bitIndex: number;
  iconKey: string;
  scope: 'forest' | 'caves';
  shortLabel: string;
  desc: {
    any: string;
    must: string;
    cant: string;
  };
}

// Exact bit declaration order in Klei's `scripts/mainfunctions.lua`
export const WORLD_PROGRESSION_ITEMS: WorldProgressionItem[] = [
  {
    key: 'CELESTIAL_ORB_FOUND',
    bitIndex: 0,
    iconKey: 'celestial_orb_found',
    scope: 'forest',
    shortLabel: '天体宝球',
    desc: {
      any: '天体宝球可能已经找到。',
      must: '天体宝球已经找到。',
      cant: '天体宝球还没有找到。',
    },
  },
  {
    key: 'CELESTIAL_PORTAL_BUILT',
    bitIndex: 1,
    iconKey: 'celestial_portal_built',
    scope: 'forest',
    shortLabel: '天体传送门',
    desc: {
      any: '天体传送门可能已经建造。',
      must: '天体传送门已经建造。',
      cant: '天体传送门还是绚丽之门。',
    },
  },
  {
    key: 'CRABBY_HERMIT_HAPPY',
    bitIndex: 2,
    iconKey: 'crabby_hermit_happy',
    scope: 'forest',
    shortLabel: '寄居蟹隐士',
    desc: {
      any: '寄居蟹隐士可能已送出闪亮礼物。',
      must: '寄居蟹隐士已送出闪亮礼物。',
      cant: '寄居蟹隐士还未送出闪亮礼物。',
    },
  },
  {
    key: 'LUNAR_RIFTS_ACTIVE',
    bitIndex: 3,
    iconKey: 'lunar_rifts_active',
    scope: 'forest',
    shortLabel: '月亮裂隙',
    desc: {
      any: '月亮裂隙可能正在永恒领域形成。',
      must: '月亮裂隙正在永恒领域形成。',
      cant: '月亮裂隙还没找到。',
    },
  },
  {
    key: 'ATRIUM_KEY_FOUND',
    bitIndex: 4,
    iconKey: 'atrium_key_found',
    scope: 'caves',
    shortLabel: '远古钥匙',
    desc: {
      any: '远古钥匙可能已被找到。',
      must: '远古钥匙已找到。',
      cant: '远古钥匙尚未获得。',
    },
  },
  {
    key: 'ARCHIVES_ENERGIZED',
    bitIndex: 5,
    iconKey: 'archives_energized',
    scope: 'caves',
    shortLabel: '远古档案',
    desc: {
      any: '远古档案可能已经充能。',
      must: '远古档案已经充能。',
      cant: '远古档案已失能。',
    },
  },
  {
    key: 'SHADOW_RIFTS_ACTIVE',
    bitIndex: 6,
    iconKey: 'shadow_rifts_active',
    scope: 'caves',
    shortLabel: '暗影裂隙',
    desc: {
      any: '暗影裂隙可能正在永恒领域形成。',
      must: '暗影裂隙正在永恒领域形成。',
      cant: '暗影裂隙还没找到。',
    },
  },
  {
    key: 'VAULT_KEY_FOUND',
    bitIndex: 7,
    iconKey: 'vault_key_found',
    scope: 'caves',
    shortLabel: '钥石',
    desc: {
      any: '钥石可能已被找到。',
      must: '钥石已找到。',
      cant: '钥石尚未获得。',
    },
  },
];

const BIT_BY_KEY: Record<WorldProgressionKey, number> = WORLD_PROGRESSION_ITEMS.reduce(
  (acc, item) => {
    acc[item.key] = item.bitIndex;
    return acc;
  },
  {} as Record<WorldProgressionKey, number>
);

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_LOOKUP: Record<string, number> = {};
for (let i = 0; i < BASE64_CHARS.length; i++) {
  BASE64_LOOKUP[BASE64_CHARS[i]] = i;
}

/**
 * Decodes Klei's `WS:xx` tag from a server's tags array into an 8-bit bitmask.
 * Returns `null` if the server does not broadcast a `WS:` tag.
 */
export function decodeWorldStateTags(tags: string[]): number | null {
  for (const raw of tags) {
    const t = raw.trim();
    if (!t.startsWith('WS:')) continue;
    const payload = t.slice(3);
    let mask = 0;
    const wordCount = Math.ceil(WORLD_PROGRESSION_ITEMS.length / 6);
    for (let word = 0; word < wordCount; word++) {
      const ch = payload[word];
      const val = ch !== undefined ? BASE64_LOOKUP[ch] ?? 0 : 0;
      for (let i = 0; i < 6; i++) {
        const bitIndex = word * 6 + i;
        if (bitIndex >= WORLD_PROGRESSION_ITEMS.length) break;
        if ((val & (1 << i)) !== 0) {
          mask |= 1 << bitIndex;
        }
      }
    }
    return mask;
  }
  return null;
}

/**
 * Serializes a filter map to a compact query string, e.g. "CELESTIAL_ORB_FOUND:must,LUNAR_RIFTS_ACTIVE:cant".
 */
export function serializeWorldProgressionFilter(map: WorldProgressionFilterMap): string {
  const parts: string[] = [];
  for (const item of WORLD_PROGRESSION_ITEMS) {
    const setting = map[item.key];
    if (setting === 'must' || setting === 'cant') {
      parts.push(`${item.key}:${setting}`);
    }
  }
  return parts.join(',');
}

/**
 * Parses query string "KEY:must,KEY2:cant" into a bitmask pair (mustMask, cantMask).
 */
export function parseWorldProgressionQuery(raw: string): {
  hasFilters: boolean;
  mustMask: number;
  cantMask: number;
} {
  let mustMask = 0;
  let cantMask = 0;
  let hasFilters = false;
  if (!raw) return { hasFilters, mustMask, cantMask };

  for (const token of raw.split(',')) {
    const [rawKey, rawVal] = token.trim().split(':');
    if (!rawKey || !rawVal) continue;
    const key = rawKey.trim().toUpperCase() as WorldProgressionKey;
    const val = rawVal.trim().toLowerCase();
    const bitIndex = BIT_BY_KEY[key];
    if (bitIndex === undefined) continue;
    if (val === 'must') {
      mustMask |= 1 << bitIndex;
      hasFilters = true;
    } else if (val === 'cant') {
      cantMask |= 1 << bitIndex;
      hasFilters = true;
    }
  }
  return { hasFilters, mustMask, cantMask };
}

/**
 * Exact match semantics from Klei's `serverlistingscreen.lua`:
 * If any progression filter is active, servers lacking `WS:` are excluded,
 * `must` bits must be 1, and `cant` bits must be 0.
 */
export function matchesWorldProgressionMask(
  serverMask: number | null | undefined,
  mustMask: number,
  cantMask: number
): boolean {
  if (mustMask === 0 && cantMask === 0) return true;
  if (serverMask === null || serverMask === undefined) return false;
  if ((serverMask & mustMask) !== mustMask) return false;
  if ((serverMask & cantMask) !== 0) return false;
  return true;
}
