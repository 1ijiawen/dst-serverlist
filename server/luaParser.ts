import zlib from 'node:zlib';
import type {
  DstDayData,
  DstModInfo,
  DstPlayerInfo,
  DstWorldShardConfig,
} from '../shared/types.js';

export const MAX_WORLDGEN_DECOMPRESSED_BYTES = 256 * 1024;
const MAX_WORLDGEN_BASE64_LENGTH = 512 * 1024;
const MAX_WORLDGEN_SHARDS = 128;
const MAX_WORLDGEN_OVERRIDES = 1000;

/**
 * Unescape Lua string literal content (supports standard escapes and UTF-8 \ddd decimal byte sequences).
 */
export function unescapeLuaString(raw: string): string {
  let out = '';
  const pendingBytes: number[] = [];

  const flushBytes = () => {
    if (pendingBytes.length > 0) {
      out += Buffer.from(pendingBytes).toString('utf8');
      pendingBytes.length = 0;
    }
  };

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      flushBytes();
      out += ch;
      continue;
    }

    if (i + 1 >= raw.length) {
      flushBytes();
      out += '\\';
      break;
    }

    const next = raw[i + 1];
    if (next >= '0' && next <= '9') {
      let digits = next;
      if (i + 2 < raw.length && raw[i + 2] >= '0' && raw[i + 2] <= '9') {
        digits += raw[i + 2];
        if (i + 3 < raw.length && raw[i + 3] >= '0' && raw[i + 3] <= '9') {
          digits += raw[i + 3];
        }
      }
      const byteVal = Number.parseInt(digits, 10);
      if (byteVal <= 255) {
        pendingBytes.push(byteVal);
      } else {
        flushBytes();
        out += String.fromCharCode(byteVal);
      }
      i += digits.length;
      continue;
    }

    flushBytes();
    i += 1;
    switch (next) {
      case 'a': out += '\x07'; break;
      case 'b': out += '\b'; break;
      case 'f': out += '\f'; break;
      case 'n': out += '\n'; break;
      case 'r': out += '\r'; break;
      case 't': out += '\t'; break;
      case 'v': out += '\v'; break;
      case '\\': out += '\\'; break;
      case '"': out += '"'; break;
      case "'": out += "'"; break;
      case '\n': out += '\n'; break;
      default: out += next; break;
    }
  }

  flushBytes();
  return out;
}

/**
 * Quote-aware and brace-depth-aware flat Lua table key-value scanner.
 * Safely ignores nested tables and prevents quoted values from hijacking sibling keys.
 */
function parseFlatLuaTable(block: string, maxEntries = Number.POSITIVE_INFINITY): Record<string, string> {
  const result: Record<string, string> = {};
  const len = block.length;
  let i = 0;
  let count = 0;

  const skipWsAndSep = () => {
    while (i < len) {
      const c = block[i];
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === ',' || c === ';') {
        i++;
      } else {
        break;
      }
    }
  };

  const skipWs = () => {
    while (i < len) {
      const c = block[i];
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
        i++;
      } else {
        break;
      }
    }
  };

  const readQuoted = (quote: string): string => {
    i++; // skip opening quote
    const start = i;
    let escaped = false;
    while (i < len) {
      const c = block[i];
      if (escaped) {
        escaped = false;
        i++;
        continue;
      }
      if (c === '\\') {
        escaped = true;
        i++;
        continue;
      }
      if (c === quote) {
        const inner = block.slice(start, i);
        i++; // skip closing quote
        return unescapeLuaString(inner);
      }
      i++;
    }
    return unescapeLuaString(block.slice(start));
  };

  const skipNestedTable = () => {
    let depth = 0;
    let inQuote: string | null = null;
    let escaped = false;
    while (i < len) {
      const c = block[i];
      i++;
      if (escaped) {
        escaped = false;
        continue;
      }
      if (c === '\\' && inQuote) {
        escaped = true;
        continue;
      }
      if (inQuote) {
        if (c === inQuote) inQuote = null;
        continue;
      }
      if (c === '"' || c === "'") {
        inQuote = c;
        continue;
      }
      if (c === '{') {
        depth++;
      } else if (c === '}') {
        depth--;
        if (depth <= 0) break;
      }
    }
  };

  while (i < len && count < maxEntries) {
    skipWsAndSep();
    if (i >= len) break;

    let key = '';
    if (block[i] === '[') {
      i++;
      skipWs();
      if (block[i] === '"' || block[i] === "'") {
        key = readQuoted(block[i]);
      } else {
        const keyStart = i;
        while (i < len && block[i] !== ']') i++;
        key = block.slice(keyStart, i).trim();
      }
      skipWs();
      if (block[i] === ']') i++;
    } else if (/[A-Za-z0-9_]/.test(block[i])) {
      const keyStart = i;
      while (i < len && /[A-Za-z0-9_]/.test(block[i])) i++;
      key = block.slice(keyStart, i);
    } else if (block[i] === '"' || block[i] === "'") {
      // Positional string element, skip it
      readQuoted(block[i]);
      continue;
    } else if (block[i] === '{') {
      skipNestedTable();
      continue;
    } else {
      i++;
      continue;
    }

    skipWs();
    if (block[i] !== '=') {
      // Positional bare token
      continue;
    }
    i++; // skip '='
    skipWs();
    if (i >= len) break;

    const vChar = block[i];
    if (vChar === '"' || vChar === "'") {
      const val = readQuoted(vChar);
      if (key) {
        result[key] = val;
        count++;
      }
    } else if (vChar === '{') {
      skipNestedTable();
    } else {
      const valStart = i;
      while (i < len && block[i] !== ',' && block[i] !== ';' && block[i] !== '}') {
        i++;
      }
      const val = block.slice(valStart, i).trim();
      if (key && val) {
        result[key] = val;
        count++;
      }
    }
  }

  return result;
}

