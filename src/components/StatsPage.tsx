import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  HistoryRange,
  ServerStatsResponse,
  StatsHistoryResponse,
} from '../../shared/types';
import { formatTime } from '../utils/dstMeta';

interface StatsPageProps {
  onClickTag: (tag: string) => void;
  onToast: (msg: string) => void;
}

const SEASON_COLORS: Record<string, string> = {
  autumn: '#e68a3e',
  winter: '#6ec5e9',
  spring: '#79c979',
  summer: '#f2c14e',
  mod_season: '#b882d6',
  unknown: '#8d7a62',
};

const PALETTE = ['#e8be6b', '#eb7d2b', '#6ec5e9', '#79c979', '#c77dff', '#e0635a'];

const TOOLTIP_STYLE = {
  backgroundColor: '#21170e',
  border: '1px solid #c5964b',
  borderRadius: '6px',
  color: '#f4e6c8',
  fontSize: '12.5px',
  boxShadow: '0 6px 18px rgba(0, 0, 0, 0.7)',
};

const TOOLTIP_ITEM_STYLE = {
  color: '#f4e6c8',
  fontWeight: 600,
};

const TOOLTIP_LABEL_STYLE = {
  color: '#e8be6b',
  fontWeight: 700,
  marginBottom: 4,
};

const BAR_CURSOR = { fill: 'rgba(232, 190, 107, 0.09)' };

const HISTORY_RANGES: Array<{ key: HistoryRange; label: string }> = [
  { key: '6h', label: '6 小时' },
  { key: '24h', label: '24 小时' },
  { key: '7d', label: '7 天' },
];

