import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import compression from 'compression';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { HistoryRange, ServerListResponse } from '../shared/types.js';
import { KleiServerCache } from './kleiClient.js';
import { HistoryStore } from './historyStore.js';
import {
  createRateLimiter,
  filterServers,
  parseTrustProxy,
  sortServers,
} from './serverQuery.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3001);
const CACHE_TTL_MS = Number(process.env.CACHE_TTL_MS || 45000);
const DETAIL_CACHE_TTL_MS = Number(process.env.DETAIL_CACHE_TTL_MS || 20000);

const app = express();
app.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY));
app.use(cors());
app.use(compression());
app.use(express.json());

const generalApiLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 120,
  message: '请求过于频繁，请稍后再试',
});

const detailApiLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 30,
  message: '查看详情过于频繁，请稍后再试',
});

app.use('/api', generalApiLimiter);

const historyStore = new HistoryStore();
historyStore.load();

const cache = new KleiServerCache(CACHE_TTL_MS, DETAIL_CACHE_TTL_MS, {
  onRefresh: (stats) => {
    historyStore.record(stats);
  },
});

// Background periodic sync so queries are always instant
cache.ensureFresh(true).catch((err) => {
  console.error('[Startup] Initial Klei sync failed:', err);
});
const bgSyncTimer = setInterval(() => {
  cache.refreshAll().catch((err) => {
    console.warn('[BackgroundSync] Failed:', (err as Error).message);
  });
}, CACHE_TTL_MS);
bgSyncTimer.unref();

// Health & Meta endpoint
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    updatedAt: cache.getUpdatedAt(),
    cachedServers: cache.getServersSync().length,
    hasKleiToken: Boolean(process.env.KLEI_TOKEN?.trim()),
  });
});

// GET /api/servers - Paginated & filtered server list
app.get('/api/servers', async (req, res) => {
  try {
    const force = req.query.refresh === '1' || req.query.refresh === 'true';
    const all = await cache.ensureFresh(force);
    const filtered = filterServers(all, req.query as Record<string, unknown>);

    const sort = String(req.query.sort ?? 'players');
    const order = String(req.query.order ?? 'desc');
    const sorted = sortServers(filtered, sort, order);

    const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize) || 50));
    const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
    const page = Math.min(totalPages, Math.max(1, Number(req.query.page) || 1));

    const startIdx = (page - 1) * pageSize;
    const data = sorted.slice(startIdx, startIdx + pageSize);

    const totalPlayers = cache.getTotalPlayers();
    let filteredPlayers = 0;
    for (const s of filtered) filteredPlayers += s.connected;

    const payload: ServerListResponse = {
      success: true,
      updatedAt: cache.getUpdatedAt(),
      total: all.length,
      filteredTotal: filtered.length,
      totalPlayers,
      filteredPlayers,
      page,
      pageSize,
      totalPages,
      hasKleiToken: Boolean(process.env.KLEI_TOKEN?.trim()),
      data,
    };
    res.json(payload);
  } catch (err) {
    res.status(500).json({
      success: false,
      error: (err as Error).message || 'Failed to load server list',
    });
  }
});

// GET /api/servers/:rowId - Detailed info for a single server
app.get('/api/servers/:rowId', detailApiLimiter, async (req, res) => {
  try {
    const rowId = decodeURIComponent(String(req.params.rowId));
    const region = typeof req.query.region === 'string' ? req.query.region : undefined;
    const force = req.query.refresh === '1' || req.query.refresh === 'true';

    const detail = await cache.getServerDetail(rowId, region, undefined, force);
    if (!detail) {
      res.status(404).json({ success: false, error: '未找到该服务器（可能已关闭或刷新后失效）' });
      return;
    }
    res.json({ success: true, data: detail });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: (err as Error).message || 'Failed to load server detail',
    });
  }
});

// GET /api/stats - Global aggregated statistics
app.get('/api/stats', async (req, res) => {
  try {
    const force = req.query.refresh === '1' || req.query.refresh === 'true';
    await cache.ensureFresh(force);
    res.json(cache.getStats());
  } catch (err) {
    res.status(500).json({
      success: false,
      error: (err as Error).message || 'Failed to compute statistics',
    });
  }
});

// GET /api/stats/history - Historical global server & player trend
app.get('/api/stats/history', (req, res) => {
  const rawRange = String(req.query.range ?? '24h').trim();
  if (rawRange !== '6h' && rawRange !== '24h' && rawRange !== '7d') {
    res.status(400).json({
      success: false,
      error: '无效的 range 参数，可选值：6h、24h、7d',
    });
    return;
  }
  res.json(historyStore.query(rawRange as HistoryRange));
});

// Serve built frontend in production (supports both tsx dev and compiled dist-server/server/index.js)
const candidateDistDirs = [
  path.resolve(__dirname, '../dist'),
  path.resolve(__dirname, '../../dist'),
  path.resolve(process.cwd(), 'dist'),
];
const distDir = candidateDistDirs.find((d) => fs.existsSync(path.join(d, 'index.html')));
if (distDir) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const server = app.listen(PORT, () => {
  console.log(`[DST ServerList API] Running on http://localhost:${PORT}`);
});

let shuttingDown = false;
function gracefulShutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[Shutdown] Received ${signal}, closing server...`);
  clearInterval(bgSyncTimer);
  historyStore.compact();

  const forceExitTimer = setTimeout(() => {
    console.warn('[Shutdown] Force exiting after timeout');
    process.exit(1);
  }, 5000);
  forceExitTimer.unref();

  server.close(() => {
    clearTimeout(forceExitTimer);
    process.exit(0);
  });
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
