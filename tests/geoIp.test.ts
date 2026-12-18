import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { lookupServerGeo } from '../server/geoIp.js';

describe('geoIp', () => {
  it('handles private/local IPs for Rail and standard relay', () => {
    const rail = lookupServerGeo('127.0.0.1', 'Rail', 'ap-east-1');
    assert.equal(rail.countryCode, 'cn');
    assert.equal(rail.isp, 'WeGame 代理中转');

    const local = lookupServerGeo('192.168.1.10', 'Steam', 'ap-southeast-1');
    assert.equal(local.countryCode, 'sg');
    assert.equal(local.isp, '内网/未知');
  });

  it('looks up public Chinese IP and normalizes HK/TW/MO if applicable', () => {
    // 114.114.114.114 is public DNS in China
    const cn = lookupServerGeo('114.114.114.114', 'Steam', 'ap-east-1');
    assert.equal(cn.countryCode, 'cn');
    assert.equal(cn.countryName, '中国');

    // 8.8.8.8 is US
    const us = lookupServerGeo('8.8.8.8', 'Steam', 'us-east-1');
    assert.equal(us.countryCode, 'us');
    assert.equal(us.countryName, '美国');
  });
});
