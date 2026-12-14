import { useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent, type TouchEvent, type WheelEvent } from 'react';
import L from 'leaflet';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bike,
  Bus,
  Car,
  Check,
  ExternalLink,
  Flag,
  Footprints,
  Hand,
  LocateFixed,
  MapPin,
  Minus,
  Pencil,
  Plane,
  Plus,
  Search,
  TrainFront,
  Trash2,
  X,
} from 'lucide-react';
import { Flag3D, MapMarkers3DDefs, Pin3D } from './MapMarkers3D';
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
import { playDestinationSavedSound } from '../utils/soundEffects';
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

function buildZigZagSvgPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 12) return `M ${x1} ${y1} L ${x2} ${y2}`;
  const nx = -dy / dist;
  const ny = dx / dist;
  const segments = Math.max(4, Math.min(10, Math.round(dist / 18)));
  const amp = 5;
  let d = `M ${x1} ${y1}`;
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const sign = i % 2 === 1 ? 1 : -1;
    const px = x1 + dx * t + nx * amp * sign;
    const py = y1 + dy * t + ny * amp * sign;
    d += ` L ${px.toFixed(1)} ${py.toFixed(1)}`;
  }
  d += ` L ${x2} ${y2}`;
  return d;
}

function buildZigZagGeoPath(
  p1: { lat: number; lng: number },
  p2: { lat: number; lng: number }
): Array<{ lat: number; lng: number }> {
  const dLat = p2.lat - p1.lat;
  const dLng = p2.lng - p1.lng;
  const dist = Math.hypot(dLat, dLng);
  if (dist < 0.001) return [p1, p2];
  const nx = -dLng / dist;
  const ny = dLat / dist;
  const amp = Math.min(0.18, Math.max(0.02, dist * 0.06));
  const steps = 6;
  const pts: Array<{ lat: number; lng: number }> = [p1];
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const sign = i % 2 === 1 ? 1 : -1;
    pts.push({
      lat: p1.lat + dLat * t + nx * amp * sign,
      lng: p1.lng + dLng * t + ny * amp * sign,
    });
  }
  pts.push(p2);
  return pts;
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
  const [mapViewMode, setMapViewMode] = useState<'google' | 'schematic'>('google');
  const [isResolving, setIsResolving] = useState(true);
  const [resolvedNodes, setResolvedNodes] = useState<ResolvedNodeState[]>([]);
  const [legRoutes, setLegRoutes] = useState<Array<LegRouteResult | null>>([]);
  const [selectedPinKey, setSelectedPinKey] = useState<string | null>(null);

  // Offline interactive pan & zoom state (used when Google Maps JS SDK is unavailable)
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [handPanEnabled, setHandPanEnabled] = useState(true);
  const [isPanning, setIsPanning] = useState(false);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });
  const touchPanRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number } | null>(null);
  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    startPan: { x: number; y: number };
  } | null>(null);

  // Live Google Maps refs
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const googleMapRef = useRef<any>(null);
  const mapOverlaysRef = useRef<any[]>([]);
  const hasFittedRef = useRef(false);

  // Free-forever Leaflet + OpenStreetMap refs (used when Google Maps JS API key is absent)
  const leafletContainerRef = useRef<HTMLDivElement>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const leafletLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const hasFittedLeafletRef = useRef(false);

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
      return;
    }
    loadGoogleMapsSdk().then((ok) => {
      if (!active) return;
      setSdkReady(ok);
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
        minZoom: 2,
        maxZoom: 20,
        disableDefaultUI: false,
        zoomControl: true,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
        draggable: handPanEnabled,
        scrollwheel: true,
        disableDoubleClickZoom: false,
        gestureHandling: handPanEnabled ? 'greedy' : 'none',
      });
    } else {
      googleMapRef.current.setOptions({
        draggable: handPanEnabled,
        scrollwheel: true,
        gestureHandling: handPanEnabled ? 'greedy' : 'none',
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

    const geoByKey: Record<string, { lat: number; lng: number; resolved: boolean }> = {};
    resolvedNodes.forEach((item, idx) => {
      if (item.resolution.status === 'resolved' && item.resolution.bestMatch) {
        geoByKey[item.node.targetKey] = {
          lat: item.resolution.bestMatch.lat,
          lng: item.resolution.bestMatch.lng,
          resolved: true,
        };
      } else {
        const prev = [...resolvedNodes.slice(0, idx)]
          .reverse()
          .find((r) => r.resolution.status === 'resolved' && r.resolution.bestMatch);
        const next = resolvedNodes
          .slice(idx + 1)
          .find((r) => r.resolution.status === 'resolved' && r.resolution.bestMatch);
        if (prev?.resolution.bestMatch && next?.resolution.bestMatch) {
          geoByKey[item.node.targetKey] = {
            lat: (prev.resolution.bestMatch.lat + next.resolution.bestMatch.lat) / 2 + 0.08,
            lng: (prev.resolution.bestMatch.lng + next.resolution.bestMatch.lng) / 2,
            resolved: false,
          };
        } else if (prev?.resolution.bestMatch) {
          geoByKey[item.node.targetKey] = {
            lat: prev.resolution.bestMatch.lat + 0.15,
            lng: prev.resolution.bestMatch.lng + 0.15,
            resolved: false,
          };
        } else if (next?.resolution.bestMatch) {
          geoByKey[item.node.targetKey] = {
            lat: next.resolution.bestMatch.lat - 0.15,
            lng: next.resolution.bestMatch.lng - 0.15,
            resolved: false,
          };
        }
      }
    });

    for (const item of resolvedNodes) {
      const pt = geoByKey[item.node.targetKey];
      if (!pt) continue;
      anyPoint = true;
      bounds.extend({ lat: pt.lat, lng: pt.lng });

      const color = !pt.resolved
        ? '#6B7280'
        : item.node.role === 'Start'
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

    legRoutes.forEach((leg, idx) => {
      const fromNode = resolvedNodes[idx];
      const toNode = resolvedNodes[idx + 1];
      if (!fromNode || !toNode) return;
      const p1 = geoByKey[fromNode.node.targetKey];
      const p2 = geoByKey[toNode.node.targetKey];

      if (leg?.polyline && leg.polyline.length >= 2 && !leg.visualOnly) {
        const poly = new g.maps.Polyline({
          path: leg.polyline,
          geodesic: false,
          strokeColor: '#2563EB',
          strokeOpacity: 0.85,
          strokeWeight: 3.5,
          map,
        });
        mapOverlaysRef.current.push(poly);
      } else if (p1 && p2) {
        const poly = new g.maps.Polyline({
          path: buildZigZagGeoPath(p1, p2),
          geodesic: true,
          strokeColor: '#6B7280',
          strokeOpacity: 0,
          strokeWeight: 3.5,
          icons: [
            {
              icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.85, scale: 3 },
              offset: '0',
              repeat: '12px',
            },
          ],
          map,
        });
        mapOverlaysRef.current.push(poly);
      }
    });

    if (anyPoint && !hasFittedRef.current) {
      map.fitBounds(bounds, 44);
      hasFittedRef.current = true;
    }
  }, [sdkReady, resolvedNodes, legRoutes]);

  // Free-forever Leaflet + OpenStreetMap interactive map (when Google Maps JS API key is absent)
  useEffect(() => {
    const useLeaflet = !sdkReady && mapViewMode === 'google' && resolvedNodes.some((r) => Boolean(r.resolution.bestMatch));
    if (!useLeaflet) {
      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
        leafletLayerGroupRef.current = null;
        hasFittedLeafletRef.current = false;
      }
      return;
    }
    if (!leafletContainerRef.current) return;

    if (!leafletMapRef.current) {
      const map = L.map(leafletContainerRef.current, {
        center: [26.9124, 75.7873],
        zoom: 6,
        minZoom: 2,
        maxZoom: 19,
        zoomControl: false,
        dragging: handPanEnabled,
        touchZoom: true,
        scrollWheelZoom: true,
        doubleClickZoom: true,
        boxZoom: true,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);

      leafletLayerGroupRef.current = L.layerGroup().addTo(map);
      leafletMapRef.current = map;
    }

    const map = leafletMapRef.current;
    const layerGroup = leafletLayerGroupRef.current;
    if (!map || !layerGroup) return;

    if (handPanEnabled) {
      map.dragging.enable();
    } else {
      map.dragging.disable();
    }

    layerGroup.clearLayers();
    const bounds = L.latLngBounds([]);
    let anyPoint = false;

    const geoByKey: Record<string, { lat: number; lng: number; resolved: boolean }> = {};
    resolvedNodes.forEach((item, idx) => {
      const m = item.resolution.bestMatch;
      if (m) {
        geoByKey[item.node.targetKey] = { lat: m.lat, lng: m.lng, resolved: true };
      } else {
        const prevKey = idx > 0 ? resolvedNodes[idx - 1].node.targetKey : undefined;
        const prev = prevKey ? geoByKey[prevKey] : undefined;
        geoByKey[item.node.targetKey] = prev
          ? { lat: prev.lat + 0.5, lng: prev.lng + 0.5, resolved: false }
          : { lat: 26.9 + idx * 0.4, lng: 75.7 + idx * 0.4, resolved: false };
      }
    });

    for (const item of resolvedNodes) {
      const pt = geoByKey[item.node.targetKey];
      if (!pt) continue;
      anyPoint = true;
      bounds.extend([pt.lat, pt.lng]);

      const color = !pt.resolved
        ? '#6B7280'
        : item.node.role === 'Start'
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

      const icon = L.divIcon({
        className: 'leaflet-pin-badge-wrap',
        html: `<div style="width:26px;height:26px;border-radius:999px;background:${color};color:#fff;border:2px solid #fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:11px;box-shadow:0 3px 8px rgba(0,0,0,0.35);cursor:pointer;">${label}</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });

      const marker = L.marker([pt.lat, pt.lng], {
        icon,
        title: `${item.node.role}: ${item.node.name}`,
      });
      marker.on('click', () => {
        setSelectedPinKey(item.node.targetKey);
      });
      marker.addTo(layerGroup);
    }

    legRoutes.forEach((leg, idx) => {
      const fromNode = resolvedNodes[idx];
      const toNode = resolvedNodes[idx + 1];
      if (!fromNode || !toNode) return;
      const p1 = geoByKey[fromNode.node.targetKey];
      const p2 = geoByKey[toNode.node.targetKey];
      if (!p1 || !p2) return;

      if (leg?.polyline && leg.polyline.length >= 2 && !leg.visualOnly) {
        L.polyline(
          leg.polyline.map((c) => [c.lat, c.lng] as [number, number]),
          { color: '#2563EB', weight: 4, opacity: 0.88 }
        ).addTo(layerGroup);
      } else {
        const zig = buildZigZagGeoPath(p1, p2).map((c) => [c.lat, c.lng] as [number, number]);
        L.polyline(zig, {
          color: '#6B7280',
          weight: 3.5,
          opacity: 0.85,
          dashArray: '6 8',
        }).addTo(layerGroup);
      }
    });

    if (anyPoint && !hasFittedLeafletRef.current) {
      map.fitBounds(bounds, { padding: [36, 36] });
      hasFittedLeafletRef.current = true;
    }
  }, [sdkReady, mapViewMode, resolvedNodes, legRoutes, handPanEnabled]);

  useEffect(() => {
    return () => {
      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
      }
    };
  }, []);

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
    if (leafletMapRef.current) {
      const bounds = L.latLngBounds([]);
      let count = 0;
      for (const r of resolvedNodes) {
        if (r.resolution.status === 'resolved' && r.resolution.bestMatch) {
          bounds.extend([r.resolution.bestMatch.lat, r.resolution.bestMatch.lng]);
          count++;
        }
      }
      if (count > 0) {
        leafletMapRef.current.fitBounds(bounds, { padding: [36, 36] });
      }
      return;
    }
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }

  // Offline / Schematic SVG coordinate projection (keeps ALL stops in order even when unmapped)
  const offlineProjected = useMemo(() => {
    const out: Record<string, { x: number; y: number }> = {};
    if (resolvedNodes.length === 0) return out;

    const pts = resolvedNodes
      .filter((r) => r.resolution.status === 'resolved' && r.resolution.bestMatch)
      .map((r) => r.resolution.bestMatch!);

    if (pts.length === 0) {
      const count = resolvedNodes.length;
      const padX = 52;
      const usableW = 356 - padX * 2;
      const yPattern = [78, 134, 72, 138];
      resolvedNodes.forEach((r, idx) => {
        const x = count === 1 ? 178 : padX + (idx / (count - 1)) * usableW;
        const y = idx === count - 1 && count > 2 ? 128 : yPattern[idx % yPattern.length];
        out[r.node.targetKey] = { x, y };
      });
      return out;
    }

    const minLat = Math.min(...pts.map((p) => p.lat));
    const maxLat = Math.max(...pts.map((p) => p.lat));
    const minLng = Math.min(...pts.map((p) => p.lng));
    const maxLng = Math.max(...pts.map((p) => p.lng));

    const latSpan = Math.max(0.5, maxLat - minLat);
    const lngSpan = Math.max(0.5, maxLng - minLng);

    for (const r of resolvedNodes) {
      if (r.resolution.status === 'resolved' && r.resolution.bestMatch) {
        const p = r.resolution.bestMatch;
        const x = 48 + ((p.lng - minLng) / lngSpan) * 260;
        const y = 178 - ((p.lat - minLat) / latSpan) * 136;
        out[r.node.targetKey] = { x, y };
      }
    }

    resolvedNodes.forEach((r, idx) => {
      if (out[r.node.targetKey]) return;
      const prevNode = [...resolvedNodes.slice(0, idx)].reverse().find((n) => out[n.node.targetKey]);
      const nextNode = resolvedNodes.slice(idx + 1).find((n) => out[n.node.targetKey]);
      if (prevNode && nextNode) {
        const p1 = out[prevNode.node.targetKey];
        const p2 = out[nextNode.node.targetKey];
        out[r.node.targetKey] = {
          x: (p1.x + p2.x) / 2,
          y: Math.max(36, Math.min(182, (p1.y + p2.y) / 2 - 22)),
        };
      } else if (prevNode) {
        const p1 = out[prevNode.node.targetKey];
        out[r.node.targetKey] = {
          x: Math.min(312, p1.x + 48),
          y: Math.max(38, p1.y - 24),
        };
      } else if (nextNode) {
        const p2 = out[nextNode.node.targetKey];
        out[r.node.targetKey] = {
          x: Math.max(44, p2.x - 48),
          y: Math.min(176, p2.y + 24),
        };
      }
    });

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
        playDestinationSavedSound();
      }
    );
  }

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    if (!handPanEnabled || e.pointerType === 'touch') return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if pointer capture is unsupported
    }
    setIsPanning(true);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!dragRef.current.active || !handPanEnabled || e.pointerType === 'touch') return;
    setPan({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  }

  function handlePointerUp(e?: PointerEvent<HTMLDivElement>) {
    if (e) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
    }
    dragRef.current.active = false;
    setIsPanning(false);
  }

  function zoomTowardClientPoint(
    nextZoomRaw: number,
    clientX: number,
    clientY: number,
    el: HTMLDivElement,
    baseZoom: number = zoom,
    basePan: { x: number; y: number } = pan
  ) {
    const nextZoom = Math.max(0.6, Math.min(3, Number(nextZoomRaw.toFixed(3))));
    const rect = el.getBoundingClientRect();
    const cx = clientX - rect.left - rect.width / 2;
    const cy = clientY - rect.top - rect.height / 2;
    const ratio = nextZoom / baseZoom;
    setZoom(nextZoom);
    setPan({
      x: cx - (cx - basePan.x) * ratio,
      y: cy - (cy - basePan.y) * ratio,
    });
  }

  function handleWheel(e: WheelEvent<HTMLDivElement>) {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.16 : -0.16;
    zoomTowardClientPoint(zoom + delta, e.clientX, e.clientY, e.currentTarget);
  }

  function handleTouchStart(e: TouchEvent<HTMLDivElement>) {
    if (e.touches.length === 1 && handPanEnabled) {
      pinchRef.current = null;
      setIsPanning(true);
      touchPanRef.current = {
        active: true,
        startX: e.touches[0].clientX,
        startY: e.touches[0].clientY,
        origX: pan.x,
        origY: pan.y,
      };
    } else if (e.touches.length === 2) {
      dragRef.current.active = false;
      touchPanRef.current = null;
      setIsPanning(false);
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      pinchRef.current = { startDist: dist, startZoom: zoom, startPan: { ...pan } };
    }
  }

  function handleTouchMove(e: TouchEvent<HTMLDivElement>) {
    if (e.touches.length === 1 && touchPanRef.current?.active && handPanEnabled) {
      setPan({
        x: touchPanRef.current.origX + (e.touches[0].clientX - touchPanRef.current.startX),
        y: touchPanRef.current.origY + (e.touches[0].clientY - touchPanRef.current.startY),
      });
    } else if (e.touches.length === 2 && pinchRef.current) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      if (pinchRef.current.startDist > 0) {
        const next = (pinchRef.current.startZoom * dist) / pinchRef.current.startDist;
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        zoomTowardClientPoint(
          next,
          midX,
          midY,
          e.currentTarget,
          pinchRef.current.startZoom,
          pinchRef.current.startPan
        );
      }
    }
  }

  function handleTouchEnd() {
    pinchRef.current = null;
    touchPanRef.current = null;
    setIsPanning(false);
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
            <span>Google Maps</span>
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
        {(() => {
          const resolvedAddresses = resolvedNodes
            .filter((r) => r.resolution.status === 'resolved' && r.resolution.bestMatch)
            .map((r) => r.resolution.bestMatch!.formattedAddress || r.node.name);
          const anyResolved = resolvedAddresses.length > 0;
          const showGoogleMap = anyResolved && mapViewMode === 'google';

          return (
            <>
              {(!anyResolved || !totalSummary.allComplete || !showGoogleMap) && (
                <div
                  className="journey-fallback-notice"
                  role="status"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}
                >
                  <span>
                    <strong>Route preview</strong> ·{' '}
                    {totalSummary.anyMapped
                      ? 'Dotted zig-zag legs are approximate (unmapped places)'
                      : anyResolved
                        ? 'Google Maps route'
                        : 'Schematic itinerary'}
                  </span>
                  {anyResolved && (
                    <button
                      type="button"
                      className="back-btn"
                      style={{ minHeight: '24px', padding: '2px 8px', fontSize: '11.5px' }}
                      onClick={() => setMapViewMode((m) => (m === 'google' ? 'schematic' : 'google'))}
                    >
                      {mapViewMode === 'google' ? 'Schematic' : 'Google Maps'}
                    </button>
                  )}
                </div>
              )}

              {showGoogleMap && sdkReady ? (
                <div ref={mapContainerRef} className="journey-google-map" />
              ) : showGoogleMap ? (
                <div ref={leafletContainerRef} className="journey-google-map" />
              ) : (
          <div
            className="journey-offline-map"
            style={{
              touchAction: 'none',
              userSelect: 'none',
              cursor: handPanEnabled ? (isPanning ? 'grabbing' : 'grab') : 'default',
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(e) => handlePointerUp(e)}
            onPointerCancel={(e) => handlePointerUp(e)}
            onPointerLeave={() => handlePointerUp()}
            onWheel={handleWheel}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            aria-label="Interactive journey map, drag to pan, pinch or scroll to zoom"
          >
            <svg
              width="356"
              height="220"
              viewBox="0 0 356 220"
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                transformOrigin: 'center center',
                transition: isPanning ? 'none' : 'transform 160ms var(--ease-out)',
              }}
            >
              {/* Subtle map grid */}
              <MapMarkers3DDefs idPrefix="jrn-m3d" />
              <g stroke="var(--border-warm)" strokeWidth="0.8" opacity="0.45">
                <line x1="0" y1="55" x2="356" y2="55" />
                <line x1="0" y1="110" x2="356" y2="110" />
                <line x1="0" y1="165" x2="356" y2="165" />
                <line x1="89" y1="0" x2="89" y2="220" />
                <line x1="178" y1="0" x2="178" y2="220" />
                <line x1="267" y1="0" x2="267" y2="220" />
              </g>

              {/* Legs: solid when mapped, dotted zig-zag ("Route preview") when unmapped */}
              {resolvedNodes.slice(0, -1).map((fromItem, idx) => {
                const toItem = resolvedNodes[idx + 1];
                const p1 = offlineProjected[fromItem.node.targetKey];
                const p2 = offlineProjected[toItem.node.targetKey];
                const leg = legRoutes[idx];
                if (!p1 || !p2) return null;
                const isMapped = Boolean(leg && leg.routed && !leg.visualOnly);

                if (isMapped) {
                  return (
                    <line
                      key={`jleg-${fromItem.node.targetKey}-${toItem.node.targetKey}`}
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke="#2563EB"
                      strokeWidth="3"
                      strokeLinecap="round"
                    />
                  );
                }

                const midX = (p1.x + p2.x) / 2;
                const midY = (p1.y + p2.y) / 2;
                return (
                  <g key={`jleg-${fromItem.node.targetKey}-${toItem.node.targetKey}`}>
                    <path
                      d={buildZigZagSvgPath(p1.x, p1.y, p2.x, p2.y)}
                      fill="none"
                      stroke="#6B7280"
                      strokeWidth="2.4"
                      strokeDasharray="4 4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <text
                      x={midX}
                      y={midY - 8}
                      textAnchor="middle"
                      fill="var(--ink-muted)"
                      fontSize="9"
                      fontWeight="600"
                    >
                      Route preview
                    </text>
                  </g>
                );
              })}

              {/* 3D Pins: Start blue, Stops numbered amber, Finish teal with 3D flags */}
              {resolvedNodes.map((item) => {
                const pt = offlineProjected[item.node.targetKey];
                if (!pt) return null;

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
                    <circle cx="0" cy="-6" r="20" fill="transparent" />
                    {item.node.role === 'Start' && (
                      <Flag3D variant="start" idPrefix="jrn-m3d" x={10} y={0} scale={0.78} />
                    )}
                    {item.node.role === 'Finish' && (
                      <Flag3D variant="finish" idPrefix="jrn-m3d" x={10} y={0} scale={0.82} />
                    )}
                    <g transform="translate(0, -4.5)">
                      <Pin3D
                        role={item.node.role}
                        stopNumber={item.node.stopNumber}
                        idPrefix="jrn-m3d"
                        isSelected={selectedPinKey === item.node.targetKey}
                        scale={0.92}
                      />
                    </g>
                    <text
                      x="0"
                      y="17"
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
              <div className="journey-map-controls">
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      className="journey-ctrl-btn"
                      onClick={() => {
                        if (sdkReady && googleMapRef.current) {
                          googleMapRef.current.setZoom((googleMapRef.current.getZoom() ?? 6) + 1);
                        } else if (showGoogleMap && leafletMapRef.current) {
                          leafletMapRef.current.zoomIn();
                        } else {
                          setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))));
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
                        } else if (showGoogleMap && leafletMapRef.current) {
                          leafletMapRef.current.zoomOut();
                        } else {
                          setZoom((z) => Math.max(0.6, Number((z - 0.25).toFixed(2))));
                        }
                      }}
                      aria-label="Zoom out"
                    >
                      <Minus size={15} />
                    </button>
                    <button
                      type="button"
                      className="journey-fit-btn"
                      aria-pressed={handPanEnabled}
                      title="Allow moving map left/right/up/down with your hand at any zoom"
                      style={
                        handPanEnabled
                          ? { background: 'var(--accent)', color: 'var(--accent-contrast)', borderColor: 'var(--accent)' }
                          : undefined
                      }
                      onClick={() => {
                        const next = !handPanEnabled;
                        setHandPanEnabled(next);
                        if (sdkReady && googleMapRef.current) {
                          googleMapRef.current.setOptions({
                            draggable: next,
                            gestureHandling: next ? 'greedy' : 'none',
                          });
                        } else if (leafletMapRef.current) {
                          if (next) leafletMapRef.current.dragging.enable();
                          else leafletMapRef.current.dragging.disable();
                        }
                      }}
                    >
                      <Hand size={14} />
                      <span>Hand pan</span>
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
            </>
          );
        })()}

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

                {trip.status !== 'completed' && (
                <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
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
                  {item.node.role === 'Stop' && (
                    <>
                      <button
                        type="button"
                        className="exp-action-btn"
                        disabled={(item.node.stopNumber ?? 1) <= 1}
                        onClick={() => {
                          const stopId = item.node.targetKey;
                          void runRouteSave(() => tripRepository.moveStop(trip.id, stopId, 'up'));
                        }}
                        aria-label={`Move ${item.node.name} up`}
                        title="Move up"
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        className="exp-action-btn"
                        disabled={(item.node.stopNumber ?? 1) >= (trip.stops?.length ?? 0)}
                        onClick={() => {
                          const stopId = item.node.targetKey;
                          void runRouteSave(() => tripRepository.moveStop(trip.id, stopId, 'down'));
                        }}
                        aria-label={`Move ${item.node.name} down`}
                        title="Move down"
                      >
                        <ArrowDown size={13} />
                      </button>
                      <button
                        type="button"
                        className="exp-action-btn exp-action-btn--danger"
                        onClick={() => {
                          const stopId = item.node.targetKey;
                          void runRouteSave(() => tripRepository.removeStop(trip.id, stopId));
                        }}
                        aria-label={`Remove stop ${item.node.name}`}
                        title="Remove stop"
                      >
                        <Trash2 size={13} />
                        <span>Remove</span>
                      </button>
                    </>
                  )}
                </div>
                )}
              </div>

              {nextItem && (
                <div className="journey-leg-connector">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <ModeIcon mode={nextItem.node.modeToHere} />
                    <select
                      aria-label={`Travel mode to ${nextItem.node.name}`}
                      className="journey-mode-select"
                      disabled={trip.status === 'completed'}
                      value={nextItem.node.modeToHere ?? 'car'}
                      onChange={(e) => {
                        const targetKey =
                          nextItem.node.targetKey === 'finish'
                            ? 'finish'
                            : nextItem.node.targetKey;
                        const mode = e.target.value as TravelLegMode;
                        void runRouteSave(
                          () => tripRepository.updateLegTravelMode(trip.id, targetKey, mode),
                          () => playDestinationSavedSound(mode)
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
                  {trip.status !== 'completed' && (
                  <div className="journey-insert-row">
                    <button
                      type="button"
                      className="journey-insert-btn"
                      onClick={onOpenAddDestination}
                      aria-label={`Insert destination between ${item.node.name} and ${nextItem.node.name}`}
                    >
                      <Plus size={12} />
                      <span>Insert stop</span>
                    </button>
                  </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {trip.status !== 'completed' ? (
        <button
          type="button"
          className="journey-primary-cta"
          onClick={onOpenAddDestination}
        >
          <Plus size={18} strokeWidth={2.5} />
          <span>Add destination</span>
        </button>
      ) : (
        <div
          className="form-card"
          style={{ marginTop: '12px', textAlign: 'center', fontSize: '13px', color: 'var(--ink-muted)' }}
        >
          Trip ended · Journey is read-only.
        </div>
      )}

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
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="primary-btn"
                    style={{ marginTop: '2px', flex: 1 }}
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
                  <button
                    type="button"
                    className="secondary-btn"
                    style={{ marginTop: '2px', color: 'var(--accent)' }}
                    onClick={() => {
                      const nodeKey = editingNode.targetKey;
                      void runRouteSave(
                        () => tripRepository.removeStop(trip.id, nodeKey),
                        () => setEditingNode(null)
                      );
                    }}
                  >
                    Remove stop
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
