import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, X } from 'lucide-react';
import { tripRepository } from '../services/tripRepository';
import type { Trip } from '../types/trip';

interface VerticalNode {
  id: string;
  name: string;
  role: 'Start' | 'Stop' | 'Finish';
  x: number;
  y: number;
}

interface DestinationMapScreenProps {
  trip: Trip;
  isExiting: boolean;
  onBackToTrip: () => void;
  onTripUpdated: (updated: Trip) => void;
}

export function DestinationMapScreen({
  trip,
  isExiting,
  onBackToTrip,
  onTripUpdated,
}: DestinationMapScreenProps) {
  const [selectedSegment, setSelectedSegment] = useState<number | null>(null);
  const [stopDraft, setStopDraft] = useState('');
  const [showHint, setShowHint] = useState(true);
  const [isSavingStop, setIsSavingStop] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saved' | 'error'>('idle');
  const [highlightedStopId, setHighlightedStopId] = useState<string | null>(null);

  const scrollerRef = useRef<HTMLDivElement>(null);
  const preservedScrollRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Ordered bottom-to-top: Start at bottom, stops upward, Finish at top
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
  const svgWidth = 356;
  const stepY = 112;
  const padTop = 92;
  const padBottom = 78;
  const svgHeight = Math.max(440, padTop + padBottom + (count - 1) * stepY);

  // Side-to-side winding X positions
  const xPattern = [96, 252, 108, 244];
  const nodes: VerticalNode[] = orderedLocations.map((loc, idx) => ({
    ...loc,
    x: xPattern[idx % xPattern.length],
    // idx 0 (Start) is at the BOTTOM; idx count-1 (Finish) is at the TOP
    y: svgHeight - padBottom - idx * stepY,
  }));

  useEffect(() => {
    const timer = window.setTimeout(() => setShowHint(false), 4500);
    return () => window.clearTimeout(timer);
  }, []);

  // Scroll to show Start/route cleanly on initial open, or restore scroll near insertion
  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    if (preservedScrollRef.current !== null) {
      el.scrollTop = preservedScrollRef.current;
      preservedScrollRef.current = null;
    } else {
      el.scrollTop = el.scrollHeight - el.clientHeight;
    }
  }, [trip.id, count]);

  function handleSelectSegment(segIdx: number) {
    setShowHint(false);
    setSelectedSegment(segIdx);
    setStopDraft('');
    setSaveStatus('idle');
    window.setTimeout(() => inputRef.current?.focus(), 40);
  }

  async function saveStopInsertion() {
    if (selectedSegment === null || !stopDraft.trim() || isSavingStop) return;

    if (scrollerRef.current) {
      preservedScrollRef.current = scrollerRef.current.scrollTop;
    }

    setIsSavingStop(true);
    setSaveStatus('idle');
    try {
      const result = await tripRepository.insertStopAtSegment(
        trip.id,
        selectedSegment,
        stopDraft
      );
      setIsSavingStop(false);
      setSelectedSegment(null);
      setStopDraft('');
      setSaveStatus('saved');

      if (result.trip) {
        setHighlightedStopId(result.insertedStopId ?? null);
        onTripUpdated(result.trip);
        window.setTimeout(() => setHighlightedStopId(null), 1600);
      }
    } catch {
      setIsSavingStop(false);
      setSaveStatus('error');
    }
  }

  function handleInsertSubmit(e: FormEvent) {
    e.preventDefault();
    void saveStopInsertion();
  }

  // Anchor cloud editor near the selected segment midpoint
  const selectedMid =
    selectedSegment !== null && nodes[selectedSegment] && nodes[selectedSegment + 1]
      ? {
          x: (nodes[selectedSegment].x + nodes[selectedSegment + 1].x) / 2,
          y: (nodes[selectedSegment].y + nodes[selectedSegment + 1].y) / 2,
        }
      : null;

  return (
    <section
      className={`screen-panel dest-screen ${isExiting ? 'screen-panel--exit' : 'screen-panel--enter'}`}
      aria-label="Add Destination"
    >
      <div className="subscreen-topbar">
        <button type="button" className="back-btn" onClick={onBackToTrip}>
          <ArrowLeft size={16} />
          <span>Back</span>
        </button>
        <div className="dest-topright-tip">
          Click the path between destinations where you want to add a new destination
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '10px', marginBottom: '8px' }}>
        <h1 className="page-title-serif" style={{ margin: 0 }}>
          Add Destination
        </h1>
        {saveStatus === 'saved' && (
          <span className="saved-status" role="status">
            Saved
          </span>
        )}
        {saveStatus === 'error' && (
          <button
            type="button"
            className="saved-status"
            style={{ border: 'none', background: 'transparent', color: 'var(--accent)', cursor: 'pointer', fontWeight: 600 }}
            onClick={() => void saveStopInsertion()}
          >
            Couldn’t save · Retry
          </button>
        )}
      </div>

      {showHint && (
        <div className="dest-hint-banner" role="status">
          Tap a path to add a stop
        </div>
      )}

      <div ref={scrollerRef} className="dest-map-scroller">
        <div className="dest-map-canvas" style={{ width: `${svgWidth}px`, height: `${svgHeight}px` }}>
          <svg
            width={svgWidth}
            height={svgHeight}
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            xmlns="http://www.w3.org/2000/svg"
            style={{ display: 'block' }}
          >
            {/* Quiet decorative terrain contour lines */}
            <g opacity="0.32" stroke="var(--border-warm)" strokeWidth="1.2" fill="none">
              <path d={`M 18 48 Q ${svgWidth * 0.45} 22, ${svgWidth - 18} 58`} />
              <path d={`M 24 ${svgHeight * 0.36} Q ${svgWidth * 0.55} ${svgHeight * 0.31}, ${svgWidth - 20} ${svgHeight * 0.42}`} />
              <path d={`M 14 ${svgHeight * 0.68} Q ${svgWidth * 0.48} ${svgHeight * 0.74}, ${svgWidth - 16} ${svgHeight * 0.64}`} />
              <path d={`M 22 ${svgHeight - 38} Q ${svgWidth * 0.52} ${svgHeight - 58}, ${svgWidth - 22} ${svgHeight - 32}`} />
            </g>

            {/* Tappable dotted path segments between adjacent stops */}
            {nodes.slice(0, -1).map((fromNode, idx) => {
              const toNode = nodes[idx + 1];
              const midY = (fromNode.y + toNode.y) / 2;
              const segD = `M ${fromNode.x} ${fromNode.y} C ${fromNode.x} ${midY}, ${toNode.x} ${midY}, ${toNode.x} ${toNode.y}`;
              const isSelected = selectedSegment === idx;

              return (
                <g
                  key={`seg-${fromNode.id}-${toNode.id}`}
                  role="button"
                  tabIndex={0}
                  aria-label={`Add stop between ${fromNode.name} and ${toNode.name}`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => handleSelectSegment(idx)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelectSegment(idx);
                    }
                  }}
                >
                  {/* Highlight glow when selected */}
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
                  {/* Visible dotted route */}
                  <path
                    d={segD}
                    stroke={isSelected ? 'var(--accent)' : 'var(--route)'}
                    strokeWidth={isSelected ? 3.5 : 2.8}
                    strokeDasharray="6 6"
                    strokeLinecap="round"
                    fill="none"
                  />
                  {/* Generous 36px invisible touch target */}
                  <path
                    d={segD}
                    stroke="transparent"
                    strokeWidth="36"
                    fill="none"
                  />
                </g>
              );
            })}

            {/* Pins and Labels */}
            {nodes.map((node) => {
              const isNew = node.id === highlightedStopId;
              const labelText =
                node.name.length > 16 ? `${node.name.slice(0, 15)}…` : node.name;
              const pillW = Math.max(64, labelText.length * 7.8 + 18);

              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x}, ${node.y})`}
                  className={isNew ? 'dest-pin-new' : undefined}
                >
                  {isNew && (
                    <circle cx="0" cy="-10" r="18" fill="var(--accent)" opacity="0.24" />
                  )}

                  {/* Finish Flag */}
                  {node.role === 'Finish' && (
                    <g transform="translate(12, -38)">
                      <line
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="26"
                        stroke="#B88228"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                      />
                      <circle cx="0" cy="-1.5" r="2.6" fill="#F2B738" />
                      <path d="M1 0 C8 -2, 13 3, 22 1 L20 12 C12 14, 7 9, 1 11 Z" fill="#E04F33" />
                      <path d="M1 3.6 C8 1.6, 13 6.4, 21 4.4 L20.4 8 C12.5 10, 7.5 5.2, 1 7.2 Z" fill="#F2B738" />
                      <path d="M1 7.2 C7.5 5.2, 12.5 10, 20.4 8 L20 12 C12 14, 7 9, 1 11 Z" fill="#3B8C52" />
                    </g>
                  )}

                  {/* Pin */}
                  <path
                    d="M0 -22 C-6.4 -22 -11.5 -16.9 -11.5 -10.5 C-11.5 -2.5 0 4.5 0 4.5 C0 4.5 11.5 -2.5 11.5 -10.5 C11.5 -16.9 6.4 -22 0 -22 Z"
                    fill={node.role === 'Finish' ? '#3B8C52' : 'var(--accent)'}
                    stroke="var(--bg-card)"
                    strokeWidth="1.5"
                  />
                  <circle cx="0" cy="-10.5" r="3.6" fill="var(--bg-card)" />

                  {/* Label Pill */}
                  <g transform={`translate(${-pillW / 2}, 10)`}>
                    <rect
                      width={pillW}
                      height="24"
                      rx="12"
                      fill="var(--bg-card)"
                      stroke={isNew ? 'var(--accent)' : 'var(--border-warm)'}
                      strokeWidth={isNew ? '1.6' : '1'}
                    />
                    <text
                      x={pillW / 2}
                      y="16"
                      textAnchor="middle"
                      fill="var(--ink)"
                      fontSize="12.5"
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

          {/* Cloud-Shaped Stop Editor anchored near tap */}
          {selectedSegment !== null && selectedMid && (
            <form
              className="cloud-editor"
              style={{
                top: `${Math.max(16, Math.min(svgHeight - 155, selectedMid.y - 68))}px`,
              }}
              onSubmit={handleInsertSubmit}
            >
              <div className="cloud-editor-header">
                <span className="cloud-editor-title">
                  Between {nodes[selectedSegment].name} &amp; {nodes[selectedSegment + 1].name}
                </span>
                <button
                  type="button"
                  className="cloud-cancel-btn"
                  aria-label="Cancel adding destination"
                  onClick={() => setSelectedSegment(null)}
                >
                  <X size={15} />
                </button>
              </div>

              <div className="cloud-editor-row">
                <input
                  ref={inputRef}
                  type="text"
                  className="field-input"
                  placeholder="Destination name"
                  value={stopDraft}
                  onChange={(e) => setStopDraft(e.target.value)}
                  aria-label="Destination name"
                />
                <button
                  type="submit"
                  className="cloud-confirm-btn"
                  aria-label="Add destination"
                  disabled={!stopDraft.trim()}
                >
                  <Check size={20} strokeWidth={2.6} />
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