/**
 * Parse Klei's Lua table string for `data`:
 * Example: `return { day=169, dayselapsedinseason=9, daysleftinseason=6 }`
 */
export function parseDayData(luaStr?: string | null): DstDayData | null {
  if (!luaStr || typeof luaStr !== 'string') return null;
  const dayMatch = luaStr.match(/\bday\s*=\s*(\d+)/i);
  const elapsedMatch = luaStr.match(/\bdayselapsedinseason\s*=\s*(\d+)/i);
  const leftMatch = luaStr.match(/\bdaysleftinseason\s*=\s*(\d+)/i);
  if (!dayMatch && !elapsedMatch && !leftMatch) return null;

  return {
    day: dayMatch ? Number.parseInt(dayMatch[1], 10) : 0,
    daysElapsedInSeason: elapsedMatch ? Number.parseInt(elapsedMatch[1], 10) : 0,
    daysLeftInSeason: leftMatch ? Number.parseInt(leftMatch[1], 10) : 0,
  };
}

/**
 * Parse Klei's Lua table string for `players`:
 * Example:
 * `return { { colour="FFA500", eventlevel=1, name="Alice", netid="76561198...", prefab="wendy" }, ... }`
 */
export function parsePlayersLua(luaStr?: string | null): DstPlayerInfo[] {
  if (!luaStr || typeof luaStr !== 'string') return [];
  const trimmed = luaStr.trim();
  if (!trimmed || trimmed === 'return {  }' || trimmed === 'return {}') return [];

  const players: DstPlayerInfo[] = [];
  // Extract inner objects `{ ... }` inside the outer `return { ... }`
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace <= firstBrace) return [];

  const inner = trimmed.slice(firstBrace + 1, lastBrace);
  // Walk characters to safely isolate each `{ ... }` block respecting quoted strings
  let depth = 0;
  let inQuote: string | null = null;
  let escaped = false;
  let blockStart = -1;

  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inQuote) {
      escaped = true;
      continue;
    }
    if (inQuote) {
      if (ch === inQuote) inQuote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inQuote = ch;
      continue;
    }
    if (ch === '{') {
      if (depth === 0) blockStart = i;
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0 && blockStart !== -1) {
        const block = inner.slice(blockStart + 1, i);
        const parsed = parsePlayerBlock(block);
        if (parsed) players.push(parsed);
        blockStart = -1;
      }
    }
  }

  return players;
}

function parsePlayerBlock(block: string): DstPlayerInfo | null {
  const fields = parseFlatLuaTable(block);
  const name = fields.name ?? '';
  const prefab = fields.prefab ?? '';
  const colour = fields.colour || 'E8D8B8';
  const netid = fields.netid ?? '';
  const eventRaw = fields.eventlevel;
  const eventlevel = eventRaw && /^\d+$/.test(eventRaw) ? Number.parseInt(eventRaw, 10) : undefined;
  if (!name && !netid && !prefab) return null;

  return {
    name: name || '未知玩家',
    prefab: prefab || '',
    colour: colour.startsWith('#') ? colour : `#${colour.slice(0, 6)}`,
    netid,
    eventlevel,
  };
}

/**
 * Extract top-level `{ ... }` blocks from the interior of a Lua table string,
 * safely respecting single/double quoted strings and escapes.
 */
function splitTopLevelBlocks(inner: string): string[] {
  const blocks: string[] = [];
  let depth = 0;
  let inQuote: string | null = null;
  let escaped = false;
  let start = -1;

  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inQuote) {
      escaped = true;
      continue;
    }
    if (inQuote) {
      if (ch === inQuote) inQuote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inQuote = ch;
      continue;
    }
    if (ch === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0 && start !== -1) {
        blocks.push(inner.slice(start + 1, i));
        start = -1;
      }
    }
  }
  return blocks;
}