function formatHistoryAxisTime(ts: number, range: HistoryRange): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  const hhmm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (range === '7d') {
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${hhmm}`;
  }
  return hhmm;
}

function formatHistoryTooltipTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export const StatsPage: React.FC<StatsPageProps> = ({ onClickTag, onToast }) => {
  const [stats, setStats] = useState<ServerStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [historyRange, setHistoryRange] = useState<HistoryRange>('24h');
  const [history, setHistory] = useState<StatsHistoryResponse | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);

  const loadHistory = async (range: HistoryRange) => {
    setHistoryLoading(true);
    try {
      const r = await fetch(`/api/stats/history?range=${range}`);
      const json = (await r.json()) as StatsHistoryResponse & { error?: string };
      if (r.ok && json.success) {
        setHistory(json);
      }
    } catch {
      // Keep existing history if network blip occurs
    } finally {
      setHistoryLoading(false);
    }
  };

  const loadStats = async (force = false) => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetch(`/api/stats${force ? '?refresh=1' : ''}`);
      const json = (await r.json()) as ServerStatsResponse & { error?: string };
      if (!r.ok || !json.success) {
        throw new Error(json.error || `HTTP ${r.status}`);
      }
      setStats(json);
    } catch (err) {
      setError((err as Error).message || '加载统计数据失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStats(false);
  }, []);

  useEffect(() => {
    loadHistory(historyRange);
  }, [historyRange]);

  if (loading && !stats) {
    return (
      <div className="dst-panel dst-empty-state">
        <RefreshCw size={28} color="#e8be6b" />
        <div>正在汇总全球饥荒服务器实时统计数据...</div>
      </div>
    );
  }

  if (error || !stats) {
    return (
      <div className="dst-panel dst-empty-state">
        <div style={{ color: '#ff9c8a' }}>统计数据加载失败：{error}</div>
        <button type="button" className="dst-btn" onClick={() => loadStats(true)}>
          重试
        </button>
      </div>
    );
  }

  const pct = (part: number, total: number) =>
    total > 0 ? `${((part / total) * 100).toFixed(1)}%` : '0%';

  return (
    <div>
      <div
        className="dst-panel"
        style={{
          padding: '12px 16px',
          marginBottom: 14,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        <div>
          <div className="dst-panel-heading">全球饥荒服务器实时数据统计</div>
          <div style={{ fontSize: 12, color: '#b69f7d', marginTop: 3 }}>
            数据来源：Klei 官方全球 4 大区域 CDN · 最近同步时间：{formatTime(stats.updatedAt)}
          </div>
        </div>
        <button
          type="button"
          className="dst-btn dst-btn-sm"
          onClick={() => {
            loadStats(true);
            loadHistory(historyRange);
            onToast('正在刷新全服统计快照...');
          }}
          disabled={loading}
        >
          <RefreshCw size={14} />
          刷新统计
        </button>
      </div>

      {/* KPI Cards */}
      <section className="dst-kpi-grid">
        <div className="dst-panel dst-kpi-card">
          <div className="dst-kpi-label">全球在线房间</div>
          <div className="dst-kpi-value">{stats.totalServers.toLocaleString()}</div>
          <div className="dst-kpi-sub">跨 4 大区域 · 全平台聚合</div>
        </div>

        <div className="dst-panel dst-kpi-card">
          <div className="dst-kpi-label">全球在线玩家</div>
          <div className="dst-kpi-value" style={{ color: '#9ee6a1' }}>
            {stats.totalPlayers.toLocaleString()}
          </div>
          <div className="dst-kpi-sub">
            活跃房间 {stats.activeServers.toLocaleString()} ({pct(stats.activeServers, stats.totalServers)})
          </div>
        </div>

        <div className="dst-panel dst-kpi-card">
          <div className="dst-kpi-label">开启 Mod 房间</div>
          <div className="dst-kpi-value">{pct(stats.moddedServers, stats.totalServers)}</div>
          <div className="dst-kpi-sub">{stats.moddedServers.toLocaleString()} 个模组服</div>
        </div>

        <div className="dst-panel dst-kpi-card">
          <div className="dst-kpi-label">专用服务器占比</div>
          <div className="dst-kpi-value">{pct(stats.dedicatedServers, stats.totalServers)}</div>
          <div className="dst-kpi-sub">{stats.dedicatedServers.toLocaleString()} 个专用服</div>
        </div>

        <div className="dst-panel dst-kpi-card">
          <div className="dst-kpi-label">需密码房间</div>
          <div className="dst-kpi-value">{pct(stats.passwordServers, stats.totalServers)}</div>
          <div className="dst-kpi-sub">{stats.passwordServers.toLocaleString()} 个私密房</div>
        </div>

        <div className="dst-panel dst-kpi-card">
          <div className="dst-kpi-label">开启 PVP 房间</div>
          <div className="dst-kpi-value" style={{ color: '#ffae66' }}>
            {stats.pvpServers.toLocaleString()}
          </div>
          <div className="dst-kpi-sub">占全服 {pct(stats.pvpServers, stats.totalServers)}</div>
        </div>
      </section>

      {/* Historical Trend Chart */}
      <section className="dst-panel dst-chart-card" style={{ marginBottom: 14 }}>
        <h3 className="dst-chart-title" style={{ flexWrap: 'wrap', gap: 10 }}>
          <span>全球在线人数与房间数趋势</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {HISTORY_RANGES.map((item) => {
              const active = historyRange === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  className="dst-tag-pill clickable"
                  style={
                    active
                      ? { borderColor: '#e8be6b', background: '#42301f', color: '#ffd875' }
                      : undefined
                  }
                  onClick={() => setHistoryRange(item.key)}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </h3>

        {historyLoading && (!history || history.points.length === 0) ? (
          <div
            style={{
              height: 240,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#b69f7d',
              fontSize: 13,
            }}
          >
            正在加载历史趋势数据...
          </div>
        ) : !history || history.points.length < 2 ? (
          <div
            style={{
              height: 200,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              color: '#b69f7d',
              fontSize: 13,
              textAlign: 'center',
              padding: '0 16px',
            }}
          >
            <div style={{ color: '#e8be6b', fontWeight: 600 }}>
              历史采样点积累中（当前已记录 {history?.points.length ?? 0} 个采样点）
            </div>
            <div>
              服务端每 {Math.max(1, Math.round((history?.sampleIntervalMs ?? 300000) / 60000))}{' '}
              分钟自动记录一次全服快照（保留 {history?.retentionDays ?? 7} 天），累计 2 个以上采样点后将自动绘制折线图。
            </div>
          </div>
        ) : (
          <div style={{ width: '100%', height: 270 }}>
            <ResponsiveContainer>
              <ComposedChart
                data={history.points}
                margin={{ top: 10, right: 16, left: 4, bottom: 8 }}
              >
                <defs>
                  <linearGradient id="dstPlayersGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#9ee6a1" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#9ee6a1" stopOpacity={0.03} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#3c2b1b" />
                <XAxis
                  dataKey="ts"
                  stroke="#b69f7d"
                  fontSize={12}
                  minTickGap={28}
                  tickFormatter={(v: number) => formatHistoryAxisTime(v, historyRange)}
                />
                <YAxis
                  yAxisId="players"
                  stroke="#9ee6a1"
                  fontSize={12}
                  width={56}
                />
                <YAxis
                  yAxisId="servers"
                  orientation="right"
                  stroke="#e8be6b"
                  fontSize={12}
                  width={56}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  itemStyle={TOOLTIP_ITEM_STYLE}
                  labelStyle={TOOLTIP_LABEL_STYLE}
                  labelFormatter={(label: number) => formatHistoryTooltipTime(label)}
                  formatter={(value: number, name: string) => [value.toLocaleString(), name]}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area
                  yAxisId="players"
                  type="monotone"
                  dataKey="totalPlayers"
                  name="在线玩家"
                  stroke="#9ee6a1"
                  strokeWidth={2}
                  fill="url(#dstPlayersGradient)"
                  dot={false}
                  activeDot={{ r: 4 }}
                />
                <Line
                  yAxisId="servers"
                  type="monotone"
                  dataKey="totalServers"
                  name="在线房间"
                  stroke="#e8be6b"
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Main Charts Grid */}
      <section className="dst-charts-grid">
        {/* Region Distribution */}
        <div className="dst-panel dst-chart-card">
          <h3 className="dst-chart-title">各大区域房间数与在线人数</h3>
          <div style={{ width: '100%', height: 270 }}>
            <ResponsiveContainer>
              <BarChart data={stats.byRegion} margin={{ top: 10, right: 16, left: 0, bottom: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#3c2b1b" />
                <XAxis dataKey="label" stroke="#b69f7d" fontSize={12} />
                <YAxis stroke="#b69f7d" fontSize={12} />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  itemStyle={TOOLTIP_ITEM_STYLE}
                  labelStyle={TOOLTIP_LABEL_STYLE}
                  cursor={BAR_CURSOR}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="servers" name="房间数" fill="#e8be6b" radius={[4, 4, 0, 0]} />
                <Bar dataKey="players" name="在线人数" fill="#eb7d2b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Season Distribution */}
        <div className="dst-panel dst-chart-card">
          <h3 className="dst-chart-title">全球季节分布</h3>
          <div style={{ width: '100%', height: 270 }}>
            <ResponsiveContainer>
              <PieChart margin={{ top: 6, right: 8, bottom: 6, left: 24 }}>
                <Pie
                  data={stats.bySeason}
                  dataKey="servers"
                  nameKey="label"
                  cx="46%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={82}
                  paddingAngle={2}
                  minAngle={3}
                  animationDuration={350}
                  label={({ label, percent }) =>
                    percent >= 0.04 ? `${label} ${(percent * 100).toFixed(0)}%` : ''
                  }
                  labelLine={(props: {
                    percent?: number;
                    points?: Array<{ x: number; y: number }>;
                    stroke?: string;
                  }) => {
                    if (!props.percent || props.percent < 0.04 || !props.points || props.points.length < 2) {
                      return <g />;
                    }
                    const [p1, p2] = props.points;
                    return (
                      <line
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke={props.stroke || '#c5964b'}
                        strokeWidth={1}
                      />
                    );
                  }}
                >
                  {stats.bySeason.map((entry) => (
                    <Cell
                      key={entry.key}
                      fill={SEASON_COLORS[entry.key] ?? '#a8967c'}
                      stroke="#1c140d"
                      strokeWidth={2}
                    />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  itemStyle={TOOLTIP_ITEM_STYLE}
                  labelStyle={TOOLTIP_LABEL_STYLE}
                  formatter={(value: number, name: string) => [
                    `${value.toLocaleString()} 个房间 (${pct(value, stats.totalServers)})`,
                    name,
                  ]}
                />
                <Legend
                  layout="vertical"
                  verticalAlign="middle"
                  align="right"
                  wrapperStyle={{ fontSize: 12.5, lineHeight: '24px', paddingRight: 8 }}
                  formatter={(value: string) => {
                    const item = stats.bySeason.find((s) => s.label === value);
                    if (!item) return value;
                    return `${value} (${pct(item.servers, stats.totalServers)})`;
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Playstyle Intent & Platform */}
        <div className="dst-panel dst-chart-card">
          <h3 className="dst-chart-title">玩法风格分布</h3>
          <div style={{ width: '100%', height: 260 }}>
            <ResponsiveContainer>
              <BarChart
                data={stats.byIntent.slice(0, 7)}
                layout="vertical"
                margin={{ top: 6, right: 20, left: 10, bottom: 6 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#3c2b1b" />
                <XAxis type="number" stroke="#b69f7d" fontSize={12} />
                <YAxis type="category" dataKey="label" stroke="#f4e6c8" fontSize={12} width={72} />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  itemStyle={TOOLTIP_ITEM_STYLE}
                  labelStyle={TOOLTIP_LABEL_STYLE}
                  cursor={BAR_CURSOR}
                />
                <Bar dataKey="servers" name="房间数" fill="#79c979" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Population Histogram */}
        <div className="dst-panel dst-chart-card">
          <h3 className="dst-chart-title">房间在线人数区间分布</h3>
          <div style={{ width: '100%', height: 260 }}>
            <ResponsiveContainer>
              <BarChart
                data={stats.playerDistribution}
                margin={{ top: 10, right: 16, left: 0, bottom: 10 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#3c2b1b" />
                <XAxis dataKey="bucket" stroke="#b69f7d" fontSize={12} />
                <YAxis stroke="#b69f7d" fontSize={12} />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  itemStyle={TOOLTIP_ITEM_STYLE}
                  labelStyle={TOOLTIP_LABEL_STYLE}
                  cursor={BAR_CURSOR}
                />
                <Bar dataKey="servers" name="房间数" radius={[4, 4, 0, 0]}>
                  {stats.playerDistribution.map((entry, idx) => (
                    <Cell key={entry.bucket} fill={PALETTE[idx % PALETTE.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Bottom Grid: Platform + Versions + Hot Tags */}
      <section className="dst-charts-grid">
        <div className="dst-panel dst-chart-card">
          <h3 className="dst-chart-title">平台与世界层数明细</h3>
          <table className="dst-table" style={{ marginBottom: 14 }}>
            <thead>
              <tr>
                <th>游戏平台</th>
                <th>房间数</th>
                <th>在线玩家</th>
                <th>占比</th>
              </tr>
            </thead>
            <tbody>
              {stats.byPlatform.map((p) => (
                <tr key={p.key}>
                  <td style={{ fontWeight: 700 }}>{p.label}</td>
                  <td>{p.servers.toLocaleString()}</td>
                  <td style={{ color: '#9ee6a1' }}>{p.players.toLocaleString()}</td>
                  <td>{pct(p.servers, stats.totalServers)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {stats.worldLayers.map((w) => (
              <div key={w.key} className="dst-meta-card" style={{ flex: 1, minWidth: 120 }}>
                <div className="dst-meta-card-label">{w.label}</div>
                <div className="dst-meta-card-val">
                  {w.servers.toLocaleString()} ({pct(w.servers, stats.totalServers)})
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="dst-panel dst-chart-card">
          <h3 className="dst-chart-title">
            <span>热门服务器标签</span>
            <span style={{ fontSize: 12, color: '#b69f7d', fontWeight: 400 }}>
              点击标签直接检索对应房间
            </span>
          </h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
            {stats.topTags.map((t) => (
              <button
                key={t.tag}
                type="button"
                className="dst-tag-pill clickable"
                onClick={() => onClickTag(t.tag)}
              >
                {t.tag}{' '}
                <span style={{ color: '#e8be6b', fontWeight: 700, marginLeft: 3 }}>
                  {t.count}
                </span>
              </button>
            ))}
          </div>

          <h4 style={{ margin: '0 0 8px', fontSize: 13.5, color: '#e8be6b' }}>
            活跃游戏版本 TOP 5
          </h4>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {stats.byVersion.slice(0, 5).map((v) => (
              <div key={v.version} className="dst-meta-card" style={{ minWidth: 118 }}>
                <div className="dst-meta-card-label">v{v.version}</div>
                <div className="dst-meta-card-val">
                  {v.servers.toLocaleString()} 房 · {v.players.toLocaleString()} 人
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
