import { IP2Region } from 'ip2region/node';
import type { ServerGeoInfo } from '../shared/types.js';

const ISO_TO_CN: Record<string, string> = {
  CN: '中国',
  HK: '中国香港',
  TW: '中国台湾',
  MO: '中国澳门',
  US: '美国',
  JP: '日本',
  KR: '韩国',
  SG: '新加坡',
  DE: '德国',
  GB: '英国',
  FR: '法国',
  CA: '加拿大',
  AU: '澳大利亚',
  RU: '俄罗斯',
  NL: '荷兰',
  BR: '巴西',
  PL: '波兰',
  UA: '乌克兰',
  SE: '瑞典',
  FI: '芬兰',
  NO: '挪威',
  IT: '意大利',
  ES: '西班牙',
  TR: '土耳其',
  TH: '泰国',
  VN: '越南',
  MY: '马来西亚',
  ID: '印度尼西亚',
  PH: '菲律宾',
  IN: '印度',
  MX: '墨西哥',
  AR: '阿根廷',
  CL: '智利',
  NZ: '新西兰',
  IE: '爱尔兰',
  CH: '瑞士',
  AT: '奥地利',
  BE: '比利时',
  CZ: '捷克',
  RO: '罗马尼亚',
  HU: '匈牙利',
  DK: '丹麦',
  PT: '葡萄牙',
  ZA: '南非',
  IL: '以色列',
  AE: '阿联酋',
  SA: '沙特阿拉伯',
  KZ: '哈萨克斯坦',
  BY: '白俄罗斯',
};

const REGION_FALLBACK_GEO: Record<string, { code: string; cn: string; en: string }> = {
  'ap-east-1': { code: 'hk', cn: '中国香港', en: 'Hong Kong' },
  'ap-southeast-1': { code: 'sg', cn: '新加坡', en: 'Singapore' },
  'us-east-1': { code: 'us', cn: '美国', en: 'United States' },
  'eu-central-1': { code: 'eu', cn: '欧洲', en: 'Europe' },
};

const MAX_IP_CACHE_SIZE = 60_000;
let searcher: IP2Region | null = null;
const ipCache = new Map<string, ServerGeoInfo>();

function getCachedGeo(key: string): ServerGeoInfo | undefined {
  const existing = ipCache.get(key);
  if (!existing) return undefined;
  ipCache.delete(key);
  ipCache.set(key, existing);
  return existing;
}

function setCachedGeo(key: string, value: ServerGeoInfo): void {
  if (ipCache.has(key)) {
    ipCache.delete(key);
  } else if (ipCache.size >= MAX_IP_CACHE_SIZE) {
    const oldestKey = ipCache.keys().next().value;
    if (oldestKey !== undefined) {
      ipCache.delete(oldestKey);
    }
  }
  ipCache.set(key, value);
}

function getSearcher(): IP2Region | null {
  if (searcher) return searcher;
  try {
    searcher = new IP2Region();
    return searcher;
  } catch (err) {
    console.warn('[GeoIP] Failed to initialize IP2Region:', (err as Error).message);
    return null;
  }
}

function cleanPart(val?: string | null): string {
  if (!val) return '';
  const trimmed = val.trim();
  if (!trimmed || trimmed === '0' || trimmed.toLowerCase() === 'reserved' || trimmed === '内网IP') {
    return '';
  }
  return trimmed;
}

function isPrivateOrLocalIp(ip: string): boolean {
  if (!ip) return true;
  if (ip === '127.0.0.1' || ip === '0.0.0.0' || ip === '::1') return true;
  if (ip.startsWith('10.') || ip.startsWith('192.168.')) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return true;
  return false;
}

function normalizeProvinceCity(province: string, city: string): { province: string; city: string } {
  const p = cleanPart(province);
  const c = cleanPart(city);
  // Strip redundant suffix like 北京市 + 北京市
  if (p && c && (p === c || p.replace(/[省市]$/, '') === c.replace(/[省市]$/, ''))) {
    return { province: '', city: c };
  }
  return { province: p, city: c };
}

export function lookupServerGeo(ip: string, platformName: string, region: string): ServerGeoInfo {
  const cleanIp = (ip || '').trim();
  const cacheKey = `${cleanIp}|${platformName}|${region}`;
  const cached = getCachedGeo(cacheKey);
  if (cached) return cached;

  let result: ServerGeoInfo;

  if (isPrivateOrLocalIp(cleanIp)) {
    if (platformName === 'Rail') {
      result = {
        countryCode: 'cn',
        countryName: '中国',
        countryEn: 'China',
        province: '',
        city: '',
        isp: 'WeGame 代理中转',
      };
    } else {
      const fb = REGION_FALLBACK_GEO[region];
      result = {
        countryCode: fb?.code ?? '',
        countryName: fb?.cn ?? '中转/未知',
        countryEn: fb?.en ?? 'Relay',
        province: '',
        city: '',
        isp: cleanIp === '127.0.0.1' ? '中继/本地' : '内网/未知',
      };
    }
    setCachedGeo(cacheKey, result);
    return result;
  }

  const q = getSearcher();
  if (q) {
    try {
      const raw = q.lookup(cleanIp);
      const codeUpper = cleanPart(raw?.country?.code).toUpperCase();
      const rawCountry = cleanPart(raw?.country?.name);
      const rawProv = cleanPart(raw?.subdivisions?.[0]?.name);
      const rawCity = cleanPart(raw?.city?.name);
      const rawIsp = cleanPart(raw?.isp);

      // Handle Hong Kong / Macau / Taiwan under CN if present
      let countryCode = codeUpper.toLowerCase();
      let countryName = (codeUpper && ISO_TO_CN[codeUpper]) || rawCountry || '未知';
      let countryEn = rawCountry || codeUpper || 'Unknown';
      let { province, city } = normalizeProvinceCity(rawProv, rawCity);

      if (codeUpper === 'CN') {
        countryEn = 'China';
        if (province.includes('香港') || city.includes('香港')) {
          countryCode = 'hk';
          countryName = '中国香港';
          countryEn = 'Hong Kong';
          province = '';
          city = '香港';
        } else if (province.includes('台湾') || city.includes('台湾')) {
          countryCode = 'tw';
          countryName = '中国台湾';
          countryEn = 'Taiwan';
          province = '';
        } else if (province.includes('澳门') || city.includes('澳门')) {
          countryCode = 'mo';
          countryName = '中国澳门';
          countryEn = 'Macau';
          province = '';
          city = '澳门';
        }
      }

      if (countryCode || countryName !== '未知') {
        result = {
          countryCode,
          countryName,
          countryEn,
          province,
          city,
          isp: rawIsp,
        };
        setCachedGeo(cacheKey, result);
        return result;
      }
    } catch {
      // Fall through to region fallback
    }
  }

  const fb = REGION_FALLBACK_GEO[region];
  result = {
    countryCode: fb?.code ?? '',
    countryName: fb?.cn ?? '未知',
    countryEn: fb?.en ?? 'Unknown',
    province: '',
    city: '',
    isp: '',
  };
  setCachedGeo(cacheKey, result);
  return result;
}
