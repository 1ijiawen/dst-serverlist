import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLatestVersions,
  getServerVersionStatus,
  parseBuildsJson,
} from '../shared/versionStatus.js';

describe('versionStatus helpers', () => {
  it('parses builds.json safely with numeric strings, numbers, unsorted arrays, and invalid inputs', () => {
    assert.deepEqual(
      parseBuildsJson({
        release: ['768700', 768736, '768720', 'bad', -5, 0],
        updatebeta: ['768800', 768799],
      }),
      { release: 768736, beta: 768800 }
    );

    // updatebeta equal to or below release should be suppressed
    assert.deepEqual(
      parseBuildsJson({
        release: [768736],
        updatebeta: ['768736'],
      }),
      { release: 768736, beta: null }
    );

    assert.deepEqual(parseBuildsJson({ GET: [] }), { release: null, beta: null });
    assert.deepEqual(parseBuildsJson(null), { release: null, beta: null });
    assert.deepEqual(parseBuildsJson('invalid'), { release: null, beta: null });
  });

  it('uses hybrid builds.json + live servers and handles patch day, stale feed, spoofed versions, and official priority', () => {
    // Patch day: builds.json is ahead of live Steam servers
    const patchDay = computeLatestVersions(
      [
        { platformName: 'Steam', v: 768700, kleiofficial: false },
        { platformName: 'Steam', v: 768700, kleiofficial: false },
        { platformName: 'Steam', v: 768700, kleiofficial: false },
        { platformName: 'Switch', v: 768600, kleiofficial: false },
        { platformName: 'Switch', v: 768600, kleiofficial: false },
        { platformName: 'Switch', v: 768600, kleiofficial: false },
      ],
      { release: 768736, beta: 768800 },
      1000
    );
    assert.equal(patchDay.source, 'hybrid');
    assert.equal(patchDay.byPlatform.Steam, 768736);
    assert.equal(patchDay.byPlatform.Switch, 768600);
    assert.equal(patchDay.globalLatest, 768736);
    assert.equal(patchDay.betaVersion, 768800);

    // Stale builds.json self-heals from official/live Steam servers, ignoring spoofed huge version
    const staleFeed = computeLatestVersions(
      [
        { platformName: 'Steam', v: 768736, kleiofficial: true },
        { platformName: 'Steam', v: 768736, kleiofficial: true },
        { platformName: 'Steam', v: 768700, kleiofficial: false },
        { platformName: 'Steam', v: 768700, kleiofficial: false },
        { platformName: 'Steam', v: 768700, kleiofficial: false },
        { platformName: 'Steam', v: 768700, kleiofficial: false },
        { platformName: 'Steam', v: 999999999, kleiofficial: false },
      ],
      { release: 768700, beta: null },
      2000
    );
    assert.equal(staleFeed.byPlatform.Steam, 768736);
    assert.equal(staleFeed.globalLatest, 768736);

    // Live-only fallback when builds.json is unavailable
    const liveOnly = computeLatestVersions(
      [
        { platformName: 'Steam', v: 768736, kleiofficial: false },
        { platformName: 'Steam', v: 768736, kleiofficial: false },
        { platformName: 'Steam', v: 768736, kleiofficial: false },
        { platformName: 'Steam', v: 768800, kleiofficial: false },
        { platformName: 'Steam', v: 9999999, kleiofficial: false },
      ],
      null,
      3000
    );
    assert.equal(liveOnly.source, 'live-servers');
    assert.equal(liveOnly.byPlatform.Steam, 768736);
    assert.equal(liveOnly.globalLatest, 768736);
    assert.equal(liveOnly.betaVersion, null);

    // Excludes beta-only build when inferring live release version
    const excludesBeta = computeLatestVersions(
      [
        { platformName: 'Steam', v: 768800, kleiofficial: false },
        { platformName: 'Steam', v: 768800, kleiofficial: false },
        { platformName: 'Steam', v: 768800, kleiofficial: false },
        { platformName: 'Steam', v: 768736, kleiofficial: false },
        { platformName: 'Steam', v: 768736, kleiofficial: false },
        { platformName: 'Steam', v: 768736, kleiofficial: false },
      ],
      { release: null, beta: 768800 },
      4000
    );
    assert.equal(excludesBeta.byPlatform.Steam, 768736);
    assert.equal(excludesBeta.betaVersion, 768800);
  });

  it('classifies server versions per platform accurately', () => {
    const info = {
      globalLatest: 768736,
      betaVersion: 768800,
      byPlatform: {
        Steam: 768736,
        Switch: 768600,
      },
      source: 'hybrid' as const,
      updatedAt: 1000,
    };

    assert.deepEqual(getServerVersionStatus(768736, 'Steam', info), {
      status: 'latest',
      latestVersion: 768736,
    });
    assert.deepEqual(getServerVersionStatus(768700, 'Steam', info), {
      status: 'outdated',
      latestVersion: 768736,
    });
    assert.deepEqual(getServerVersionStatus(768800, 'Steam', info), {
      status: 'beta',
      latestVersion: 768736,
    });
    assert.deepEqual(getServerVersionStatus(999999999, 'Steam', info), {
      status: 'unknown',
      latestVersion: 768736,
    });
    assert.deepEqual(getServerVersionStatus(0, 'Steam', info), {
      status: 'unknown',
      latestVersion: 768736,
    });

    // Switch compared against Switch latest (not Steam latest)
    assert.deepEqual(getServerVersionStatus(768600, 'Switch', info), {
      status: 'latest',
      latestVersion: 768600,
    });
    assert.deepEqual(getServerVersionStatus(768500, 'Switch', info), {
      status: 'outdated',
      latestVersion: 768600,
    });
    // Rail falls back to globalLatest when absent from byPlatform
    assert.deepEqual(getServerVersionStatus(768736, 'Rail', info), {
      status: 'latest',
      latestVersion: 768736,
    });
    // Unknown console platform with no inferred version stays unknown
    assert.deepEqual(getServerVersionStatus(768600, 'PSN', info), {
      status: 'unknown',
      latestVersion: null,
    });
  });
});
