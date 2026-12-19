import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  RefreshCw,
  Star,
  X,
} from 'lucide-react';
import type { DstServerDetail, DstServerSummary } from '../../shared/types';
import {
  getServerVersionStatus,
  type LatestVersionInfo,
  type VersionStatus,
} from '../../shared/versionStatus';
import { WORLD_PROGRESSION_ITEMS } from '../../shared/worldProgression';
import { copyToClipboard } from '../utils/clipboard';
import {
  buildConnectCommand,
  formatGeoTooltip,
  getCharacterInfo,
  INTENT_LABELS,
  MODE_LABELS,
  PLATFORM_LABELS,
  REGION_META,
  SEASON_META,
} from '../utils/dstMeta';
import { DstText } from './DstText';
import { DstAvatar } from './DstAvatar';
import {
  getWorldgenValueTone,
  translateWorldgenKey,
  translateWorldgenValue,
  translateWorldLocation,
} from '../utils/dstWorldgenDict';

interface ServerDetailModalProps {
  server: DstServerSummary;
  isFavorite: boolean;
  latestVersions?: LatestVersionInfo | null;
  onToggleFavorite: (server: DstServerSummary) => void;
  onClose: () => void;
  onFilterByTag: (tag: string) => void;
  onToast: (msg: string) => void;
}

type DetailTab = 'overview' | 'players' | 'world';

