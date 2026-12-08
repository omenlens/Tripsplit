import { useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bike,
  Bus,
  Car,
  Check,
  ExternalLink,
  Flag,
  Footprints,
  LocateFixed,
  MapPin,
  Minus,
  Pencil,
  Plane,
  Plus,
  Search,
  TrainFront,
  X,
} from 'lucide-react';
import {
  buildExternalGoogleMapsUrl,
  computeLegRoute,
  hasGoogleMapsApiKey,
  loadGoogleMapsSdk,
  resolvePlaceQuery,
  searchPlaceCandidates,
  type LegRouteResult,
  type PlaceCandidate,
  type PlaceResolutionResult,
} from '../services/googleMapsService';
import { tripRepository } from '../services/tripRepository';
import type { TravelLegMode, Trip } from '../types/trip';

interface ItineraryNode {
  targetKey: 'start' | 'finish' | string;
  role: 'Start' | 'Stop' | 'Finish';
  stopNumber?: number;
  name: string;
  modeToHere?: TravelLegMode;
  note?: string;
  arrivalTime?: string;
  departureTime?: string;
  savedPlaceId?: string;
  savedLat?: number;
  savedLng?: number;
  savedAddress?: string;
}

interface ResolvedNodeState {
  node: ItineraryNode;
  resolution: PlaceResolutionResult;
}

function ModeIcon({ mode }: { mode?: TravelLegMode }) {
  switch (mode) {
    case 'bus':
      return <Bus size={14} />;
    case 'train':
      return <TrainFront size={14} />;
    case 'plane':
      return <Plane size={14} />;
    case 'two-wheeler':
      return <Bike size={14} />;
    case 'walking':
      return <Footprints size={14} />;
    case 'car':
    default:
      return <Car size={14} />;
  }
}

const TRAVEL_MODES: Array<{ value: TravelLegMode; label: string }> = [
  { value: 'car', label: 'Car' },
  { value: 'bus', label: 'Bus' },
  { value: 'train', label: 'Train' },
  { value: 'plane', label: 'Flight' },
  { value: 'two-wheeler', label: 'Two-wheeler' },
  { value: 'walking', label: 'Walking' },
];

interface JourneyScreenProps {
  trip: Trip;
  isExiting: boolean;
  onBackToTrip: () => void;
  onOpenAddDestination: () => void;
  onTripUpdated: () => void;
}

function computeStayDuration(arrival?: string, departure?: string): string | null {
  if (!arrival || !departure) return null;
  const a = new Date(arrival).getTime();
  const d = new Date(departure).getTime();
  if (Number.isNaN(a) || Number.isNaN(d) || d <= a) return null;
  const totalMins = Math.round((d - a) / 60000);
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  if (days > 0) return hours > 0 ? `${days}d ${hours}h stay` : `${days}d stay`;
  if (hours > 0) return mins > 0 ? `${hours}h ${mins}m stay` : `${hours}h stay`;
  return `${mins}m stay`;
}