/**
 * Extract the balanced `{ ... }` content right after `key = {` inside a Lua table block.
 */
function extractNestedTableBlock(block: string, key: string): string | null {
  const m = new RegExp(`\\b${key}\\s*=\\s*\\{`).exec(block);
  if (!m) return null;
  const openIdx = m.index + m[0].length - 1;
  let depth = 0;
  let inQuote: string | null = null;
  let escaped = false;

  for (let i = openIdx; i < block.length; i++) {
    const ch = block[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inQuote) {
      escaped = true;
      continue;
    }
    if (inQuote) {
      if (ch === inQuote) inQuote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inQuote = ch;
      continue;
    }
    if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return block.slice(openIdx + 1, i);
      }
    }
  }
  return null;
}

/**
 * Decompress Klei's `worldgen` field (`return {str="AQAAAB..."}` Base64 + 16-byte header + zlib)
 * and parse per-shard location, name, playstyle, and customized `overrides`.
 */
export function parseWorldgen(raw?: string | null): {
  decodedLua: string;
  shards: DstWorldShardConfig[];
} {
  if (!raw || typeof raw !== 'string') {
    return { decodedLua: '', shards: [] };
  }

  let luaText = raw.trim();
  const strMatch = luaText.match(/(?:\[\s*(?:"str"|'str')\s*\]|\bstr)\s*=\s*"([A-Za-z0-9+/=\s]+)"/);
  if (strMatch) {
    const b64 = strMatch[1].replace(/\s+/g, '');
    if (b64.length > MAX_WORLDGEN_BASE64_LENGTH) {
      return { decodedLua: '', shards: [] };
    }
    try {
      const buf = Buffer.from(b64, 'base64');
      // Klei wraps zlib payload with a 16-byte header (version + sizes); scan 0..32 for 0x78 zlib magic
      for (let offset = 0; offset < Math.min(32, buf.length); offset++) {
        if (buf[offset] === 0x78) {
          try {
            luaText = zlib
              .inflateSync(buf.subarray(offset), { maxOutputLength: MAX_WORLDGEN_DECOMPRESSED_BYTES })
              .toString('utf8')
              .trim();
            break;
          } catch (err) {
            if ((err as NodeJS.ErrnoException).code === 'ERR_BUFFER_TOO_LARGE') {
              return { decodedLua: '', shards: [] };
            }
            // Keep scanning
          }
        }
      }
    } catch {
      // Leave luaText as raw
    }
  }

  const firstBrace = luaText.indexOf('{');
  const lastBrace = luaText.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace <= firstBrace) {
    return { decodedLua: luaText, shards: [] };
  }

  const outerInner = luaText.slice(firstBrace + 1, lastBrace);
  const shardBlocks = splitTopLevelBlocks(outerInner).slice(0, MAX_WORLDGEN_SHARDS);
  const shards: DstWorldShardConfig[] = [];

  shardBlocks.forEach((block, idx) => {
    const fields = parseFlatLuaTable(block);
    const location = fields.location || 'forest';
    const name =
      fields.name ||
      fields.settings_name ||
      fields.worldgen_name ||
      fields.id ||
      `世界 #${idx + 1}`;
    const playstyle = fields.playstyle || '';

    const overridesBlock = extractNestedTableBlock(block, 'overrides');
    const overrides = overridesBlock
      ? parseFlatLuaTable(overridesBlock, MAX_WORLDGEN_OVERRIDES)
      : {};

    shards.push({
      index: idx + 1,
      location,
      name,
      playstyle,
      overrides,
    });
  });

  return { decodedLua: luaText, shards };
}

/**
 * Parse Klei's `mods_info` flat array (groups of 5):
 * [modId, modName, currentVersion, compatibleVersion, enabled/required, ...]
 */
export function parseModsInfo(modsInfo?: unknown): DstModInfo[] {
  if (!Array.isArray(modsInfo) || modsInfo.length === 0) return [];
  const list: DstModInfo[] = [];
  for (let i = 0; i + 4 < modsInfo.length; i += 5) {
    const id = String(modsInfo[i] ?? '');
    const name = String(modsInfo[i + 1] ?? id);
    const version = String(modsInfo[i + 2] ?? '');
    const compatibleVersion = String(modsInfo[i + 3] ?? '');
    const required = Boolean(modsInfo[i + 4]);
    const wsMatch = id.match(/^workshop-(\d+)$/i);
    list.push({
      id,
      workshopId: wsMatch ? wsMatch[1] : undefined,
      name,
      version,
      compatibleVersion,
      required,
    });
  }
  return list;
}
