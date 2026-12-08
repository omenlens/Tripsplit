import type { CurrencyCode } from '../types/trip';
import { formatMinorCurrency } from '../utils/currency';

export interface DonutSegment {
  key: string;
  memberId: string;
  label: string;
  directionLabel: string;
  amountMinor: number;
  color: string;
  textColorClass: 'lend-text-red' | 'lend-text-green' | 'settle-text-purple';
}

interface SettlementDonutChartProps {
  title: string;
  currency: CurrencyCode;
  segments: DonutSegment[];
  centerAmountText: string;
  centerSubText: string;
  centerTone: 'red' | 'green' | 'purple' | 'ink';
  emptyMessage: string;
  emptyRingPurple?: boolean;
  compact?: boolean;
  onSelectMember: (memberId: string) => void;
}

export function SettlementDonutChart({
  title,
  currency,
  segments,
  centerAmountText,
  centerSubText,
  centerTone,
  emptyMessage,
  emptyRingPurple = false,
  compact = false,
  onSelectMember,
}: SettlementDonutChartProps) {
  const totalMinor = segments.reduce((s, seg) => s + seg.amountMinor, 0);
  const size = compact ? 114 : 144;
  const strokeWidth = compact ? 15 : 18;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const toneClass =
    centerTone === 'red'
      ? 'lend-text-red'
      : centerTone === 'green'
        ? 'lend-text-green'
        : centerTone === 'purple'
          ? 'settle-text-purple'
          : '';

  let cumulativeOffset = 0;

  return (
    <article className="settle-chart-card">
      <h3 className="settle-chart-title">{title}</h3>

      <div className="settle-chart-body">
        <div
          className="settle-donut-wrap"
          style={{ width: `${size}px`, height: `${size}px` }}
        >
          <svg
            width={size}
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            role="img"
            aria-label={`${title}: ${centerAmountText} ${centerSubText}`}
          >
            {/* Base track ring */}
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={
                totalMinor === 0 && emptyRingPurple
                  ? 'var(--settle-purple)'
                  : 'var(--border-warm)'
              }
              strokeWidth={strokeWidth}
              opacity={totalMinor === 0 && emptyRingPurple ? 0.5 : 0.45}
            />

            {totalMinor > 0 &&
              segments.map((seg) => {
                const fraction = seg.amountMinor / totalMinor;
                const dashLen = Math.max(0, fraction * circumference);
                const dashOffset = -cumulativeOffset;
                cumulativeOffset += dashLen;

                return (
                  <circle
                    key={seg.key}
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={strokeWidth}
                    strokeDasharray={`${dashLen} ${circumference}`}
                    strokeDashoffset={dashOffset}
                    transform={`rotate(-90 ${size / 2} ${size / 2})`}
                    className="settle-donut-arc"
                  />
                );
              })}
          </svg>

          <div className="settle-donut-center">
            <span
              className={`settle-donut-total tabular-nums ${toneClass}`}
              style={compact ? { fontSize: '13px', lineHeight: '16px' } : undefined}
            >
              {centerAmountText}
            </span>
            <span className="settle-donut-sub">{centerSubText}</span>
          </div>
        </div>

        {segments.length === 0 ? (
          <div className="settle-empty-msg">
            <span className={emptyRingPurple ? 'settle-text-purple' : ''}>{emptyMessage}</span>
          </div>
        ) : (
          <ul className="settle-legend-list">
            {segments.map((seg) => (
              <li key={seg.key}>
                <button
                  type="button"
                  className="settle-legend-btn"
                  onClick={() => onSelectMember(seg.memberId)}
                >
                  <span
                    className="settle-legend-dot"
                    style={{ backgroundColor: seg.color }}
                    aria-hidden="true"
                  />
                  <span className="settle-legend-name">{seg.label}</span>
                  <span className={`settle-legend-dir ${seg.textColorClass}`}>
                    {seg.directionLabel}
                  </span>
                  <span className="settle-legend-amt tabular-nums">
                    {formatMinorCurrency(seg.amountMinor, currency)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </article>
  );
}
