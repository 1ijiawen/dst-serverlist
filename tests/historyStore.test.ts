import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ServerStatsResponse } from '../shared/types.js';
import { HistoryStore } from '../server/historyStore.js';

const tempDirs: string[] = [];

function makeTempFile(name = 'history.jsonl'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dst-history-'));
  tempDirs.push(dir);
  return path.join(dir, name);
}

function makeStats(ts: number, totalServers: number, totalPlayers: number): ServerStatsResponse {
  return {
    success: true,
    updatedAt: ts,
    totalServers,
    totalPlayers,
    activeServers: Math.floor(totalServers * 0.6),
    fullServers: 10,
    moddedServers: Math.floor(totalServers * 0.7),
    pvpServers: 50,
    passwordServers: 100,
    dedicatedServers: Math.floor(totalServers * 0.5),
    byRegion: [{ key: 'ap-east-1', label: '亚太东', servers: totalServers, players: totalPlayers }],
    byPlatform: [{ key: 'Steam', label: 'Steam', servers: totalServers, players: totalPlayers }],
    bySeason: [],
    byMode: [],
    byIntent: [],
    byVersion: [],
    topTags: [],
    worldLayers: [],
    playerDistribution: [],
  };
}

describe('HistoryStore', () => {
  after(() => {
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('records with sampleIntervalMs throttling, persists to JSONL, and reloads', () => {
    const filePath = makeTempFile();
    const store = new HistoryStore({
      filePath,
      sampleIntervalMs: 300_000,
      retentionDays: 7,
    });
    const baseTs = Date.now() - 3600_000;

    assert.equal(store.record(makeStats(baseTs, 1000, 3000)), true);
    // Within 5-min interval -> skipped
    assert.equal(store.record(makeStats(baseTs + 60_000, 1010, 3050)), false);
    // After 5-min interval -> recorded
    assert.equal(store.record(makeStats(baseTs + 300_000, 1020, 3100)), true);
    // Empty snapshot -> skipped
    assert.equal(store.record(makeStats(baseTs + 600_000, 0, 0)), false);

    // Reload from disk with a fresh instance
    const reloaded = new HistoryStore({
      filePath,
      sampleIntervalMs: 300_000,
      retentionDays: 7,
    });
    reloaded.load();
    const q = reloaded.query('24h');
    assert.equal(q.pointCount, 2);
    assert.equal(q.points[0].totalPlayers, 3000);
    assert.equal(q.points[1].totalPlayers, 3100);
  });

  it('prunes expired entries during load and compact', () => {
    const filePath = makeTempFile();
    const now = Date.now();
    const oldTs = now - 8 * 24 * 3600 * 1000;
    const recentTs = now - 1000;

    fs.writeFileSync(
      filePath,
      [
        JSON.stringify({ ts: oldTs, totalServers: 500, totalPlayers: 1000 }),
        '{malformed json line',
        JSON.stringify({ ts: recentTs, totalServers: 900, totalPlayers: 2500 }),
      ].join('\n') + '\n',
      'utf8'
    );

    const store = new HistoryStore({ filePath, retentionDays: 7 });
    store.load(now);
    const q = store.query('7d', now);
    assert.equal(q.pointCount, 1);
    assert.equal(q.points[0].totalServers, 900);

    store.compact(now);
    const lines = fs.readFileSync(filePath, 'utf8').trim().split('\n');
    assert.equal(lines.length, 1);
  });

  it('downsamples 7d queries when point count exceeds 336', () => {
    const filePath = makeTempFile();
    const now = Date.now();
    const start = now - 6 * 24 * 3600 * 1000;
    // Write 400 points spaced 5 minutes apart (> 336)
    const lines: string[] = [];
    for (let i = 0; i < 400; i++) {
      const ts = start + i * 300_000;
      lines.push(
        JSON.stringify({
          ts,
          totalServers: 1000 + (i % 10),
          totalPlayers: 2000 + (i % 20),
          activeServers: 600,
          moddedServers: 700,
          dedicatedServers: 500,
          byRegion: { 'ap-east-1': { servers: 1000, players: 2000 } },
          byPlatform: { Steam: { servers: 1000, players: 2000 } },
        })
      );
    }
    fs.writeFileSync(filePath, lines.join('\n') + '\n', 'utf8');

    const store = new HistoryStore({ filePath, retentionDays: 7 });
    store.load(now);
    const res = store.query('7d', now);
    assert.ok(res.pointCount > 0 && res.pointCount < 400);
    assert.ok(res.points[0].byRegion['ap-east-1'].servers === 1000);
  });
});
