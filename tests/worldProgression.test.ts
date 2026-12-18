import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeWorldStateTags,
  matchesWorldProgressionMask,
  parseWorldProgressionQuery,
  serializeWorldProgressionFilter,
} from '../shared/worldProgression.js';

describe('worldProgression', () => {
  it('decodes WS: base64 tag into 8-bit bitmask', () => {
    // Bit 0 (CELESTIAL_ORB_FOUND) = 1, Bit 3 (LUNAR_RIFTS_ACTIVE) = 8 => 9 ('J' in base64)
    // Bit 6 (SHADOW_RIFTS_ACTIVE) => second 6-bit char bit 0 = 1 ('B' in base64)
    const mask = decodeWorldStateTags(['survival', 'WS:JB', '中文']);
    assert.equal(mask, (1 << 0) | (1 << 3) | (1 << 6));
    assert.equal(decodeWorldStateTags(['survival', 'no_ws']), null);
  });

  it('serializes and parses progression filter queries', () => {
    const query = serializeWorldProgressionFilter({
      CELESTIAL_ORB_FOUND: 'must',
      SHADOW_RIFTS_ACTIVE: 'cant',
    });
    assert.equal(query, 'CELESTIAL_ORB_FOUND:must,SHADOW_RIFTS_ACTIVE:cant');

    const parsed = parseWorldProgressionQuery(query);
    assert.equal(parsed.hasFilters, true);
    assert.equal(parsed.mustMask, 1 << 0);
    assert.equal(parsed.cantMask, 1 << 6);
  });

  it('matches masks using exact Klei semantics', () => {
    const mustMask = 1 << 0;
    const cantMask = 1 << 6;

    // Missing WS tag is excluded when filters are active
    assert.equal(matchesWorldProgressionMask(null, mustMask, cantMask), false);
    assert.equal(matchesWorldProgressionMask(undefined, mustMask, cantMask), false);
    assert.equal(matchesWorldProgressionMask(null, 0, 0), true);

    assert.equal(matchesWorldProgressionMask(1 << 0, mustMask, cantMask), true);
    assert.equal(matchesWorldProgressionMask((1 << 0) | (1 << 6), mustMask, cantMask), false);
    assert.equal(matchesWorldProgressionMask(0, mustMask, cantMask), false);
  });
});