export function JourneyScreen({
  trip,
  isExiting,
  onBackToTrip,
  onOpenAddDestination,
  onTripUpdated,
}: JourneyScreenProps) {
  const [sdkReady, setSdkReady] = useState(false);
  const [sdkFailed, setSdkFailed] = useState(false);
  const [isResolving, setIsResolving] = useState(true);
  const [resolvedNodes, setResolvedNodes] = useState<ResolvedNodeState[]>([]);
  const [legRoutes, setLegRoutes] = useState<Array<LegRouteResult | null>>([]);
  const [selectedPinKey, setSelectedPinKey] = useState<string | null>(null);

  // Offline interactive pan & zoom state (used when Google Maps JS SDK is unavailable)
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  // Live Google Maps refs
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const googleMapRef = useRef<any>(null);
  const mapOverlaysRef = useRef<any[]>([]);
  const hasFittedRef = useRef(false);

  // Edit Location modal state
  const [editingNode, setEditingNode] = useState<ItineraryNode | null>(null);
  const [searchDraft, setSearchDraft] = useState('');
  const [arrivalDraft, setArrivalDraft] = useState('');
  const [departureDraft, setDepartureDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [candidates, setCandidates] = useState<PlaceCandidate[]>([]);
  const [searchingPlaces, setSearchingPlaces] = useState(false);
  const [routeSaveState, setRouteSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [routeRetryFn, setRouteRetryFn] = useState<(() => Promise<void>) | null>(null);

  // Build ordered itinerary nodes
  const itineraryNodes: ItineraryNode[] = useMemo(() => {
    const stops = trip.stops ?? [];
    return [
      {
        targetKey: 'start',
        role: 'Start',
        name: trip.startLocation,
        savedPlaceId: trip.startPlaceId,
        savedLat: trip.startLat,
        savedLng: trip.startLng,
        savedAddress: trip.startFormattedAddress,
      },
      ...stops.map((s, idx) => ({
        targetKey: s.id,
        role: 'Stop' as const,
        stopNumber: idx + 1,
        name: s.name,
        modeToHere: s.mode ?? 'car',
        note: s.note,
        arrivalTime: s.arrivalTime,
        departureTime: s.departureTime,
        savedPlaceId: s.placeId,
        savedLat: s.lat,
        savedLng: s.lng,
        savedAddress: s.formattedAddress,
      })),
      {
        targetKey: 'finish',
        role: 'Finish',
        name: trip.endLocation,
        modeToHere: trip.endMode ?? 'car',
        savedPlaceId: trip.endPlaceId,
        savedLat: trip.endLat,
        savedLng: trip.endLng,
        savedAddress: trip.endFormattedAddress,
      },
    ];
  }, [trip]);

  // 1. Load Google Maps SDK if key is present
  useEffect(() => {
    let active = true;
    if (!hasGoogleMapsApiKey()) {
      setSdkReady(false);
      setSdkFailed(true);
      return;
    }
    loadGoogleMapsSdk().then((ok) => {
      if (!active) return;
      setSdkReady(ok);
      setSdkFailed(!ok);
    });
    return () => {
      active = false;
    };
  }, []);

  // 2. Resolve places & compute legs whenever itinerary or SDK readiness changes
  useEffect(() => {
    let cancelled = false;

    async function runResolution() {
      setIsResolving(true);
      const nextResolved: ResolvedNodeState[] = [];

      for (const node of itineraryNodes) {
        const res = await resolvePlaceQuery(
          node.name,
          node.savedPlaceId,
          node.savedLat,
          node.savedLng,
          node.savedAddress
        );
        if (cancelled) return;
        nextResolved.push({ node, resolution: res });
      }

      setResolvedNodes(nextResolved);

      // Compute routes only between adjacent RESOLVED nodes (never shortcut across unresolved stops)
      const nextLegs: Array<LegRouteResult | null> = [];
      for (let i = 0; i < nextResolved.length - 1; i++) {
        const from = nextResolved[i];
        const to = nextResolved[i + 1];
        if (
          from.resolution.status === 'resolved' &&
          from.resolution.bestMatch &&
          to.resolution.status === 'resolved' &&
          to.resolution.bestMatch
        ) {
          const leg = await computeLegRoute(
            from.resolution.bestMatch,
            to.resolution.bestMatch,
            to.node.modeToHere ?? 'car'
          );
          if (cancelled) return;
          nextLegs.push(leg);
        } else {
          nextLegs.push(null);
        }
      }

      setLegRoutes(nextLegs);
      setIsResolving(false);
    }

    runResolution();
    return () => {
      cancelled = true;
    };
  }, [itineraryNodes, sdkReady]);

  // 3. Render live Google Map markers & polylines when SDK is ready
  useEffect(() => {
    if (!sdkReady || !mapContainerRef.current) return;
    const g = (window as unknown as { google?: any }).google;
    if (!g?.maps) return;

    if (!googleMapRef.current) {
      googleMapRef.current = new g.maps.Map(mapContainerRef.current, {
        center: { lat: 26.9124, lng: 75.7873 },
        zoom: 6,
        disableDefaultUI: false,
        zoomControl: true,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
        gestureHandling: 'greedy',
      });
    }

    const map = googleMapRef.current;

    // Clear old overlays
    for (const ov of mapOverlaysRef.current) {
      ov.setMap(null);
    }
    mapOverlaysRef.current = [];

    const bounds = new g.maps.LatLngBounds();
    let anyPoint = false;

    for (const item of resolvedNodes) {
      if (item.resolution.status !== 'resolved' || !item.resolution.bestMatch) continue;
      const pt = item.resolution.bestMatch;
      anyPoint = true;
      bounds.extend({ lat: pt.lat, lng: pt.lng });

      const color =
        item.node.role === 'Start'
          ? '#2563EB'
          : item.node.role === 'Finish'
            ? '#0D9488'
            : '#D97706';
      const label =
        item.node.role === 'Start'
          ? 'S'
          : item.node.role === 'Finish'
            ? 'F'
            : String(item.node.stopNumber ?? '');

      const marker = new g.maps.Marker({
        position: { lat: pt.lat, lng: pt.lng },
        map,
        title: `${item.node.role}: ${item.node.name}`,
        label: { text: label, color: '#FFFFFF', fontWeight: '700', fontSize: '12px' },
        icon: {
          path: g.maps.SymbolPath.CIRCLE,
          scale: 13,
          fillColor: color,
          fillOpacity: 1,
          strokeColor: '#FFFFFF',
          strokeWeight: 2,
        },
      });

      marker.addListener('click', () => {
        setSelectedPinKey(item.node.targetKey);
      });

      mapOverlaysRef.current.push(marker);
    }

    for (const leg of legRoutes) {
      if (!leg?.polyline || leg.polyline.length < 2) continue;
      const poly = new g.maps.Polyline({
        path: leg.polyline,
        geodesic: leg.visualOnly,
        strokeColor: leg.visualOnly ? '#6B7280' : '#2563EB',
        strokeOpacity: leg.visualOnly ? 0 : 0.85,
        strokeWeight: 3.5,
        icons: leg.visualOnly
          ? [
              {
                icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.85, scale: 3 },
                offset: '0',
                repeat: '12px',
              },
            ]
          : undefined,
        map,
      });
      mapOverlaysRef.current.push(poly);
    }

    if (anyPoint && !hasFittedRef.current) {
      map.fitBounds(bounds, 44);
      hasFittedRef.current = true;
    }
  }, [sdkReady, resolvedNodes, legRoutes]);

  function fitFullRoute() {
    if (sdkReady && googleMapRef.current) {
      const g = (window as unknown as { google?: any }).google;
      const bounds = new g.maps.LatLngBounds();
      let count = 0;
      for (const r of resolvedNodes) {
        if (r.resolution.status === 'resolved' && r.resolution.bestMatch) {
          bounds.extend({
            lat: r.resolution.bestMatch.lat,
            lng: r.resolution.bestMatch.lng,
          });
          count++;
        }
      }
      if (count > 0) {
        googleMapRef.current.fitBounds(bounds, 44);
      }
      return;
    }
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }

  // Offline SVG coordinate projection
  const offlineProjected = useMemo(() => {
    const pts = resolvedNodes
      .filter((r) => r.resolution.status === 'resolved' && r.resolution.bestMatch)
      .map((r) => r.resolution.bestMatch!);

    if (pts.length === 0) return {};

    const minLat = Math.min(...pts.map((p) => p.lat));
    const maxLat = Math.max(...pts.map((p) => p.lat));
    const minLng = Math.min(...pts.map((p) => p.lng));
    const maxLng = Math.max(...pts.map((p) => p.lng));

    const latSpan = Math.max(0.5, maxLat - minLat);
    const lngSpan = Math.max(0.5, maxLng - minLng);

    const out: Record<string, { x: number; y: number }> = {};
    for (const r of resolvedNodes) {
      if (r.resolution.status === 'resolved' && r.resolution.bestMatch) {
        const p = r.resolution.bestMatch;
        const x = 48 + ((p.lng - minLng) / lngSpan) * 260;
        const y = 178 - ((p.lat - minLat) / latSpan) * 136;
        out[r.node.targetKey] = { x, y };
      }
    }
    return out;
  }, [resolvedNodes]);

  // Totals & completeness
  const totalSummary = useMemo(() => {
    let meters = 0;
    let seconds = 0;
    let allComplete = legRoutes.length > 0;
    let anyMapped = false;

    for (const leg of legRoutes) {
      if (!leg || leg.visualOnly || !leg.routed) {
        allComplete = false;
      } else {
        anyMapped = true;
        meters += leg.distanceMeters ?? 0;
        seconds += leg.durationSeconds ?? 0;
      }
    }

    const km = Math.round(meters / 1000);
    const mins = Math.round(seconds / 60);
    const h = Math.floor(mins / 60);
    const m = mins % 60;

    return {
      anyMapped,
      allComplete,
      distanceText: `${km} km`,
      durationText: h > 0 ? `${h} hr ${m} min` : `${m} min`,
    };
  }, [legRoutes]);

  const locationsToCheck = resolvedNodes.filter(
    (r) => r.resolution.status !== 'resolved'
  );

  const resolvedNames = resolvedNodes
    .filter((r) => r.resolution.status === 'resolved' && r.resolution.bestMatch)
    .map((r) => r.resolution.bestMatch!.formattedAddress);

  const selectedResolved = resolvedNodes.find(
    (r) => r.node.targetKey === selectedPinKey
  );

  async function openEditLocation(node: ItineraryNode, initialCandidates: PlaceCandidate[] = []) {
    setEditingNode(node);
    setSearchDraft(node.name);
    setArrivalDraft(node.arrivalTime ?? '');
    setDepartureDraft(node.departureTime ?? '');
    setNoteDraft(node.note ?? '');
    if (initialCandidates.length > 0) {
      setCandidates(initialCandidates);
    } else {
      setSearchingPlaces(true);
      const found = await searchPlaceCandidates(node.name);
      setCandidates(found);
      setSearchingPlaces(false);
    }
  }

  async function handlePlaceSearch(e: FormEvent) {
    e.preventDefault();
    setSearchingPlaces(true);
    const found = await searchPlaceCandidates(searchDraft);
    setCandidates(found);
    setSearchingPlaces(false);
  }

  async function runRouteSave(action: () => Promise<Trip | null>, onSuccess?: () => void) {
    setRouteSaveState('saving');
    try {
      await action();
      setRouteSaveState('saved');
      setRouteRetryFn(null);
      onSuccess?.();
      onTripUpdated();
    } catch {
      setRouteSaveState('error');
      setRouteRetryFn(() => () => runRouteSave(action, onSuccess));
    }
  }

  function handleSelectCandidate(candidate: PlaceCandidate) {
    if (!editingNode) return;
    const node = editingNode;
    void runRouteSave(
      () =>
        tripRepository.updateTripLocation(trip.id, node.targetKey, {
          name: candidate.name,
          placeId: candidate.placeId,
          formattedAddress: candidate.formattedAddress,
          lat: candidate.lat,
          lng: candidate.lng,
        }),
      () => {
        setEditingNode(null);
        setCandidates([]);
      }
    );
  }

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!dragRef.current.active) return;
    setPan({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  }

  function handlePointerUp() {
    dragRef.current.active = false;
  }

  return (
    <section
      className={`screen-panel journey-screen ${isExiting ? 'screen-panel--exit' : 'screen-panel--enter'}`}
      aria-label="Journey"
    >
      <div className="subscreen-topbar">
        <button type="button" className="back-btn" onClick={onBackToTrip}>
          <ArrowLeft size={16} />
          <span>Back</span>
        </button>

        <div style={{ display: 'flex', gap: '6px' }}>
          <a
            href={buildExternalGoogleMapsUrl(resolvedNames)}
            target="_blank"
            rel="noopener noreferrer"
            className="journey-ext-btn"
          >
            <span>Open in Google Maps</span>
            <ExternalLink size={13} />
          </a>
        </div>
      </div>

      <div className="journey-title-row">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px' }}>
          <h1 className="page-title-serif" style={{ margin: 0 }}>
            Journey
          </h1>
          {routeSaveState === 'saving' && (
            <span className="saved-status" role="status" style={{ opacity: 0.75 }}>
              Saving…
            </span>
          )}
          {routeSaveState === 'saved' && (
            <span className="saved-status" role="status">
              <Check size={13} />
              <span>Saved</span>
            </span>
          )}
          {routeSaveState === 'error' && routeRetryFn && (
            <button
              type="button"
              className="saved-status"
              style={{ border: 'none', background: 'transparent', color: 'var(--accent)', cursor: 'pointer', fontWeight: 600 }}
              onClick={() => void routeRetryFn()}
            >
              Couldn’t save · Retry
            </button>
          )}
        </div>
        <button
          type="button"
          className="journey-add-dest-btn"
          onClick={onOpenAddDestination}
        >
          <Plus size={15} />
          <span>Destination</span>
        </button>
      </div>

      {/* Compact Route Overview */}
      <div className="ledger-summary-strip" style={{ marginBottom: '10px' }}>
        {isResolving ? (
          <span>Finding locations…</span>
        ) : totalSummary.anyMapped ? (
          <>
            <span style={{ fontWeight: 600 }}>
              {totalSummary.distanceText} · {totalSummary.durationText}
            </span>
            <span style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
              {totalSummary.allComplete ? 'Full trip' : 'Mapped legs only'}
            </span>
          </>
        ) : (
          <span>Add or confirm locations to compute route</span>
        )}
      </div>

      {/* Interactive Map Container */}
      <div className="journey-map-card">
        {sdkFailed && !sdkReady && (
          <div className="journey-fallback-notice" role="status">
            <strong>Route preview</strong> · Schematic itinerary
          </div>
        )}

        {sdkReady ? (
          <div ref={mapContainerRef} className="journey-google-map" />
        ) : (
          <div
            className="journey-offline-map"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            aria-label="Interactive journey map, drag to pan"
          >
            <svg
              width="356"
              height="220"
              viewBox="0 0 356 220"
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                transformOrigin: 'center center',
                transition: dragRef.current.active ? 'none' : 'transform 160ms var(--ease-out)',
              }}
            >
              {/* Subtle map grid */}
              <g stroke="var(--border-warm)" strokeWidth="0.8" opacity="0.45">
                <line x1="0" y1="55" x2="356" y2="55" />
                <line x1="0" y1="110" x2="356" y2="110" />
                <line x1="0" y1="165" x2="356" y2="165" />
                <line x1="89" y1="0" x2="89" y2="220" />
                <line x1="178" y1="0" x2="178" y2="220" />
                <line x1="267" y1="0" x2="267" y2="220" />
              </g>

              {/* Legs between adjacent RESOLVED stops only */}
              {resolvedNodes.slice(0, -1).map((fromItem, idx) => {
                const toItem = resolvedNodes[idx + 1];
                const p1 = offlineProjected[fromItem.node.targetKey];
                const p2 = offlineProjected[toItem.node.targetKey];
                const leg = legRoutes[idx];
                if (!p1 || !p2 || !leg) return null;

                return (
                  <line
                    key={`jleg-${fromItem.node.targetKey}-${toItem.node.targetKey}`}
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    stroke={leg.visualOnly ? '#6B7280' : '#2563EB'}
                    strokeWidth="3"
                    strokeDasharray={leg.visualOnly ? '6 5' : undefined}
                    strokeLinecap="round"
                  />
                );
              })}

              {/* Pins: Start blue, Stops numbered amber, Finish teal with flag */}
              {resolvedNodes.map((item) => {
                const pt = offlineProjected[item.node.targetKey];
                if (!pt) return null;
                const fill =
                  item.node.role === 'Start'
                    ? '#2563EB'
                    : item.node.role === 'Finish'
                      ? '#0D9488'
                      : '#D97706';
                const badge =
                  item.node.role === 'Start'
                    ? 'S'
                    : item.node.role === 'Finish'
                      ? 'F'
                      : String(item.node.stopNumber ?? '');

                return (
                  <g
                    key={`jpin-${item.node.targetKey}`}
                    transform={`translate(${pt.x}, ${pt.y})`}
                    role="button"
                    tabIndex={0}
                    aria-label={`${item.node.role}: ${item.node.name}`}
                    style={{ cursor: 'pointer' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedPinKey(item.node.targetKey);
                    }}
                  >
                    <circle cx="0" cy="0" r="18" fill="transparent" />
                    {item.node.role === 'Finish' && (
                      <g transform="translate(8, -24)">
                        <line x1="0" y1="0" x2="0" y2="18" stroke="var(--ink)" strokeWidth="1.6" />
                        <path d="M1 0 L13 2.5 L11 9 L1 7 Z" fill="#0D9488" />
                      </g>
                    )}
                    <circle cx="0" cy="0" r="11" fill={fill} stroke="#FFFFFF" strokeWidth="2" />
                    <text
                      x="0"
                      y="4"
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize="10.5"
                      fontWeight="700"
                    >
                      {badge}
                    </text>
                    <text
                      x="0"
                      y="22"
                      textAnchor="middle"
                      fill="var(--ink)"
                      fontSize="10.5"
                      fontWeight="600"
                    >
                      {item.node.role === 'Start' ? `Start: ${item.node.name}` : item.node.name}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}

        {/* Map Controls: Zoom + / - and Fit full route */}
        <div className="journey-map-controls">
          <div style={{ display: 'flex', gap: '6px' }}>
            <button
              type="button"
              className="journey-ctrl-btn"
              onClick={() => {
                if (sdkReady && googleMapRef.current) {
                  googleMapRef.current.setZoom((googleMapRef.current.getZoom() ?? 6) + 1);
                } else {
                  setZoom((z) => Math.min(2.4, Number((z + 0.25).toFixed(2))));
                }
              }}
              aria-label="Zoom in"
            >
              <Plus size={15} />
            </button>
            <button
              type="button"
              className="journey-ctrl-btn"
              onClick={() => {
                if (sdkReady && googleMapRef.current) {
                  googleMapRef.current.setZoom(Math.max(2, (googleMapRef.current.getZoom() ?? 6) - 1));
                } else {
                  setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))));
                }
              }}
              aria-label="Zoom out"
            >
              <Minus size={15} />
            </button>
          </div>

          <button
            type="button"
            className="journey-fit-btn"
            onClick={fitFullRoute}
          >
            <LocateFixed size={14} />
            <span>Fit full route</span>
          </button>
        </div>

        {selectedResolved && (
          <div className="stop-detail-bar">
            <div>
              <strong>
                {selectedResolved.node.role === 'Stop'
                  ? `Stop ${selectedResolved.node.stopNumber}: `
                  : `${selectedResolved.node.role}: `}
                {selectedResolved.node.name}
              </strong>
              {selectedResolved.resolution.bestMatch?.formattedAddress && (
                <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                  {selectedResolved.resolution.bestMatch.formattedAddress}
                </div>
              )}
            </div>
            <button
              type="button"
              className="exp-action-btn"
              onClick={() => openEditLocation(selectedResolved.node)}
            >
              <Pencil size={13} />
              <span>Edit location</span>
            </button>
          </div>
        )}
      </div>

      {/* Locations to check (unresolved or ambiguous stops) */}
      {locationsToCheck.length > 0 && (
        <div style={{ marginTop: '14px' }}>
          <h2 className="settle-section-heading" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <AlertTriangle size={18} color="var(--accent)" />
            <span>Locations to check</span>
          </h2>
          <div className="expense-list">
            {locationsToCheck.map((item) => (
              <div key={`check-${item.node.targetKey}`} className="form-card" style={{ padding: '12px' }}>
                <div style={{ fontWeight: 700, fontSize: '15px' }}>
                  {item.node.role === 'Stop'
                    ? `Stop ${item.node.stopNumber}: ${item.node.name}`
                    : `${item.node.role}: ${item.node.name}`}
                </div>
                <div style={{ fontSize: '13px', color: 'var(--accent)', margin: '2px 0 8px' }}>
                  {item.resolution.status === 'ambiguous'
                    ? 'Choose the correct location'
                    : 'Can’t find this location'}
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                      item.node.name
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="exp-action-btn"
                  >
                    <ExternalLink size={13} />
                    <span>Find in Maps</span>
                  </a>
                  <button
                    type="button"
                    className="exp-action-btn"
                    onClick={() =>
                      openEditLocation(item.node, item.resolution.candidates)
                    }
                  >
                    <Pencil size={13} />
                    <span>Edit location</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Ordered Stop & Leg List */}
      <h2 className="settle-section-heading" style={{ marginTop: '16px' }}>
        Ordered itinerary
      </h2>
      <div className="journey-itinerary-list">
        {resolvedNodes.map((item, idx) => {
          const isUnresolved = item.resolution.status !== 'resolved';
          const legToNext = idx < legRoutes.length ? legRoutes[idx] : null;
          const nextItem = idx < resolvedNodes.length - 1 ? resolvedNodes[idx + 1] : null;

          const pinBadgeColor =
            item.node.role === 'Start'
              ? '#2563EB'
              : item.node.role === 'Finish'
                ? '#0D9488'
                : '#D97706';

          return (
            <div key={`itin-${item.node.targetKey}`}>
              <div className="journey-stop-card">
                <span
                  className="journey-pin-badge"
                  style={{ backgroundColor: pinBadgeColor }}
                >
                  {item.node.role === 'Start' ? (
                    'S'
                  ) : item.node.role === 'Finish' ? (
                    <Flag size={12} />
                  ) : (
                    item.node.stopNumber
                  )}
                </span>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: '15px' }}>{item.node.name}</div>
                  <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                    {item.node.role}
                    {item.resolution.bestMatch?.formattedAddress
                      ? ` · ${item.resolution.bestMatch.formattedAddress}`
                      : isUnresolved
                        ? ' · Location needs check'
                        : ''}
                  </div>
                  {(item.node.arrivalTime || item.node.departureTime || item.node.note) && (
                    <div style={{ fontSize: '11.5px', color: 'var(--route)', marginTop: '3px', fontWeight: 500 }}>
                      {item.node.arrivalTime ? `Arr: ${item.node.arrivalTime.replace('T', ' ')}` : ''}
                      {item.node.arrivalTime && item.node.departureTime ? ' · ' : ''}
                      {item.node.departureTime ? `Dep: ${item.node.departureTime.replace('T', ' ')}` : ''}
                      {(() => {
                        const dur = computeStayDuration(item.node.arrivalTime, item.node.departureTime);
                        return dur ? ` (${dur})` : '';
                      })()}
                      {item.node.note ? ` · ${item.node.note}` : ''}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  className="exp-action-btn"
                  onClick={() =>
                    openEditLocation(item.node, item.resolution.candidates)
                  }
                  aria-label={`Edit ${item.node.name}`}
                >
                  <Pencil size={13} />
                  <span>Edit</span>
                </button>
              </div>

              {nextItem && (
                <div className="journey-leg-connector">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <ModeIcon mode={nextItem.node.modeToHere} />
                    <select
                      aria-label={`Travel mode to ${nextItem.node.name}`}
                      className="journey-mode-select"
                      value={nextItem.node.modeToHere ?? 'car'}
                      onChange={(e) => {
                        const targetKey =
                          nextItem.node.targetKey === 'finish'
                            ? 'finish'
                            : nextItem.node.targetKey;
                        const mode = e.target.value as TravelLegMode;
                        void runRouteSave(() =>
                          tripRepository.updateLegTravelMode(trip.id, targetKey, mode)
                        );
                      }}
                    >
                      {TRAVEL_MODES.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {!legToNext ? (
                      <span style={{ fontSize: '12px', color: 'var(--accent)', fontWeight: 600 }}>
                        Needs location
                      </span>
                    ) : legToNext.visualOnly ? (
                      <span style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                        Visual connection only
                      </span>
                    ) : (
                      <span className="tabular-nums" style={{ fontSize: '12.5px', fontWeight: 600 }}>
                        {legToNext.distanceText} · {legToNext.durationText}
                      </span>
                    )}

                    {item.resolution.status === 'resolved' &&
                      nextItem.resolution.status === 'resolved' && (
                        <a
                          href={buildExternalGoogleMapsUrl(
                            [
                              item.resolution.bestMatch!.formattedAddress,
                              nextItem.resolution.bestMatch!.formattedAddress,
                            ],
                            nextItem.node.modeToHere
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="splitwise-link-btn"
                          style={{ fontSize: '12px' }}
                        >
                          Directions
                        </a>
                      )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Edit Location Modal */}
      {editingNode && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Edit location"
          onClick={() => setEditingNode(null)}
        >
          <div
            className="modal-sheet"
            style={{ maxWidth: '370px', maxHeight: '80vh', display: 'flex', flexDirection: 'column' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700 }}>
                Edit location ({editingNode.role})
              </h3>
              <button
                type="button"
                className="cloud-cancel-btn"
                onClick={() => setEditingNode(null)}
                aria-label="Close location editor"
              >
                <X size={18} />
              </button>
            </div>

            <form className="todo-add-form" onSubmit={handlePlaceSearch}>
              <input
                type="text"
                className="field-input"
                placeholder="Search city or place…"
                value={searchDraft}
                onChange={(e) => setSearchDraft(e.target.value)}
                aria-label="Search place"
                autoFocus
              />
              <button type="submit" className="todo-add-btn">
                <Search size={16} />
              </button>
            </form>

            <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {searchingPlaces ? (
                <p style={{ margin: '8px 0', fontSize: '13.5px', color: 'var(--ink-muted)' }}>
                  Searching places…
                </p>
              ) : candidates.length === 0 ? (
                <p style={{ margin: '8px 0', fontSize: '13.5px', color: 'var(--ink-muted)' }}>
                  No matching places found. Try searching a city name like Jaipur, Ajmer, or Udaipur.
                </p>
              ) : (
                candidates.map((cand) => (
                  <button
                    key={cand.placeId}
                    type="button"
                    className="settle-pair-row"
                    onClick={() => handleSelectCandidate(cand)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                      <MapPin size={15} color="var(--accent)" style={{ flexShrink: 0 }} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: '14px' }}>{cand.name}</div>
                        <div
                          style={{
                            fontSize: '12px',
                            color: 'var(--ink-muted)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {cand.formattedAddress}
                        </div>
                      </div>
                    </div>
                    <Check size={16} color="var(--route)" style={{ flexShrink: 0 }} />
                  </button>
                ))
              )}
            </div>
            {editingNode.role === 'Stop' && (
              <div
                style={{
                  marginTop: '12px',
                  paddingTop: '12px',
                  borderTop: '1px solid var(--border-warm)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--ink-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Stop timing &amp; notes
                </div>
                <div className="field-row-2">
                  <div className="field-group" style={{ marginBottom: 0 }}>
                    <label className="field-label" htmlFor="stop-arrival">
                      Planned arrival
                    </label>
                    <input
                      id="stop-arrival"
                      type="datetime-local"
                      className="field-input"
                      value={arrivalDraft}
                      onChange={(e) => setArrivalDraft(e.target.value)}
                    />
                  </div>
                  <div className="field-group" style={{ marginBottom: 0 }}>
                    <label className="field-label" htmlFor="stop-departure">
                      Planned departure
                    </label>
                    <input
                      id="stop-departure"
                      type="datetime-local"
                      className="field-input"
                      value={departureDraft}
                      onChange={(e) => setDepartureDraft(e.target.value)}
                    />
                  </div>
                </div>
                <div className="field-group" style={{ marginBottom: 0 }}>
                  <label className="field-label" htmlFor="stop-note">
                    Notes
                  </label>
                  <input
                    id="stop-note"
                    type="text"
                    className="field-input"
                    placeholder="e.g. Hotel check-in, local food spots…"
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  className="primary-btn"
                  style={{ marginTop: '2px' }}
                  onClick={() => {
                    const nodeKey = editingNode.targetKey;
                    void runRouteSave(
                      () =>
                        tripRepository.updateStopDetails(trip.id, nodeKey, {
                          arrivalTime: arrivalDraft,
                          departureTime: departureDraft,
                          note: noteDraft,
                        }),
                      () => setEditingNode(null)
                    );
                  }}
                >
                  Save stop details
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
