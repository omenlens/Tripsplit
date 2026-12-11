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
  const stepX = count === 2 ? 226 : 134;
  const padX = count === 2 ? 84 : 68;
  const svgWidth = Math.max(390, padX * 2 + (count - 1) * stepX);
  const svgHeight = 176;

  // Wide winding zigzag for generous space around each pin & label
  const yPattern = [68, 120, 60, 122];
  const nodes: MapNode[] = rawList.map((item, idx) => ({
    ...item,
    x: padX + idx * stepX,
    y: idx === count - 1 && count > 2 ? 116 : yPattern[idx % yPattern.length],
  }));

  let pathD = `M ${nodes[0].x} ${nodes[0].y}`;
  const legMidpoints: Array<{ x: number; y: number; mode: TravelLegMode }> = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i];
    const b = nodes[i + 1];
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    pathD += ` C ${midX} ${a.y}, ${midX} ${b.y}, ${b.x} ${b.y}`;
    const legMode = i < (trip.stops?.length ?? 0) ? trip.stops?.[i]?.mode : trip.endMode;
    if (legMode) {
      legMidpoints.push({ x: midX, y: midY, mode: legMode });
    }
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
    <div className="route-map-wrapper">
      <div
        ref={scrollerRef}
        className="route-map-scroller"
        aria-label="Interactive route map, drag horizontally to pan"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
      >
        <svg
          width={svgWidth}
          height={svgHeight}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          xmlns="http://www.w3.org/2000/svg"
          style={{ display: 'block' }}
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

          {/* 3D Animated Transport Badges along legs that have a travel mode */}
          {legMidpoints.map((leg, idx) => (
            <TransportBadge3D
              key={`leg-mode-${idx}-${leg.mode}`}
              mode={leg.mode}
              x={leg.x}
              y={leg.y}
              idPrefix="irm-m3d"
              scale={0.88}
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
                  setSelectedNode((cur) => (cur?.id === node.id ? null : node));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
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
        <button
          type="button"
          className={`route-map-expense-toggle ${showExpenseFlashcard ? 'route-map-expense-toggle--on' : ''}`}
          onClick={toggleExpenseFlashcard}
          aria-pressed={showExpenseFlashcard}
          title="Show or hide destination spending flashcard when clicking a pin"
        >
          <Wallet size={13} />
          <span>Expenses: {showExpenseFlashcard ? 'On' : 'Off'}</span>
        </button>
      </div>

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
                    }}
                  >
                    <LegModeIcon mode={selectedNode.mode} />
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
