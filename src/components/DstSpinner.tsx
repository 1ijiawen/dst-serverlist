import React from 'react';
import type { SelectOption } from '../utils/dstMeta';

interface DstSpinnerProps {
  value: string;
  options: readonly SelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  compact?: boolean;
  highlightWhenNot?: string;
}

/**
 * 1:1 Authentic DST Redux spinner control using Klei's real `arrow2_left`/`arrow2_right`
 * and `spinner_background_normal` -> bright notched gold when hovered or actively filtered.
 */
export const DstSpinner: React.FC<DstSpinnerProps> = ({
  value,
  options,
  onChange,
  ariaLabel,
  compact = false,
  highlightWhenNot,
}) => {
  const idx = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );
  const current = options[idx] ?? options[0];
  const isActive = highlightWhenNot !== undefined && value !== highlightWhenNot;

  const handlePrev = () => {
    const nextIdx = (idx - 1 + options.length) % options.length;
    onChange(options[nextIdx].value);
  };

  const handleNext = () => {
    const nextIdx = (idx + 1) % options.length;
    onChange(options[nextIdx].value);
  };

  return (
    <div
      className={`dst-spinner ${compact ? 'dst-spinner-compact' : ''} ${isActive ? 'is-active' : ''}`}
    >
      <button
        type="button"
        className="dst-spinner-arrow dst-spinner-prev"
        onClick={handlePrev}
        aria-label={`上一项 ${ariaLabel ?? ''}`}
        title="上一项"
      />
      <div className="dst-spinner-center">
        <span className="dst-spinner-text">{current?.label ?? value}</span>
        <select
          className="dst-spinner-native-select"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={ariaLabel}
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
      <button
        type="button"
        className="dst-spinner-arrow dst-spinner-next"
        onClick={handleNext}
        aria-label={`下一项 ${ariaLabel ?? ''}`}
        title="下一项"
      />
    </div>
  );
};
