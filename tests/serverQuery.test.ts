import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type express from 'express';
import type { DstServerSummary } from '../shared/types.js';
import {
  createRateLimiter,
  filterServers,
  parseTrustProxy,
  sortServers,
} from '../server/serverQuery.js';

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
    tags: ['中文', 'WS:AA'],
    tagsRaw: '中文,WS:AA',
    worldProgressionMask: 0,
    secondariesCount: 1,
    secondaries: [{ id: 'caves', addr: '1.2.3.4', port: 11000 }],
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

describe('serverQuery', () => {
  it('filters servers across search, attributes, geo, and favorites', () => {
    const list = [
      makeServer({ rowId: 'r1', name: '深圳生存服', connected: 5, platformName: 'Steam' }),
      makeServer({
        rowId: 'r2',
        name: 'Xbox Room',
        connected: 2,
        platformName: 'XBone',
        pvp: true,
        geo: {
          countryCode: 'us',
          countryName: '美国',
          countryEn: 'United States',
          province: '',
          city: '',
          isp: 'AWS',
        },
      }),
    ];

    assert.equal(filterServers(list, { platform: 'XBone' }).length, 1);
    assert.equal(filterServers(list, { pvp: 'on' })[0].rowId, 'r2');
    assert.equal(filterServers(list, { city: '深圳', isp: '电信' })[0].rowId, 'r1');
    assert.equal(
      filterServers(list, { favoritesOnly: 'true', favoriteIds: 'r2' })[0].rowId,
      'r2'
    );
  });

  it('matches favoritesOnly via favoriteSessions and favoriteEndpoints while ignoring loopback endpoints', () => {
    const list = [
      makeServer({
        rowId: 'r-new-id',
        session: 'sess-abc',
        addr: '127.0.0.1',
        port: 10999,
      }),
      makeServer({
        rowId: 'r-by-ep',
        session: 'sess-other',
        addr: '8.8.4.4',
        port: 11000,
      }),
      makeServer({
        rowId: 'r-loopback',
        session: 'sess-none',
        addr: '127.0.0.1',
        port: 10999,
      }),
    ];

    const matchedBySession = filterServers(list, {
      favoritesOnly: 'true',
      favoriteIds: 'r-old-id',
      favoriteSessions: 'sess-abc',
    });
    assert.deepEqual(
      matchedBySession.map((s) => s.rowId),
      ['r-new-id']
    );

    const matchedByEndpoint = filterServers(list, {
      favoritesOnly: 'true',
      favoriteIds: 'r-missing',
      favoriteEndpoints: '8.8.4.4:11000,127.0.0.1:10999',
    });
    assert.deepEqual(
      matchedByEndpoint.map((s) => s.rowId),
      ['r-by-ep']
    );
  });

  it('sorts deterministically using rowId tie-breaker and handles sort=none', () => {
    const list = [
      makeServer({ rowId: 'r-b', name: 'B服', connected: 5, maxconnections: 6 }),
      makeServer({ rowId: 'r-a', name: 'A服', connected: 5, maxconnections: 6 }),
      makeServer({ rowId: 'r-c', name: 'C服', connected: 10, maxconnections: 12 }),
    ];

    const byPlayers = sortServers(list, 'players', 'desc');
    assert.deepEqual(
      byPlayers.map((s) => s.rowId),
      ['r-c', 'r-a', 'r-b']
    );

    const byName = sortServers(list, 'name', 'asc');
    assert.deepEqual(
      byName.map((s) => s.rowId),
      ['r-a', 'r-b', 'r-c']
    );

    const none = sortServers(list, 'none', 'desc');
    assert.deepEqual(
      none.map((s) => s.rowId),
      ['r-b', 'r-a', 'r-c']
    );
  });

  it('enforces rate limits with 429 + Retry-After and bounded eviction without clearing active IPs', () => {
    const limiter = createRateLimiter({
      windowMs: 60_000,
      max: 2,
      message: 'Too fast',
      maxEntries: 10,
    });

    const invoke = (ip: string) => {
      let statusCode = 200;
      let body: unknown = null;
      const headers: Record<string, string> = {};
      let nextCalled = false;

      const req = { ip, socket: { remoteAddress: ip } } as unknown as express.Request;
      const res = {
        setHeader(k: string, v: string) {
          headers[k] = v;
        },
        status(code: number) {
          statusCode = code;
          return this;
        },
        json(payload: unknown) {
          body = payload;
          return this;
        },
      } as unknown as express.Response;

      limiter(req, res, () => {
        nextCalled = true;
      });
      return { nextCalled, statusCode, headers, body };
    };

    assert.equal(invoke('10.0.0.1').nextCalled, true);
    assert.equal(invoke('10.0.0.1').nextCalled, true);
    const blocked = invoke('10.0.0.1');
    assert.equal(blocked.nextCalled, false);
    assert.equal(blocked.statusCode, 429);
    assert.ok(Number(blocked.headers['Retry-After']) >= 1);

    // Fill remaining capacity with other IPs; bounded eviction removes oldest, preserving newer active entries
    for (let i = 2; i <= 12; i++) {
      invoke(`10.0.0.${i}`);
    }
    assert.equal(invoke('10.0.0.12').nextCalled, true);
    // 3rd call for 10.0.0.12 must still be rate-limited (map was not wiped)
    assert.equal(invoke('10.0.0.12').statusCode, 429);
  });

  it('parses TRUST_PROXY env values accurately', () => {
    assert.equal(parseTrustProxy(undefined), 1);
    assert.equal(parseTrustProxy('false'), false);
    assert.equal(parseTrustProxy('0'), false);
    assert.equal(parseTrustProxy('true'), true);
    assert.equal(parseTrustProxy('2'), 2);
    assert.equal(parseTrustProxy('loopback'), 'loopback');
  });
});
