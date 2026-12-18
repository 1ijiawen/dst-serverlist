import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import {
  MAX_WORLDGEN_DECOMPRESSED_BYTES,
  parseDayData,
  parseModsInfo,
  parsePlayersLua,
  parseWorldgen,
  unescapeLuaString,
} from '../server/luaParser.js';

function packWorldgen(lua: string, bracketKey = false): string {
  const compressed = zlib.deflateSync(Buffer.from(lua, 'utf8'));
  const header = Buffer.alloc(16);
  header.writeUInt32LE(1, 0);
  header.writeUInt32LE(compressed.length, 4);
  header.writeUInt32LE(Buffer.byteLength(lua, 'utf8'), 8);
  const b64 = Buffer.concat([header, compressed]).toString('base64');
  return bracketKey ? `return { ["str"] = "${b64}" }` : `return { str="${b64}" }`;
}

describe('luaParser', () => {
  it('unescapes UTF-8 decimal byte sequences and standard escapes', () => {
    // "中文" in UTF-8 = \228\184\173\230\150\135
    const raw = '\\228\\184\\173\\230\\150\\135\\n\\"Alice\\"\\\\ok';
    assert.equal(unescapeLuaString(raw), '中文\n"Alice"\\ok');
  });

  it('parses day data safely', () => {
    assert.deepEqual(
      parseDayData('return { day=169, dayselapsedinseason=9, daysleftinseason=6 }'),
      { day: 169, daysElapsedInSeason: 9, daysLeftInSeason: 6 }
    );
    assert.equal(parseDayData(''), null);
  });

  it('parses players Lua and prevents embedded key-value hijacking inside quotes', () => {
    const lua = `return {
      { colour="FFA500", eventlevel=2, name="Fake prefab=\\"wilson\\" Player", netid="KU_111", prefab="wendy" },
      { colour="00FF00", name="\\229\\176\\143\\231\\153\\189", netid="KU_222", prefab="waxwell" }
    }`;
    const players = parsePlayersLua(lua);
    assert.equal(players.length, 2);
    assert.deepEqual(players[0], {
      name: 'Fake prefab="wilson" Player',
      prefab: 'wendy',
      colour: '#FFA500',
      netid: 'KU_111',
      eventlevel: 2,
    });
    assert.deepEqual(players[1], {
      name: '小白',
      prefab: 'waxwell',
      colour: '#00FF00',
      netid: 'KU_222',
      eventlevel: undefined,
    });
  });

  it('parses mods_info flat array into structured objects', () => {
    const mods = parseModsInfo([
      'workshop-362175979',
      'Wormhole Marks',
      '1.2',
      '1.2',
      true,
      'workshop-378160973',
      'Global Positions',
      '1.7',
      '1.7',
      false,
    ]);
    assert.equal(mods.length, 2);
    assert.equal(mods[0].workshopId, '362175979');
    assert.equal(mods[0].required, true);
    assert.equal(mods[1].required, false);
  });

  it('decompresses worldgen with both str= and ["str"]= wrappers', () => {
    const lua = `return {
      {
        location="forest",
        name="默认森林",
        playstyle="survival",
        overrides={ day="longday", ["autumn"]="shortseason", wildfires="never" }
      },
      {
        location="cave",
        settings_name="地下洞穴",
        overrides={ earthquakes="rare" }
      }
    }`;
    const res1 = parseWorldgen(packWorldgen(lua, false));
    assert.equal(res1.shards.length, 2);
    assert.equal(res1.shards[0].location, 'forest');
    assert.equal(res1.shards[0].overrides.day, 'longday');
    assert.equal(res1.shards[0].overrides.autumn, 'shortseason');
    assert.equal(res1.shards[1].name, '地下洞穴');

    const res2 = parseWorldgen(packWorldgen(lua, true));
    assert.equal(res2.shards.length, 2);
    assert.equal(res2.shards[0].overrides.wildfires, 'never');
  });

  it('rejects worldgen zip bombs exceeding MAX_WORLDGEN_DECOMPRESSED_BYTES', () => {
    const hugeLua = `return { { location="forest", name="${'A'.repeat(
      MAX_WORLDGEN_DECOMPRESSED_BYTES + 1024
    )}" } }`;
    const wrapped = packWorldgen(hugeLua);
    const res = parseWorldgen(wrapped);
    assert.equal(res.decodedLua, '');
    assert.deepEqual(res.shards, []);
  });
});
