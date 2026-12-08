import { X } from 'lucide-react';
import type { Trip } from '../types/trip';

interface TravelLegPickerModalProps {
  trip: Trip;
  selectedLegLabel?: string;
  onSelectLeg: (legLabel: string) => void;
  onClose: () => void;
}

export function TravelLegPickerModal({
  trip,
  selectedLegLabel,
  onSelectLeg,
  onClose,
}: TravelLegPickerModalProps) {
  const orderedLocations = [
    { id: 'start', name: trip.startLocation, role: 'Start' as const },
    ...(trip.stops ?? []).map((s) => ({
      id: s.id,
      name: s.name,
      role: 'Stop' as const,
    })),
    { id: 'finish', name: trip.endLocation, role: 'Finish' as const },
  ];

  const count = orderedLocations.length;
  const svgWidth = 320;
  const stepY = 104;
  const padTop = 76;
  const padBottom = 64;
  const svgHeight = Math.max(320, padTop + padBottom + (count - 1) * stepY);
  const xPattern = [86, 232, 96, 224];

  const nodes = orderedLocations.map((loc, idx) => ({
    ...loc,
    x: xPattern[idx % xPattern.length],
    y: svgHeight - padBottom - idx * stepY,
  }));

  return (
    <div
      className="modal-backdrop travel-picker-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Pick travel path"
      onClick={onClose}
    >
      <div className="travel-picker-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="expense-sheet-header" style={{ padding: '12px 16px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700 }}>
              Pick Travel Path
            </h3>
            <p style={{ margin: '2px 0 0', fontSize: '12.5px', color: 'var(--ink-muted)' }}>
              Tap the dotted path between destinations where you spent during travel.
            </p>
          </div>
          <button
            type="button"
            className="cloud-cancel-btn"
            onClick={onClose}
            aria-label="Close travel path picker"
          >
            <X size={18} />
          </button>
        </div>

        <div className="travel-picker-scroll">
          <svg
            width={svgWidth}
            height={svgHeight}
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            xmlns="http://www.w3.org/2000/svg"
            style={{ display: 'block', margin: '0 auto' }}
          >
            {nodes.slice(0, -1).map((fromNode, idx) => {
              const toNode = nodes[idx + 1];
              const midY = (fromNode.y + toNode.y) / 2;
              const segD = `M ${fromNode.x} ${fromNode.y} C ${fromNode.x} ${midY}, ${toNode.x} ${midY}, ${toNode.x} ${toNode.y}`;
              const label = `Travel: ${fromNode.name} → ${toNode.name}`;
              const isSelected = selectedLegLabel === label;

              return (
                <g
                  key={`travel-seg-${fromNode.id}-${toNode.id}`}
                  role="button"
                  tabIndex={0}
                  aria-label={label}
                  style={{ cursor: 'pointer' }}
                  onClick={() => onSelectLeg(label)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectLeg(label);
                    }
                  }}
                >
                  {isSelected && (
                    <path
                      d={segD}
                      stroke="var(--accent)"
                      strokeWidth="9"
                      strokeLinecap="round"
                      fill="none"
                      opacity="0.28"
                    />
                  )}
                  <path
                    d={segD}
                    stroke={isSelected ? 'var(--accent)' : 'var(--route)'}
                    strokeWidth={isSelected ? 3.5 : 2.8}
                    strokeDasharray="6 6"
                    strokeLinecap="round"
                    fill="none"
                  />
                  <path d={segD} stroke="transparent" strokeWidth="36" fill="none" />
                </g>
              );
            })}

            {nodes.map((node) => {
              const labelText =
                node.name.length > 14 ? `${node.name.slice(0, 13)}…` : node.name;
              const pillW = Math.max(60, labelText.length * 7.5 + 16);

              return (
                <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
                  <path
                    d="M0 -20 C-5.8 -20 -10.5 -15.3 -10.5 -9.5 C-10.5 -2 0 4 0 4 C0 4 10.5 -2 10.5 -9.5 C10.5 -15.3 5.8 -20 0 -20 Z"
                    fill={node.role === 'Finish' ? '#3B8C52' : 'var(--accent)'}
                    stroke="var(--bg-card)"
                    strokeWidth="1.4"
                  />
                  <circle cx="0" cy="-9.5" r="3.4" fill="var(--bg-card)" />
                  <g transform={`translate(${-pillW / 2}, 9)`}>
                    <rect
                      width={pillW}
                      height="22"
                      rx="11"
                      fill="var(--bg-card)"
                      stroke="var(--border-warm)"
                      strokeWidth="1"
                    />
                    <text
                      x={pillW / 2}
                      y="15"
                      textAnchor="middle"
                      fill="var(--ink)"
                      fontSize="12"
                      fontWeight="600"
                      fontFamily="Inter, sans-serif"
                    >
                      {labelText}
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
}
