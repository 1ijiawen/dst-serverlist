import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { DstServerSummary } from '../shared/types.js';
import {
  buildFavoriteQueryParams,
  findMatchingFavorite,
  isFavoriteServerMatch,
  normalizeFavoriteEndpoint,
  reconcileFavorites,
  type FavoriteServerEntry,
} from '../shared/favorites.js';

function makeServer(overrides: Partial<DstServerSummary> = {}): DstServerSummary {
  return {
    rowId: 'row-1',
    region: 'ap-east-1',
    platformName: 'Steam',
    platform: 1,
    name: '测试服务器',
    addr: '1.2.3.4',
    port: 10999,
    host: 'KU_HOST1',
    connected: 4,
    maxconnections: 6,
    mode: 'survival',
    intent: 'survival',
    season: 'autumn',
    v: 600000,
    mods: true,
    pvp: false,
    password: false,
    dedicated: true,
    clienthosted: false,
    clanonly: false,
    fo: false,
    lanonly: false,
    kleiofficial: false,
    allownewplayers: true,
    serverpaused: false,
    steamclanid: '',
    tags: [],
    tagsRaw: '',
    worldProgressionMask: 0,
    secondariesCount: 0,
    secondaries: [],
    session: 'sess-1',
    guid: 'guid-1',
    steamid: '123456',
    geo: {
      countryCode: 'cn',
      countryName: '中国',
      countryEn: 'China',
      province: '广东省',
      city: '深圳市',
      isp: '电信',
    },
    ...overrides,
  };
}

function makeFavorite(overrides: Partial<FavoriteServerEntry> = {}): FavoriteServerEntry {
  return {
    rowId: 'row-1',
    name: '测试服务器',
    addr: '1.2.3.4',
    port: 10999,
    region: 'ap-east-1',
    platformName: 'Steam',
    addedAt: 1700000000000,
    session: 'sess-1',
    host: 'KU_HOST1',
    ...overrides,
  };
}

describe('favorites helpers', () => {
  it('normalizes valid endpoints and rejects loopback or invalid ones', () => {
    assert.equal(normalizeFavoriteEndpoint(' 1.2.3.4 ', 10999), '1.2.3.4:10999');
    assert.equal(normalizeFavoriteEndpoint('EXAMPLE.COM', 10999), 'example.com:10999');
    assert.equal(normalizeFavoriteEndpoint('127.0.0.1', 10999), null);
    assert.equal(normalizeFavoriteEndpoint('127.0.1.1', 10999), null);
    assert.equal(normalizeFavoriteEndpoint('0.0.0.0', 10999), null);
    assert.equal(normalizeFavoriteEndpoint('localhost', 10999), null);
    assert.equal(normalizeFavoriteEndpoint('::1', 10999), null);
    assert.equal(normalizeFavoriteEndpoint('', 10999), null);
    assert.equal(normalizeFavoriteEndpoint('1.2.3.4', 0), null);
    assert.equal(normalizeFavoriteEndpoint('1.2.3.4', Number.NaN), null);
  });

  it('matches favorites by rowId, session, or valid addr:port fallback', () => {
    const server = makeServer({
      rowId: 'row-new',
      session: 'sess-stable',
      addr: '8.8.8.8',
      port: 11000,
    });

    assert.equal(
      isFavoriteServerMatch(makeFavorite({ rowId: 'row-new', session: '', addr: '127.0.0.1', port: 10999 }), server),
      true
    );
    assert.equal(
      isFavoriteServerMatch(makeFavorite({ rowId: 'row-old', session: 'sess-stable', addr: '9.9.9.9', port: 10999 }), server),
      true
    );
    assert.equal(
      isFavoriteServerMatch(makeFavorite({ rowId: 'row-old', session: undefined, addr: '8.8.8.8', port: 11000 }), server),
      true
    );

    const loopbackServer = makeServer({
      rowId: 'row-other',
      session: 'sess-other',
      addr: '127.0.0.1',
      port: 10999,
    });
    const loopbackFav = makeFavorite({
      rowId: 'row-fav',
      session: 'sess-fav',
      addr: '127.0.0.1',
      port: 10999,
    });
    assert.equal(isFavoriteServerMatch(loopbackFav, loopbackServer), false);
    assert.equal(findMatchingFavorite([loopbackFav], loopbackServer), undefined);
  });

  it('builds deduplicated query params and skips invalid endpoints', () => {
    const params = buildFavoriteQueryParams([
      makeFavorite({ rowId: 'r1', session: 's1', addr: '1.1.1.1', port: 10999 }),
      makeFavorite({ rowId: 'r1', session: 's1', addr: '1.1.1.1', port: 10999 }),
      makeFavorite({ rowId: 'r2', session: undefined, addr: '127.0.0.1', port: 10999 }),
    ]);

    assert.equal(params.favoriteIds, 'r1,r2');
    assert.equal(params.favoriteSessions, 's1');
    assert.equal(params.favoriteEndpoints, '1.1.1.1:10999');
  });

  it('reconciles legacy favorites, updates stale rowIds, deduplicates, preserves addedAt, and keeps reference when unchanged', () => {
    const addedAt1 = 1700000001000;
    const addedAt2 = 1700000002000;

    const legacyByEndpoint = makeFavorite({
      rowId: 'old-row-1',
      name: '旧房名',
      addr: '5.6.7.8',
      port: 10999,
      session: undefined,
      host: undefined,
      addedAt: addedAt1,
    });
    const staleBySession = makeFavorite({
      rowId: 'old-row-2',
      name: '老会话房间',
      addr: '127.0.0.1',
      port: 10999,
      session: 'sess-keep',
      host: 'KU_OLD',
      addedAt: addedAt2,
    });
    const duplicateOfFirst = makeFavorite({
      rowId: 'new-row-1',
      name: '新房名',
      addr: '5.6.7.8',
      port: 10999,
      session: 'sess-1-new',
      host: 'KU_1',
      addedAt: 1700000003000,
    });

    const online = [
      makeServer({
        rowId: 'new-row-1',
        name: '新房名',
        addr: '5.6.7.8',
        port: 10999,
        session: 'sess-1-new',
        host: 'KU_1',
      }),
      makeServer({
        rowId: 'new-row-2',
        name: '老会话房间·已重启',
        addr: '127.0.0.1',
        port: 10999,
        session: 'sess-keep',
        host: 'KU_NEW',
      }),
    ];

    const reconciled = reconcileFavorites([legacyByEndpoint, staleBySession, duplicateOfFirst], online);
    assert.equal(reconciled.length, 2);
    assert.deepEqual(reconciled[0], {
      rowId: 'new-row-1',
      name: '新房名',
      addr: '5.6.7.8',
      port: 10999,
      region: 'ap-east-1',
      platformName: 'Steam',
      addedAt: addedAt1,
      session: 'sess-1-new',
      host: 'KU_1',
    });
    assert.deepEqual(reconciled[1], {
      rowId: 'new-row-2',
      name: '老会话房间·已重启',
      addr: '127.0.0.1',
      port: 10999,
      region: 'ap-east-1',
      platformName: 'Steam',
      addedAt: addedAt2,
      session: 'sess-keep',
      host: 'KU_NEW',
    });

    // Running reconcile again against the same online servers must return exact reference
    const secondPass = reconcileFavorites(reconciled, online);
    assert.equal(secondPass, reconciled);
  });
});