export const ServerDetailModal: React.FC<ServerDetailModalProps> = ({
  server,
  isFavorite,
  latestVersions,
  onToggleFavorite,
  onClose,
  onFilterByTag,
  onToast,
}) => {
  const [tab, setTab] = useState<DetailTab>('overview');
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<DstServerDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchDetail = async (manual = false) => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ region: server.region });
      if (manual) qs.set('refresh', '1');
      const r = await fetch(
        `/api/servers/${encodeURIComponent(server.rowId)}?${qs.toString()}`
      );
      const json = (await r.json()) as { success: boolean; data?: DstServerDetail; error?: string };
      if (!r.ok || !json.success || !json.data) {
        throw new Error(json.error || `HTTP ${r.status}`);
      }
      setDetail(json.data);
      if (manual) {
        onToast('已刷新服务器实时详情');
      }
    } catch (err) {
      const msg = (err as Error).message || '加载详情失败';
      setError(msg);
      if (manual) {
        onToast(`刷新详情失败：${msg}`);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDetail(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [server.rowId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const active = detail ?? {
    ...server,
    description: '',
    dayData: null,
    players: [],
    modsList: [],
    worldgenRaw: '',
    worldgenDecoded: '',
    worldConfigs: [],
    detailSource: 'cdn-fallback' as const,
  };

  // Match dst.liuyh.com lexicographical (Unicode codepoint) ascending sort for tags & mods
  const sortedTags = [...active.tags].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const sortedMods = [...active.modsList].sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0
  );

  const connectCmd = buildConnectCommand(active.addr, active.port);
  const regionInfo = REGION_META[active.region];
  const seasonInfo = SEASON_META[active.season] ?? SEASON_META[''];
  const totalSeasonDays = active.dayData
    ? active.dayData.daysElapsedInSeason + active.dayData.daysLeftInSeason
    : 0;
  const fallbackVersionCheck = getServerVersionStatus(
    active.v,
    active.platformName,
    latestVersions
  );
  const versionStatus: VersionStatus =
    detail?.versionStatus && detail.versionStatus !== 'unknown'
      ? detail.versionStatus
      : fallbackVersionCheck.status;
  const latestVersion = detail?.latestVersion ?? fallbackVersionCheck.latestVersion;

  const copyText = async (text: string, label: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      onToast(`已复制${label}：${text}`);
    } else {
      onToast(`复制失败，请手动复制：${text}`);
    }
  };

  return (
    <div className="dst-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="dst-modal" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="dst-modal-header">
          <div className="dst-modal-title-wrap">
            <h2 className="dst-modal-title" title={active.name}>
              <DstText text={active.name} />
            </h2>
            <div
              style={{
                fontSize: 12,
                color: '#b69f7d',
                marginTop: 4,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                flexWrap: 'wrap',
              }}
            >
              {active.geo?.countryCode && (
                <span className={`dst-flag fi fi-${active.geo.countryCode.toLowerCase()}`} />
              )}
              <span>{formatGeoTooltip(active.geo)}</span>
              <span>·</span>
              <span>{regionInfo?.label ?? active.region}</span>
              <span>·</span>
              <span>{PLATFORM_LABELS[active.platformName] ?? active.platformName}</span>
              <span>·</span>
              <span>
                人数{' '}
                <strong style={{ color: '#e8be6b' }}>
                  {active.connected}/{active.maxconnections}
                </strong>
              </span>
            </div>
          </div>

          <div className="dst-modal-header-actions">
            <button
              type="button"
              className={`dst-btn dst-btn-sm ${isFavorite ? '' : 'dst-btn-dark'}`}
              onClick={() => onToggleFavorite(server)}
            >
              <Star size={14} fill={isFavorite ? 'currentColor' : 'none'} />
              {isFavorite ? '已收藏' : '收藏'}
            </button>
            <button
              type="button"
              className="dst-icon-btn"
              onClick={() => fetchDetail(true)}
              title="刷新该服务器详情"
              disabled={loading}
            >
              <RefreshCw size={15} className={loading ? 'dst-spin' : ''} />
            </button>
            <button type="button" className="dst-icon-btn" onClick={onClose} title="关闭 (ESC)">
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="dst-modal-tabs">
          <button
            type="button"
            className={`dst-modal-tab ${tab === 'overview' ? 'active' : ''}`}
            onClick={() => setTab('overview')}
          >
            概要
          </button>
          <button
            type="button"
            className={`dst-modal-tab ${tab === 'players' ? 'active' : ''}`}
            onClick={() => setTab('players')}
          >
            玩家 ({active.connected}/{active.maxconnections})
          </button>
          <button
            type="button"
            className={`dst-modal-tab ${tab === 'world' ? 'active' : ''}`}
            onClick={() => setTab('world')}
          >
            世界 ({1 + active.secondariesCount} 层)
          </button>
        </div>

        {/* Body */}
        <div className="dst-modal-body">
          {error && (
            <div className="dst-notice-banner" style={{ borderColor: '#d45242', color: '#ffb4a8' }}>
              <span>获取详情时出错：{error}</span>
            </div>
          )}

          {!loading && active.detailSource === 'cdn-fallback' && active.detailNotice && (
            <div className="dst-notice-banner">
              <span>{active.detailNotice}</span>
            </div>
          )}

          {/* Direct Connect Bar (Always visible on Overview, super handy!) */}
          {tab === 'overview' && (
            <>
              <div className="dst-sub-box">
                <div className="dst-sub-box-title">
                  <span>房间描述</span>
                  {loading && (
                    <span style={{ fontSize: 11.5, color: '#b69f7d', fontWeight: 500 }}>
                      正在拉取实时详情...
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 13.5, color: active.description ? '#f4e6c8' : '#8f7a5e' }}>
                  {active.description ? <DstText text={active.description} /> : '无描述'}
                </div>
              </div>

              <div className="dst-connect-box">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 11.5, color: '#b69f7d', marginBottom: 3 }}>
                    控制台直连指令（游戏内按 ~ 键 → 切换英文输入法 → Ctrl+V → 回车）
                  </div>
                  <div className="dst-connect-code">{connectCmd}</div>
                </div>
                <button
                  type="button"
                  className="dst-btn dst-btn-sm"
                  onClick={() => copyText(connectCmd, '直连指令')}
                >
                  <Copy size={13} />
                  复制指令
                </button>
              </div>

              {/* 2x4 Metadata Grid matching dst.liuyh.com */}
              <div className="dst-meta-grid">
                <div className="dst-meta-card">
                  <div className="dst-meta-card-label">游戏版本</div>
                  <div className="dst-meta-card-val dst-version-val">
                    <span>v{active.v || '未知'}</span>
                    {versionStatus === 'latest' && (
                      <span
                        className="dst-version-badge latest"
                        title={`已是 ${PLATFORM_LABELS[active.platformName] ?? active.platformName} 最新版本`}
                      >
                        最新
                      </span>
                    )}
                    {versionStatus === 'outdated' && (
                      <span
                        className="dst-version-badge outdated"
                        title={
                          latestVersion
                            ? `当前 ${PLATFORM_LABELS[active.platformName] ?? active.platformName} 最新版本为 v${latestVersion}`
                            : '低于当前最新版本'
                        }
                      >
                        旧版本
                      </span>
                    )}
                    {versionStatus === 'beta' && (
                      <span
                        className="dst-version-badge beta"
                        title={
                          latestVersion
                            ? `高于当前正式版 v${latestVersion}（测试分支）`
                            : '测试分支版本'
                        }
                      >
                        测试版
                      </span>
                    )}
                  </div>
                </div>
                <div className="dst-meta-card">
                  <div className="dst-meta-card-label">游戏模式</div>
                  <div className="dst-meta-card-val">{MODE_LABELS[active.mode] ?? active.mode}</div>
                </div>
                <div className="dst-meta-card">
                  <div className="dst-meta-card-label">当前天数</div>
                  <div className="dst-meta-card-val">
                    {active.dayData ? `第 ${active.dayData.day} 天` : loading ? '加载中...' : '未知'}
                  </div>
                </div>
                <div className="dst-meta-card">
                  <div className="dst-meta-card-label">季节与进度</div>
                  <div className="dst-meta-card-val" style={{ color: seasonInfo.color }}>
                    {seasonInfo.label}
                    {active.dayData && totalSeasonDays > 0
                      ? ` (${active.dayData.daysElapsedInSeason}/${totalSeasonDays})`
                      : ''}
                  </div>
                </div>
                <div className="dst-meta-card">
                  <div className="dst-meta-card-label">服主 Klei ID</div>
                  <div
                    className="dst-meta-card-val"
                    style={{ fontFamily: 'var(--font-mono)', fontSize: 12, cursor: 'pointer' }}
                    onClick={() => active.host && copyText(active.host, '服主 ID')}
                    title="点击复制服主 ID"
                  >
                    {active.host || '未知'}
                  </div>
                </div>
                <div className="dst-meta-card">
                  <div className="dst-meta-card-label">玩法风格</div>
                  <div className="dst-meta-card-val">
                    {INTENT_LABELS[active.intent] ?? active.intent}
                  </div>
                </div>
                <div className="dst-meta-card">
                  <div className="dst-meta-card-label">房间状态</div>
                  <div className="dst-meta-card-val">
                    {active.allownewplayers ? '允许加入' : '禁止新玩家'}
                    {active.serverpaused ? ' · 已暂停' : ''}
                    {active.password ? ' · 需密码' : ''}
                  </div>
                </div>
                <div className="dst-meta-card">
                  <div className="dst-meta-card-label">网络类型</div>
                  <div className="dst-meta-card-val">
                    {active.lanonly ? '局域网' : '位于公网'} ·{' '}
                    {active.dedicated && !active.clienthosted ? '专用服' : '自建房'}
                  </div>
                </div>
              </div>

              {/* Bottom 2-column split: Tags & Mods */}
              <div className="dst-detail-split">
                <div className="dst-sub-box">
                  <div className="dst-sub-box-title">
                    <span>服务器标签 ({active.tags.length})</span>
                    <span style={{ fontSize: 11, color: '#9c8667', fontWeight: 400 }}>
                      点击可按标签检索
                    </span>
                  </div>
                  {sortedTags.length === 0 ? (
                    <div style={{ fontSize: 12.5, color: '#8f7a5e' }}>暂无标签</div>
                  ) : (
                    <div className="dst-tags-wrap">
                      {sortedTags.map((tag, i) => (
                        <button
                          key={`${tag}-${i}`}
                          type="button"
                          className="dst-tag-pill clickable"
                          onClick={() => {
                            onFilterByTag(tag);
                            onClose();
                          }}
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="dst-sub-box">
                  <div className="dst-sub-box-title">
                    <span>
                      已加载模组 ({sortedMods.length > 0 ? sortedMods.length : active.mods ? '已开启' : '0'})
                    </span>
                    {sortedMods.length > 0 && (
                      <span style={{ fontSize: 11, color: '#9c8667', fontWeight: 400 }}>
                        点击可前往创意工坊
                      </span>
                    )}
                  </div>
                  {sortedMods.length > 0 ? (
                    <div className="dst-mod-list">
                      {sortedMods.map((mod) => (
                        <div
                          key={mod.id}
                          className="dst-mod-row"
                          title={`${mod.id}\n当前版本: ${mod.version} / 兼容版本: ${mod.compatibleVersion}`}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div className="dst-mod-name">{mod.name}</div>
                            <div style={{ fontSize: 11, color: '#9b876a' }}>
                              {mod.id} · v{mod.version || '?'}
                            </div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                            {mod.required && (
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 3,
                                  fontSize: 11,
                                  color: '#9ee6a1',
                                }}
                                title="客户端必须安装此 Mod 才能进入"
                              >
                                <CheckCircle2 size={13} />
                                必装
                              </span>
                            )}
                            {mod.workshopId && (
                              <a
                                href={`https://steamcommunity.com/sharedfiles/filedetails/?id=${mod.workshopId}`}
                                target="_blank"
                                rel="noreferrer"
                                className="dst-row-action-btn"
                                title="在 Steam 创意工坊中查看/订阅"
                              >
                                <ExternalLink size={12} />
                              </a>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ fontSize: 12.5, color: '#8f7a5e', lineHeight: 1.6 }}>
                      {!active.mods
                        ? '该服务器未启用任何 Mod（原版纯净服）。'
                        : loading
                        ? '正在拉取模组列表...'
                        : '暂未返回 Mod 列表信息。'}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {/* Players Tab */}
          {tab === 'players' && (
            <div className="dst-sub-box">
              <div className="dst-sub-box-title">
                <span>
                  当前在线玩家：{active.connected} / {active.maxconnections}
                </span>
              </div>

              {active.players.length > 0 ? (
                <div className="dst-player-list">
                  {active.players.map((p, idx) => {
                    const char = getCharacterInfo(p.prefab);
                    const isSteam64 = /^\d{17}$/.test(p.netid);
                    return (
                      <div key={`${p.netid}-${idx}`} className="dst-player-card">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                          <DstAvatar prefab={p.prefab} size={38} />
                          <div style={{ minWidth: 0 }}>
                            <div
                              style={{
                                fontWeight: 700,
                                fontSize: 14,
                                color: p.colour || '#f4e6c8',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              <DstText text={p.name} />
                            </div>
                            <div style={{ fontSize: 11.5, color: '#a89477' }}>
                              角色：{char.name}
                            </div>
                          </div>
                        </div>
                        {isSteam64 && (
                          <a
                            href={`https://steamcommunity.com/profiles/${p.netid}`}
                            target="_blank"
                            rel="noreferrer"
                            className="dst-btn dst-btn-dark dst-btn-sm"
                            title="访问 Steam 个人主页"
                          >
                            Steam
                            <ExternalLink size={12} />
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="dst-empty-state" style={{ padding: '32px 16px' }}>
                  {active.connected === 0 ? (
                    <div>当前房间内没有在线玩家 (0/{active.maxconnections})</div>
                  ) : loading ? (
                    <div>正在读取实时玩家名单...</div>
                  ) : (
                    <div>暂未获取到该房间的玩家明细（房间可能已隐藏或正在切换状态）。</div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* World Tab */}
          {tab === 'world' && (
            <>
              {active.worldProgressionMask !== null && active.worldProgressionMask !== undefined && (
                <div className="dst-sub-box">
                  <div className="dst-sub-box-title">
                    <span>世界进度里程碑</span>
                    <span style={{ fontSize: 11.5, color: '#b69f7d', fontWeight: 500 }}>
                      实时解析自服务器 WS 标签
                    </span>
                  </div>
                  <div className="dst-wp-summary-grid">
                    {WORLD_PROGRESSION_ITEMS.map((item) => {
                      const done = (active.worldProgressionMask! & (1 << item.bitIndex)) !== 0;
                      return (
                        <div
                          key={item.key}
                          className={`dst-wp-summary-item ${done ? 'is-done' : 'is-pending'}`}
                          title={done ? item.desc.must : item.desc.cant}
                        >
                          <div className="dst-wp-icon-stack small">
                            <img
                              src={`/dst-assets/ui/wp/bg_${done ? 'must' : 'cant'}.png`}
                              alt=""
                              className="dst-wp-layer-bg"
                            />
                            <img
                              src={`/dst-assets/ui/wp/${item.iconKey}${done ? '' : '_bw'}.png`}
                              alt={item.shortLabel}
                              className="dst-wp-layer-icon"
                            />
                            <img
                              src="/dst-assets/ui/wp/frame.png"
                              alt=""
                              className="dst-wp-layer-frame"
                            />
                            <img
                              src={`/dst-assets/ui/wp/icon_${done ? 'must' : 'cant'}.png`}
                              alt=""
                              className="dst-wp-layer-stamp"
                            />
                          </div>
                          <span className="dst-wp-summary-label">{item.shortLabel}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="dst-sub-box">
                <div className="dst-sub-box-title">
                  <span>世界分片列表（共 {1 + active.secondariesCount} 层世界）</span>
                </div>
                <div className="dst-table-wrap">
                  <table className="dst-table">
                    <thead>
                      <tr>
                        <th>分片角色</th>
                        <th>世界 ID</th>
                        <th>IP 地址</th>
                        <th>端口</th>
                        <th>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td style={{ color: '#e8be6b', fontWeight: 700 }}>主世界 (Master)</td>
                        <td style={{ fontFamily: 'var(--font-mono)' }}>{active.session || active.rowId}</td>
                        <td style={{ fontFamily: 'var(--font-mono)' }}>{active.addr || '—'}</td>
                        <td style={{ fontFamily: 'var(--font-mono)' }}>{active.port}</td>
                        <td>
                          <button
                            type="button"
                            className="dst-btn dst-btn-dark dst-btn-sm"
                            onClick={() =>
                              copyText(buildConnectCommand(active.addr, active.port), '主世界直连指令')
                            }
                          >
                            <Copy size={12} />
                            复制直连
                          </button>
                        </td>
                      </tr>
                      {active.secondaries.map((sec, idx) => (
                        <tr key={sec.id || idx}>
                          <td>从世界 / 洞穴 #{idx + 1}</td>
                          <td style={{ fontFamily: 'var(--font-mono)' }}>{sec.id}</td>
                          <td style={{ fontFamily: 'var(--font-mono)' }}>{sec.addr || active.addr}</td>
                          <td style={{ fontFamily: 'var(--font-mono)' }}>{sec.port}</td>
                          <td>
                            <button
                              type="button"
                              className="dst-btn dst-btn-dark dst-btn-sm"
                              onClick={() =>
                                copyText(
                                  buildConnectCommand(sec.addr || active.addr, sec.port),
                                  `从世界 #${idx + 1} 直连指令`
                                )
                              }
                            >
                              <Copy size={12} />
                              复制直连
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="dst-sub-box">
                <div className="dst-sub-box-title">
                  <div>
                    <span>世界规则解析</span>
                    <div style={{ fontSize: 11.5, color: '#9c8667', fontWeight: 400, marginTop: 2 }}>
                      自动解压服主修改的世界参数（未列出的项均为游戏默认设置）
                    </div>
                  </div>
                </div>

                {active.worldConfigs.length > 0 ? (
                  <div className="dst-world-rules-list">
                    {active.worldConfigs.map((cfg) => {
                      const entries = Object.entries(cfg.overrides);
                      return (
                        <div key={cfg.index} className="dst-world-rule-card">
                          <div className="dst-world-rule-head">
                            <strong style={{ color: '#e8be6b' }}>
                              世界 #{cfg.index} · {translateWorldLocation(cfg.location)}
                            </strong>
                            <span style={{ fontSize: 12, color: '#b69f7d' }}>
                              预设：{cfg.name}
                              {cfg.playstyle ? ` (${INTENT_LABELS[cfg.playstyle] ?? cfg.playstyle})` : ''}
                            </span>
                          </div>
                          {entries.length === 0 ? (
                            <div style={{ fontSize: 12, color: '#9c8667' }}>
                              全部采用默认世界规则，无自定义覆写项。
                            </div>
                          ) : (
                            <div className="dst-rule-pills">
                              {entries.map(([k, v]) => {
                                const tone = getWorldgenValueTone(v);
                                return (
                                  <span
                                    key={k}
                                    className={`dst-rule-pill tone-${tone}`}
                                    title={`原始字段：${k} = "${v}"`}
                                  >
                                    <span className="dst-rule-key">{translateWorldgenKey(k)}</span>
                                    <span className="dst-rule-val">
                                      {translateWorldgenValue(v, k)}
                                    </span>
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ fontSize: 12.5, color: '#8f7a5e' }}>
                    {loading
                      ? '正在解压并解析世界规则...'
                      : '该服务器未公开世界生成覆写配置（或全部使用默认规则）。'}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
