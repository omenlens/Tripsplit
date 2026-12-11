import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, X } from 'lucide-react';
import { tripRepository } from '../services/tripRepository';
import type { Trip } from '../types/trip';
import { CompassHalo3D, Flag3D, MapMarkers3DDefs, Pin3D, TransportBadge3D } from './MapMarkers3D';

interface VerticalNode {
  id: string;
  name: string;
  role: 'Start' | 'Stop' | 'Finish';
  stopNumber?: number;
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
  const [routeConnected, setRouteConnected] = useState(false);

  useEffect(() => {
    setRouteConnected(false);
    const timer = window.setTimeout(() => setRouteConnected(true), 1500);
    return () => window.clearTimeout(timer);
  }, [trip.id]);

  const scrollerRef = useRef<HTMLDivElement>(null);
  const preservedScrollRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Ordered bottom-to-top: Start at bottom, stops upward, Finish at top
  const orderedLocations = [
    { id: 'start', name: trip.startLocation, role: 'Start' as const },
    ...(trip.stops ?? []).map((s, idx) => ({
      id: s.id,
      name: s.name,
      role: 'Stop' as const,
      stopNumber: idx + 1,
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
            <MapMarkers3DDefs idPrefix="dest-m3d" />

            {/* Tappable animated dotted path segments between adjacent stops */}
            {nodes.slice(0, -1).map((fromNode, idx) => {
              const toNode = nodes[idx + 1];
              const midX = (fromNode.x + toNode.x) / 2;
              const midY = (fromNode.y + toNode.y) / 2;
              const segD = `M ${fromNode.x} ${fromNode.y} C ${fromNode.x} ${midY}, ${toNode.x} ${midY}, ${toNode.x} ${toNode.y}`;
              const isSelected = selectedSegment === idx;
              const segMode =
                idx < (trip.stops?.length ?? 0) ? trip.stops?.[idx]?.mode : trip.endMode;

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
                      strokeWidth="10"
                      strokeLinecap="round"
                      fill="none"
                      opacity="0.32"
                    />
                  )}
                  {/* 3D route: connects on first open, then stays continuous 3D glowing dotted path */}
                  {!routeConnected ? (
                    <>
                      <path
                        d={segD}
                        transform="translate(0, 2.5)"
                        stroke="rgba(24, 14, 6, 0.34)"
                        strokeWidth={isSelected ? 6 : 5}
                        strokeLinecap="round"
                        fill="none"
                        pathLength={100}
                        className="route-connect-draw"
                      />
                      <path
                        d={segD}
                        stroke="rgba(245, 184, 65, 0.44)"
                        strokeWidth={isSelected ? 8.5 : 7}
                        strokeLinecap="round"
                        fill="none"
                        filter="url(#dest-m3d-route-glow)"
                        pathLength={100}
                        className="route-connect-draw"
                      />
                      <path
                        d={segD}
                        stroke={isSelected ? 'var(--accent)' : 'url(#dest-m3d-route-gold)'}
                        strokeWidth={isSelected ? 3.8 : 3.2}
                        strokeLinecap="round"
                        fill="none"
                        pathLength={100}
                        className="route-connect-draw"
                      />
                    </>
                  ) : (
                    <>
                      <path
                        d={segD}
                        transform="translate(0, 2.5)"
                        stroke="rgba(24, 14, 6, 0.34)"
                        strokeWidth={isSelected ? 6 : 5}
                        strokeDasharray="7 7"
                        strokeLinecap="round"
                        fill="none"
                        className="dest-map-dash"
                      />
                      <path
                        d={segD}
                        stroke="rgba(245, 184, 65, 0.4)"
                        strokeWidth={isSelected ? 8 : 6.8}
                        strokeDasharray="7 7"
                        strokeLinecap="round"
                        fill="none"
                        filter="url(#dest-m3d-route-glow)"
                        className="dest-map-dash"
                      />
                      <path
                        d={segD}
                        stroke={isSelected ? 'var(--accent)' : 'url(#dest-m3d-route-gold)'}
                        strokeWidth={isSelected ? 3.8 : 3.1}
                        strokeDasharray="7 7"
                        strokeLinecap="round"
                        fill="none"
                        className="dest-map-dash"
                      />
                    </>
                  )}
                  {/* Generous 36px invisible touch target */}
                  <path
                    d={segD}
                    stroke="transparent"
                    strokeWidth="36"
                    fill="none"
                  />
                  {segMode && (
                    <TransportBadge3D
                      mode={segMode}
                      x={midX}
                      y={midY}
                      idPrefix="dest-m3d"
                      scale={0.95}
                    />
                  )}
                </g>
              );
            })}

            {/* 3D Pins, Start/Finish Flags, and Labels */}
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
                  {/* Compass-rose waypoint medallion + 2.5D/3D Start & Finish Flags */}
                  <CompassHalo3D x={0} y={0} scale={0.95} />
                  {node.role === 'Start' && (
                    <Flag3D variant="start" idPrefix="dest-m3d" x={12} y={0} scale={0.95} />
                  )}
                  {node.role === 'Finish' && (
                    <Flag3D variant="finish" idPrefix="dest-m3d" x={12} y={0} scale={0.98} />
                  )}

                  {/* 3D Pin with tip anchored directly at (0, 0) on the route endpoint */}
                  <g transform="translate(0, -4.5)">
                    <Pin3D
                      role={node.role}
                      stopNumber={node.stopNumber}
                      idPrefix="dest-m3d"
                      isHighlighted={isNew}
                    />
                  </g>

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
