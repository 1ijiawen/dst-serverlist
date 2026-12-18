import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { KleiServerCache, PLATFORMS } from '../server/kleiClient.js';

describe('KleiServerCache', () => {
  let prevToken: string | undefined;

  beforeEach(() => {
    prevToken = process.env.KLEI_TOKEN;
    delete process.env.KLEI_TOKEN;
  });

  afterEach(() => {
    if (prevToken === undefined) {
      delete process.env.KLEI_TOKEN;
    } else {
      process.env.KLEI_TOKEN = prevToken;
    }
  });

  it('includes XBone platform and retains failed partitions across refreshes', async () => {
    assert.ok(PLATFORMS.includes('XBone'));

    let failApSteam = false;
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('/regioncapabilities-v2.json')) {
        return new Response(JSON.stringify({ LobbyRegions: [{ Region: 'ap-east-1' }] }), {
          status: 200,
        });
      }
      if (url.endsWith('/ap-east-1-Steam.json.gz')) {
        if (failApSteam) {
          return new Response('Upstream error', { status: 502 });
        }
        const gz = zlib.gzipSync(
          JSON.stringify({
            GET: [
              {
                __rowId: 'row-steam-1',
                name: 'Steam Room',
                __addr: '1.1.1.1',
                port: 10999,
                connected: 5,
                maxconnections: 6,
                platform: 1,
              },
            ],
          })
        );
        return new Response(gz, { status: 200 });
      }
      if (url.endsWith('/ap-east-1-XBone.json.gz')) {
        return new Response(
          JSON.stringify({
            GET: [
              {
                __rowId: 'row-xbox-1',
                name: 'Xbox Room',
                __addr: '2.2.2.2',
                port: 10999,
                connected: 3,
                maxconnections: 6,
                platform: 16,
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ GET: [] }), { status: 200 });
    };

    let refreshedCount = 0;
    const cache = new KleiServerCache(45_000, 20_000, {
      fetchImpl: mockFetch,
      onRefresh: () => {
        refreshedCount++;
      },
    });

    await cache.refreshAll();
    assert.equal(refreshedCount, 1);
    assert.equal(cache.getServersSync().length, 2);
    assert.equal(cache.getTotalPlayers(), 8);
    assert.equal(cache.getStats().totalServers, 2);
    assert.ok(cache.getServerByRowId('row-xbox-1'));

    // Next refresh fails only ap-east-1-Steam; its server must be retained
    failApSteam = true;
    await cache.refreshAll();
    assert.equal(cache.getServersSync().length, 2);
    assert.ok(cache.getServerByRowId('row-steam-1'));
    assert.ok(cache.getServerByRowId('row-xbox-1'));
  });

  it('deduplicates concurrent getServerDetail calls and distinguishes fallback notice', async () => {
    let lobbyReadCalls = 0;
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('/regioncapabilities-v2.json')) {
        return new Response(JSON.stringify({ LobbyRegions: [{ Region: 'ap-east-1' }] }), {
          status: 200,
        });
      }
      if (url.endsWith('/ap-east-1-Steam.json.gz')) {
        return new Response(
          JSON.stringify({
            GET: [
              {
                __rowId: 'row-1',
                name: 'Hot Server',
                __addr: '1.1.1.1',
                port: 10999,
                connected: 4,
                maxconnections: 6,
                platform: 1,
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/lobby/read')) {
        lobbyReadCalls++;
        await new Promise((r) => setTimeout(r, 25));
        return new Response(
          JSON.stringify({
            GET: [
              {
                __rowId: 'row-1',
                name: 'Hot Server',
                desc: 'Welcome',
                data: 'return { day=12, dayselapsedinseason=3, daysleftinseason=12 }',
                players: 'return { { name="Wilson", prefab="wilson", colour="FFFFFF", netid="KU_1" } }',
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ GET: [] }), { status: 200 });
    };

    const cache = new KleiServerCache(45_000, 20_000, { fetchImpl: mockFetch });
    await cache.refreshAll();

    // Without KLEI_TOKEN -> explicit missing-token notice
    const noTokenDetail = await cache.getServerDetail('row-1', 'ap-east-1');
    assert.equal(noTokenDetail?.detailSource, 'cdn-fallback');
    assert.match(noTokenDetail?.detailNotice ?? '', /KLEI_TOKEN/);

    // With KLEI_TOKEN -> concurrent calls coalesce into 1 upstream lobby/read POST
    process.env.KLEI_TOKEN = 'test-token';
    const [d1, d2, d3] = await Promise.all([
      cache.getServerDetail('row-1', 'ap-east-1'),
      cache.getServerDetail('row-1', 'ap-east-1'),
      cache.getServerDetail('row-1', 'ap-east-1'),
    ]);
    assert.equal(lobbyReadCalls, 1);
    assert.equal(d1?.detailSource, 'klei-lobby-read');
    assert.equal(d2?.players.length, 1);
    assert.equal(d3?.dayData?.day, 12);
  });
});
