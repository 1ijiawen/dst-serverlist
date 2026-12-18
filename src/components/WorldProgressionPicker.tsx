import React from 'react';
import { ArrowLeft, RotateCcw } from 'lucide-react';
import {
  WORLD_PROGRESSION_ITEMS,
  type WorldProgressionFilterMap,
  type WorldProgressionKey,
  type WorldProgressionSetting,
} from '../../shared/worldProgression';

interface WorldProgressionPickerProps {
  value: WorldProgressionFilterMap;
  onChange: (next: WorldProgressionFilterMap) => void;
  onClose: () => void;
  matchedCount?: number;
  totalCount?: number;
}

export const WorldProgressionPicker: React.FC<WorldProgressionPickerProps> = ({
  value,
  onChange,
  onClose,
  matchedCount,
  totalCount,
}) => {
  const activeCount = Object.keys(value).length;

  const handleSet = (key: WorldProgressionKey, setting: WorldProgressionSetting) => {
    const next: WorldProgressionFilterMap = { ...value };
    if (setting === 'any') {
      delete next[key];
    } else {
      next[key] = setting;
    }
    onChange(next);
  };

  const handleReset = () => {
    onChange({});
  };

  return (
    <section className="dst-panel dst-list-panel dst-wp-panel">
      <div className="dst-wp-header">
        <div className="dst-wp-header-left">
          <div className="dst-panel-heading">
            <span>世界进度选项</span>
            {matchedCount !== undefined && totalCount !== undefined && (
              <span className="dst-count-badge">
                已设 <strong>{activeCount}</strong> 项 · 匹配{' '}
                <strong>{matchedCount.toLocaleString()}</strong> / {totalCount.toLocaleString()}
              </span>
            )}
          </div>
          <div className="dst-wp-header-actions">
            {activeCount > 0 && (
              <button
                type="button"
                className="dst-btn dst-btn-dark dst-btn-sm"
                onClick={handleReset}
                title="清空所有世界进度筛选"
              >
                <RotateCcw size={13} />
                清空
              </button>
            )}
            <button type="button" className="dst-btn dst-btn-sm" onClick={onClose}>
              <ArrowLeft size={13} />
              返回列表
            </button>
          </div>
        </div>

        {/* Iconic Klei ✗ / ✓ / ~ golden column header tab */}
        <div className="dst-wp-legend-tab" aria-hidden="true">
          <span className="dst-wp-legend-cell" title="排除（未达成）">
            <img src="/dst-assets/ui/wp/icon_cant.png" alt="排除" />
          </span>
          <span className="dst-wp-legend-cell" title="必须（已达成）">
            <img src="/dst-assets/ui/wp/icon_must.png" alt="必须" />
          </span>
          <span className="dst-wp-legend-cell" title="任意（不限）">
            <img src="/dst-assets/ui/wp/icon_any.png" alt="任意" />
          </span>
        </div>
      </div>

      <div className="dst-rows-scroll-anchor">
        <div className="dst-wp-rows">
        {WORLD_PROGRESSION_ITEMS.map((item) => {
          const setting: WorldProgressionSetting = value[item.key] ?? 'any';
          const bgSrc = `/dst-assets/ui/wp/bg_${setting}.png`;
          const iconSrc =
            setting === 'cant'
              ? `/dst-assets/ui/wp/${item.iconKey}_bw.png`
              : `/dst-assets/ui/wp/${item.iconKey}.png`;
          const stampSrc = `/dst-assets/ui/wp/icon_${setting}.png`;

          return (
            <div key={item.key} className={`dst-wp-row state-${setting}`}>
              <div className="dst-wp-icon-stack">
                <img src={bgSrc} alt="" className="dst-wp-layer-bg" />
                <img src={iconSrc} alt={item.shortLabel} className="dst-wp-layer-icon" />
                <img src="/dst-assets/ui/wp/frame.png" alt="" className="dst-wp-layer-frame" />
                <img src={stampSrc} alt="" className="dst-wp-layer-stamp" />
              </div>

              <div className="dst-wp-desc">
                <div className="dst-wp-desc-text">{item.desc[setting]}</div>
              </div>

              <div
                className="dst-wp-radios"
                role="radiogroup"
                aria-label={`${item.shortLabel}进度筛选`}
              >
                {(['cant', 'must', 'any'] as const).map((opt) => {
                  const checked = setting === opt;
                  const optLabel =
                    opt === 'cant' ? '未达成' : opt === 'must' ? '已达成' : '任意';
                  return (
                    <button
                      key={opt}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      aria-label={`${item.shortLabel}: ${optLabel}`}
                      title={`${item.shortLabel}: ${optLabel}`}
                      className={`dst-wp-radio-btn ${checked ? 'checked' : ''}`}
                      onClick={() => handleSet(item.key, opt)}
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
        </div>
      </div>
    </section>
  );
};
