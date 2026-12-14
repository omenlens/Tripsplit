import { useEffect, useRef, useState, type PointerEvent } from 'react';
import {
  ArrowRight,
  Bike,
  Bus,
  Car,
  Flag,
  Footprints,
  MapPin,
  Plane,
  TrainFront,
  Wallet,
  X,
} from 'lucide-react';
import { tripRepository } from '../services/tripRepository';
import type { TravelLegMode, Trip } from '../types/trip';
import { formatMinorCurrency } from '../utils/currency';
import {
  playReleaseRelaxSound,
  startStretchSound,
  stopStretchSound,
  updateStretchSound,
} from '../utils/soundEffects';
import { CompassHalo3D, Flag3D, MapMarkers3DDefs, Pin3D, TransportBadge3D } from './MapMarkers3D';

interface MapNode {
  id: string;
  name: string;
  role: 'Start' | 'Stop' | 'Finish';
  stopNumber?: number;
  mode?: TravelLegMode;
  note?: string;
  x: number;
  y: number;
}

function formatLegModePhrase(mode: TravelLegMode): string {
  switch (mode) {
    case 'car':
      return 'Car (by road)';
    case 'train':
      return 'Train (by train)';
    case 'plane':
      return 'Flight (by flight)';
    case 'bus':
      return 'Bus (by bus)';
    case 'two-wheeler':
      return 'Two-wheeler (by two-wheeler)';
    case 'walking':
      return 'Walking (on foot)';
  }
}

function LegModeIcon({ mode }: { mode?: TravelLegMode }) {
  switch (mode) {
    case 'bus':
      return <Bus size={15} />;
    case 'train':
      return <TrainFront size={15} />;
    case 'plane':
      return <Plane size={15} />;
    case 'two-wheeler':
      return <Bike size={15} />;
    case 'walking':
      return <Footprints size={15} />;
    case 'car':
    default:
      return <Car size={15} />;
  }
}

interface InteractiveRouteMapProps {
  trip: Trip;
  onOpenJourney?: () => void;
  onOpenSpending?: () => void;
}

const EXPENSE_FLASHCARD_PREF_KEY = 'tripsplit_map_expense_flashcard';

export function InteractiveRouteMap({ trip, onOpenJourney, onOpenSpending }: InteractiveRouteMapProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ active: boolean; startX: number; scrollLeft: number; moved: boolean }>({
    active: false,
    startX: 0,
    scrollLeft: 0,
    moved: false,
  });

  const [selectedNode, setSelectedNode] = useState<MapNode | null>(null);
  const [selectedLeg, setSelectedLeg] = useState<{ from: string; to: string; mode: TravelLegMode } | null>(null);
  const [showExpenseTooltip, setShowExpenseTooltip] = useState(false);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const [showExpenseFlashcard, setShowExpenseFlashcard] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(EXPENSE_FLASHCARD_PREF_KEY);
      return saved !== 'false';
    } catch {
      return true;
    }
  });
  const prevStopIdsRef = useRef<string[]>((trip.stops ?? []).map((s) => s.id));

  function toggleExpenseFlashcard() {
    setShowExpenseFlashcard((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(EXPENSE_FLASHCARD_PREF_KEY, String(next));
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  }
  const [newlyAddedId, setNewlyAddedId] = useState<string | null>(null);
  const [routeConnected, setRouteConnected] = useState(false);

  // Elastic route-path stretching state (pulls route anywhere, even outside map box, & reverses on release)
  const svgRef = useRef<SVGSVGElement>(null);
  const [stretchState, setStretchState] = useState<{
    segIdx: number;
    dx: number;
    dy: number;
    active: boolean;
  } | null>(null);
  const stretchStartRef = useRef<{ x: number; y: number } | null>(null);
  const stretchTrailRef = useRef<Array<{ dx: number; dy: number }>>([]);
  const reverseRafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (reverseRafRef.current !== null) {
        window.cancelAnimationFrame(reverseRafRef.current);
      }
      stopStretchSound();
    };
  }, []);

  useEffect(() => {
    setRouteConnected(false);
    const timer = window.setTimeout(() => setRouteConnected(true), 1500);
    return () => window.clearTimeout(timer);
  }, [trip.id]);

  useEffect(() => {
    const currentIds = (trip.stops ?? []).map((s) => s.id);
    const added = currentIds.find((id) => !prevStopIdsRef.current.includes(id));
    if (added) {
      setNewlyAddedId(added);
      const t = window.setTimeout(() => setNewlyAddedId(null), 1800);
      prevStopIdsRef.current = currentIds;
      return () => window.clearTimeout(t);
    }
    prevStopIdsRef.current = currentIds;
  }, [trip.stops]);

  const rawList: Array<{
    id: string;
    name: string;
    role: 'Start' | 'Stop' | 'Finish';
    stopNumber?: number;
    mode?: TravelLegMode;
    note?: string;
  }> = [
    { id: 'start', name: trip.startLocation, role: 'Start', note: 'Trip starting point' },
    ...(trip.stops ?? []).map((s, idx) => ({
      id: s.id,
      name: s.name,
      role: 'Stop' as const,
      stopNumber: idx + 1,
      mode: s.mode,
      note: s.note,
    })),
    { id: 'finish', name: trip.endLocation, role: 'Finish', note: 'Final destination' },
  ];

  const count = rawList.length;
  const stepX = count === 2 ? 194 : 134;
  const padX = count === 2 ? 66 : 68;
  const svgWidth = Math.max(336, padX * 2 + (count - 1) * stepX);
  const svgHeight = 176;

  // Wide winding zigzag for generous space around each pin & label
  const yPattern = [68, 120, 60, 122];
  const nodes: MapNode[] = rawList.map((item, idx) => ({
    ...item,
    x: padX + idx * stepX,
    y: idx === count - 1 && count > 2 ? 116 : yPattern[idx % yPattern.length],
  }));

  let pathD = `M ${nodes[0].x} ${nodes[0].y}`;
  const legSegments: Array<{ i: number; d: string }> = [];
  const legMidpoints: Array<{ x: number; y: number; mode: TravelLegMode; from: string; to: string }> = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i];
    const b = nodes[i + 1];
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    let segCmd: string;
    let badgeX = midX;
    let badgeY = midY;

    if (stretchState && stretchState.segIdx === i) {
      const pullX = midX + stretchState.dx;
      const pullY = midY + stretchState.dy;
      // Quadratic Bezier pulled to control point so curve peak reaches near (pullX, pullY)
      const qx = 2 * pullX - midX;
      const qy = 2 * pullY - midY;
      segCmd = `Q ${qx} ${qy}, ${b.x} ${b.y}`;
      badgeX = pullX;
      badgeY = pullY;
    } else {
      segCmd = `C ${midX} ${a.y}, ${midX} ${b.y}, ${b.x} ${b.y}`;
    }

    pathD += ` ${segCmd}`;
    legSegments.push({ i, d: `M ${a.x} ${a.y} ${segCmd}` });

    const legMode = i < (trip.stops?.length ?? 0) ? trip.stops?.[i]?.mode : trip.endMode;
    if (legMode) {
      legMidpoints.push({ x: badgeX, y: badgeY, mode: legMode, from: a.name, to: b.name });
    }
  }

  function clientToSvgPoint(clientX: number, clientY: number): { x: number; y: number } {
    const svg = svgRef.current;
    if (!svg) return { x: clientX, y: clientY };
    const ctm = svg.getScreenCTM();
    if (!ctm) {
      const rect = svg.getBoundingClientRect();
      return { x: clientX - rect.left, y: clientY - rect.top };
    }
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const transformed = pt.matrixTransform(ctm.inverse());
    return { x: transformed.x, y: transformed.y };
  }

  function handleLegStretchStart(segIdx: number, e: PointerEvent<SVGPathElement>) {
    e.stopPropagation();
    if (reverseRafRef.current !== null) {
      window.cancelAnimationFrame(reverseRafRef.current);
      reverseRafRef.current = null;
    }
    dragRef.current.active = false;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if unsupported
    }
    const pt = clientToSvgPoint(e.clientX, e.clientY);
    stretchStartRef.current = pt;
    stretchTrailRef.current = [{ dx: 0, dy: 0 }];
    setStretchState({ segIdx, dx: 0, dy: 0, active: true });
    startStretchSound();
  }

  function handleLegStretchMove(segIdx: number, e: PointerEvent<SVGPathElement>) {
    if (!stretchStartRef.current) return;
    e.stopPropagation();
    const pt = clientToSvgPoint(e.clientX, e.clientY);
    const dx = pt.x - stretchStartRef.current.x;
    const dy = pt.y - stretchStartRef.current.y;
    const trail = stretchTrailRef.current;
    const last = trail[trail.length - 1];
    if (!last || Math.hypot(dx - last.dx, dy - last.dy) >= 2.5) {
      trail.push({ dx, dy });
    }
    setStretchState({ segIdx, dx, dy, active: true });
    updateStretchSound(Math.hypot(dx, dy));
  }

  function handleLegStretchEnd(segIdx: number, e: PointerEvent<SVGPathElement>) {
    if (!stretchStartRef.current) return;
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    stretchStartRef.current = null;

    const trail = stretchTrailRef.current;
    const last = trail[trail.length - 1] ?? { dx: 0, dy: 0 };
    const maxDist = trail.reduce((m, p) => Math.max(m, Math.hypot(p.dx, p.dy)), 0);

    if (trail.length <= 1 && maxDist < 3) {
      stopStretchSound();
      setStretchState(null);
      return;
    }

    const durationMs = Math.max(380, Math.min(780, 340 + maxDist * 1.4));
    playReleaseRelaxSound(durationMs, Math.hypot(last.dx, last.dy));

    const startTime = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      // Smooth reverse along the recorded drag path back to (0, 0)
      const revPos = (1 - t) * (trail.length - 1);
      const lo = Math.floor(revPos);
      const hi = Math.min(trail.length - 1, lo + 1);
      const frac = revPos - lo;
      const p0 = trail[lo];
      const p1 = trail[hi];
      const dx = p0.dx + (p1.dx - p0.dx) * frac;
      const dy = p0.dy + (p1.dy - p0.dy) * frac;

      if (t < 1) {
        setStretchState({ segIdx, dx, dy, active: false });
        reverseRafRef.current = window.requestAnimationFrame(step);
      } else {
        reverseRafRef.current = null;
        setStretchState(null);
      }
    };
    reverseRafRef.current = window.requestAnimationFrame(step);
  }

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    const el = scrollerRef.current;
    if (!el) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      scrollLeft: el.scrollLeft,
      moved: false,
    };
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    const el = scrollerRef.current;
    if (!el || !dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    if (Math.abs(dx) > 4) {
      dragRef.current.moved = true;
    }
    el.scrollLeft = dragRef.current.scrollLeft - dx;
  }

  function handlePointerUp() {
    dragRef.current.active = false;
  }

  return (
    <div className={`route-map-wrapper ${stretchState ? 'route-map-wrapper--stretching' : ''}`}>
      <div
        ref={scrollerRef}
        className={`route-map-scroller ${stretchState ? 'route-map-scroller--stretching' : ''}`}
        aria-label="Interactive route map, drag horizontally to pan or pull any route line to stretch"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
      >
        <svg
          ref={svgRef}
          width={svgWidth}
          height={svgHeight}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          xmlns="http://www.w3.org/2000/svg"
          style={{ display: 'block', overflow: 'visible' }}
        >
          {/* Muted terrain washes & faint contour lines */}
          <MapMarkers3DDefs idPrefix="irm-m3d" />
          <ellipse cx={svgWidth * 0.25} cy="128" rx="110" ry="36" fill="var(--route)" opacity="0.06" />
          <ellipse cx={svgWidth * 0.72} cy="64" rx="120" ry="38" fill="var(--accent)" opacity="0.05" />
          <path
            d={`M0 28 Q ${svgWidth * 0.28} 10, ${svgWidth * 0.55} 34 T ${svgWidth} 20`}
            stroke="var(--border-warm)"
            strokeWidth="1"
            fill="none"
            opacity="0.65"
          />
          <path
            d={`M0 144 Q ${svgWidth * 0.35} 162, ${svgWidth * 0.7} 138 T ${svgWidth} 154`}
            stroke="var(--border-warm)"
            strokeWidth="1"
            fill="none"
            opacity="0.65"
          />

          {/* Small travel-journal landscape details */}
          <g transform={`translate(${nodes[0].x - 24}, ${nodes[0].y - 50})`} opacity="0.72">
            <rect x="6" y="10" width="28" height="20" rx="3" fill="var(--border-warm)" />
            <path d="M15 30 L15 18 Q20 13 25 18 L25 30 Z" fill="var(--bg-parchment)" />
            <circle cx="4" cy="24" r="5" fill="var(--route)" opacity="0.65" />
          </g>
          <g
            transform={`translate(${nodes[count - 1].x - 28}, ${nodes[count - 1].y + 18})`}
            opacity="0.72"
          >
            <ellipse cx="28" cy="18" rx="24" ry="6" fill="var(--route)" opacity="0.22" />
            <rect x="8" y="6" width="40" height="10" rx="2" fill="var(--border-warm)" />
            <path d="M20 6 Q28 -4 36 6 Z" fill="var(--border-warm)" />
          </g>

          {/* 3D Golden Glowing Route: connects progressively on first open, then flows continuously */}
          {!routeConnected ? (
            <>
              <path
                d={pathD}
                transform="translate(0, 2.5)"
                stroke="rgba(24, 14, 6, 0.34)"
                strokeWidth="6"
                strokeLinecap="round"
                fill="none"
                pathLength={100}
                className="route-connect-draw"
              />
              <path
                d={pathD}
                stroke="rgba(245, 184, 65, 0.42)"
                strokeWidth="7.5"
                strokeLinecap="round"
                fill="none"
                filter="url(#irm-m3d-route-glow)"
                pathLength={100}
                className="route-connect-draw"
              />
              <path
                d={pathD}
                stroke="url(#irm-m3d-route-gold)"
                strokeWidth="3.4"
                strokeLinecap="round"
                fill="none"
                pathLength={100}
                className="route-connect-draw"
              />
            </>
          ) : (
            <>
              <path
                d={pathD}
                transform="translate(0, 2.5)"
                className="route-map-dash"
                stroke="rgba(24, 14, 6, 0.34)"
                strokeWidth="5.4"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d={pathD}
                className="route-map-dash"
                stroke="rgba(245, 184, 65, 0.38)"
                strokeWidth="7"
                strokeLinecap="round"
                fill="none"
                filter="url(#irm-m3d-route-glow)"
              />
              <path
                d={pathD}
                className="route-map-dash"
                stroke="url(#irm-m3d-route-gold)"
                strokeWidth="3.2"
                strokeLinecap="round"
                fill="none"
              />
            </>
          )}

          {/* Elastic stretch hit targets on each route leg */}
          {legSegments.map(({ i, d }) => (
            <path
              key={`stretch-hit-${i}`}
              d={d}
              stroke="transparent"
              strokeWidth="28"
              strokeLinecap="round"
              fill="none"
              style={{
                cursor: stretchState?.segIdx === i && stretchState.active ? 'grabbing' : 'grab',
                touchAction: 'none',
              }}
              onPointerDown={(e) => handleLegStretchStart(i, e)}
              onPointerMove={(e) => handleLegStretchMove(i, e)}
              onPointerUp={(e) => handleLegStretchEnd(i, e)}
              onPointerCancel={(e) => handleLegStretchEnd(i, e)}
            />
          ))}

          {/* Glowing elastic pull handle when stretching */}
          {stretchState && nodes[stretchState.segIdx] && nodes[stretchState.segIdx + 1] && (() => {
            const a = nodes[stretchState.segIdx];
            const b = nodes[stretchState.segIdx + 1];
            const hx = (a.x + b.x) / 2 + stretchState.dx;
            const hy = (a.y + b.y) / 2 + stretchState.dy;
            return (
              <g pointerEvents="none">
                <circle cx={hx} cy={hy} r="13" fill="rgba(245, 184, 65, 0.34)" />
                <circle cx={hx} cy={hy} r="6.5" fill="#FFFBEB" stroke="#B94D23" strokeWidth="2.4" />
              </g>
            );
          })()}

          {/* 3D Animated Transport Badges along legs that have a travel mode */}
          {legMidpoints.map((leg, idx) => (
            <TransportBadge3D
              key={`leg-mode-${idx}-${leg.mode}`}
              mode={leg.mode}
              x={leg.x}
              y={leg.y}
              idPrefix="irm-m3d"
              scale={0.88}
              ariaLabel={`${leg.from} to ${leg.to}: ${formatLegModePhrase(leg.mode)}`}
              onClick={() => {
                setSelectedNode(null);
                setSelectedLeg({ from: leg.from, to: leg.to, mode: leg.mode });
              }}
            />
          ))}

          {/* Unified Pins: Blue Start, Numbered Amber Stops, Teal Finish with Flag */}
          {nodes.map((node) => {
            const isSelected = selectedNode?.id === node.id;
            const isNewlyAdded = node.id === newlyAddedId;
            const labelText =
              node.name.length > 14 ? `${node.name.slice(0, 13)}…` : node.name;
            const displayLabel = node.role === 'Start' ? `Start · ${labelText}` : labelText;
            const pillWidth = Math.max(62, displayLabel.length * 7.3 + 18);

            const pinFill =
              node.role === 'Start'
                ? '#2563EB'
                : node.role === 'Finish'
                  ? '#0D9488'
                  : '#D97706';

            return (
              <g
                key={node.id}
                transform={`translate(${node.x}, ${node.y})`}
                role="button"
                tabIndex={0}
                aria-label={`${node.role}: ${node.name}`}
                className={isNewlyAdded ? 'dest-pin-new' : undefined}
                style={{ cursor: 'pointer' }}
                onClick={() => {
                  if (dragRef.current.moved) return;
                  setSelectedLeg(null);
                  setSelectedNode((cur) => (cur?.id === node.id ? null : node));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedLeg(null);
                    setSelectedNode((cur) => (cur?.id === node.id ? null : node));
                  }
                }}
              >
                <circle cx="0" cy="-6" r="22" fill="transparent" />
                <CompassHalo3D x={0} y={0} scale={0.92} />

                {/* 2.5D/3D Start & Finish Flags aligned at route endpoints */}
                {node.role === 'Start' && (
                  <Flag3D variant="start" idPrefix="irm-m3d" x={11} y={0} scale={0.86} />
                )}
                {node.role === 'Finish' && (
                  <Flag3D variant="finish" idPrefix="irm-m3d" x={11} y={0} scale={0.9} />
                )}

                <g transform="translate(0, -4.5)">
                  <Pin3D
                    role={node.role}
                    stopNumber={node.stopNumber}
                    idPrefix="irm-m3d"
                    isSelected={isSelected}
                    isHighlighted={isNewlyAdded}
                  />
                </g>

                {/* Solid Label Backing */}
                <g transform={`translate(${-pillWidth / 2}, 9)`}>
                  <rect
                    width={pillWidth}
                    height="22"
                    rx="11"
                    fill="var(--bg-card)"
                    stroke={isSelected || isNewlyAdded ? pinFill : 'var(--border-warm)'}
                    strokeWidth={isSelected || isNewlyAdded ? '1.6' : '1'}
                  />
                  <text
                    x={pillWidth / 2}
                    y="15"
                    textAnchor="middle"
                    fill="var(--ink)"
                    fontSize="11.5"
                    fontWeight="600"
                    fontFamily="Inter, sans-serif"
                  >
                    {displayLabel}
                  </text>
                </g>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="route-map-footer-row">
        {onOpenJourney && (
          <button
            type="button"
            className="route-map-footer"
            onClick={onOpenJourney}
            aria-label="Open Journey"
            style={{ flex: 1 }}
          >
            <span>Open Journey</span>
            <ArrowRight size={16} />
          </button>
        )}
        <div style={{ position: 'relative' }}>
          {showExpenseTooltip && (
            <div className="expense-toggle-tooltip" role="tooltip">
              Turns on or off the destination spending flashcard when you tap a map pin.
            </div>
          )}
          <button
            type="button"
            className={`route-map-expense-toggle ${showExpenseFlashcard ? 'route-map-expense-toggle--on' : ''}`}
            onMouseEnter={() => setShowExpenseTooltip(true)}
            onMouseLeave={() => {
              setShowExpenseTooltip(false);
              if (longPressTimerRef.current !== null) {
                window.clearTimeout(longPressTimerRef.current);
                longPressTimerRef.current = null;
              }
            }}
            onPointerDown={() => {
              longPressTriggeredRef.current = false;
              longPressTimerRef.current = window.setTimeout(() => {
                longPressTriggeredRef.current = true;
                setShowExpenseTooltip(true);
              }, 450);
            }}
            onPointerUp={() => {
              if (longPressTimerRef.current !== null) {
                window.clearTimeout(longPressTimerRef.current);
                longPressTimerRef.current = null;
              }
            }}
            onPointerCancel={() => {
              if (longPressTimerRef.current !== null) {
                window.clearTimeout(longPressTimerRef.current);
                longPressTimerRef.current = null;
              }
              setShowExpenseTooltip(false);
            }}
            onClick={() => {
              if (longPressTriggeredRef.current) {
                longPressTriggeredRef.current = false;
                return;
              }
              toggleExpenseFlashcard();
            }}
            aria-pressed={showExpenseFlashcard}
            title="Turns on or off the destination spending flashcard when you tap a map pin"
          >
            <Wallet size={13} />
            <span>Expenses: {showExpenseFlashcard ? 'On' : 'Off'}</span>
          </button>
        </div>
      </div>

      {selectedLeg && (
        <div className="stop-detail-bar" role="status">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            <span style={{ display: 'inline-flex', color: 'var(--route)' }}>
              <LegModeIcon mode={selectedLeg.mode} />
            </span>
            <span style={{ fontWeight: 700 }}>
              {selectedLeg.from} → {selectedLeg.to}
            </span>
            <span style={{ color: 'var(--ink-muted)', fontWeight: 600 }}>
              · {formatLegModePhrase(selectedLeg.mode)}
            </span>
          </div>
          <button
            type="button"
            aria-label="Close transport mode details"
            onClick={() => setSelectedLeg(null)}
            style={{ padding: '4px', color: 'var(--ink-muted)' }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      {selectedNode && (() => {
        const viewerId = tripRepository.getCurrentViewerId();
        const groupExpenses = tripRepository.getGroupExpenses(trip.id);
        const personalExpenses = tripRepository.getPersonalExpenses(trip.id, viewerId);
        const targetLower = selectedNode.name.trim().toLowerCase();

        const matchesNode = (e: { stopName?: string; title: string; note?: string }) => {
          if (!targetLower) return false;
          if (e.stopName && e.stopName.trim().toLowerCase() === targetLower) return true;
          return (
            e.title.toLowerCase().includes(targetLower) ||
            (e.note ? e.note.toLowerCase().includes(targetLower) : false)
          );
        };

        const placeGroupMinor = groupExpenses
          .filter(matchesNode)
          .reduce((sum, e) => sum + e.amountMinor, 0);
        const placePersonalMinor = personalExpenses
          .filter(matchesNode)
          .reduce((sum, e) => sum + e.amountMinor, 0);
        const totalGroupMinor = groupExpenses.reduce((sum, e) => sum + e.amountMinor, 0);
        const totalPersonalMinor = personalExpenses.reduce((sum, e) => sum + e.amountMinor, 0);

        return (
          <div className="stop-detail-bar stop-detail-bar--rich" role="status">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                {selectedNode.role === 'Finish' ? (
                  <Flag size={15} color="#0D9488" />
                ) : (
                  <MapPin
                    size={15}
                    color={selectedNode.role === 'Start' ? '#2563EB' : '#D97706'}
                  />
                )}
                <span style={{ fontWeight: 700 }}>{selectedNode.name}</span>
                <span style={{ color: 'var(--ink-muted)' }}>· {selectedNode.role}</span>
                {selectedNode.mode && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      color: 'var(--route)',
                      fontSize: '12.5px',
                      fontWeight: 600,
                    }}
                  >
                    <LegModeIcon mode={selectedNode.mode} />
                    <span>{formatLegModePhrase(selectedNode.mode)}</span>
                  </span>
                )}
              </div>
              <button
                type="button"
                aria-label="Close stop details"
                onClick={() => setSelectedNode(null)}
                style={{ padding: '4px', color: 'var(--ink-muted)' }}
              >
                <X size={15} />
              </button>
            </div>

            {selectedNode.note && (
              <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                {selectedNode.note}
              </div>
            )}

            {showExpenseFlashcard && (
              <div className="map-expense-flashcard">
                <div className="map-expense-stat">
                  <span className="map-expense-label">Group spent here</span>
                  <strong className="map-expense-value">
                    {formatMinorCurrency(placeGroupMinor, trip.baseCurrency)}
                  </strong>
                  <span className="map-expense-sub">
                    Trip total: {formatMinorCurrency(totalGroupMinor, trip.baseCurrency)}
                  </span>
                </div>
                <div className="map-expense-stat">
                  <span className="map-expense-label">Your individual</span>
                  <strong className="map-expense-value">
                    {formatMinorCurrency(placePersonalMinor, trip.baseCurrency)}
                  </strong>
                  <span className="map-expense-sub">
                    Trip total: {formatMinorCurrency(totalPersonalMinor, trip.baseCurrency)}
                  </span>
                </div>
                {onOpenSpending && (
                  <button
                    type="button"
                    className="map-expense-open-btn"
                    onClick={onOpenSpending}
                  >
                    <Wallet size={13} />
                    <span>Spending</span>
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}
