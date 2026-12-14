import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import L from 'leaflet';
import { ArrowLeft, Check, X } from 'lucide-react';
import {
  computeLegRoute,
  hasGoogleMapsApiKey,
  loadGoogleMapsSdk,
  resolvePlaceQuery,
  searchPlaceCandidates,
  type PlaceCandidate,
} from '../services/googleMapsService';
import { tripRepository } from '../services/tripRepository';
import { playDestinationSavedSound } from '../utils/soundEffects';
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
  const [mapMode, setMapMode] = useState<'vintage' | 'google'>('vintage');
  const [sdkReady, setSdkReady] = useState(false);
  const [googleMapError, setGoogleMapError] = useState(false);
  const [placeSuggestions, setPlaceSuggestions] = useState<PlaceCandidate[]>([]);
  const [searchingPlace, setSearchingPlace] = useState(false);
  const [selectedCandidate, setSelectedCandidate] = useState<PlaceCandidate | null>(null);

  useEffect(() => {
    if (selectedSegment === null) {
      setPlaceSuggestions([]);
      setSelectedCandidate(null);
      return;
    }
    const q = stopDraft.trim();
    if (q.length < 2) {
      setPlaceSuggestions([]);
      setSearchingPlace(false);
      return;
    }
    let cancelled = false;
    setSearchingPlace(true);
    const timer = window.setTimeout(() => {
      void searchPlaceCandidates(q).then((results) => {
        if (cancelled) return;
        setPlaceSuggestions(results.slice(0, 4));
        setSearchingPlace(false);
      });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [stopDraft, selectedSegment]);

  useEffect(() => {
    setRouteConnected(false);
    const timer = window.setTimeout(() => setRouteConnected(true), 1500);
    return () => window.clearTimeout(timer);
  }, [trip.id]);

  const scrollerRef = useRef<HTMLDivElement>(null);
  const preservedScrollRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const googleMapContainerRef = useRef<HTMLDivElement>(null);
  const googleMapRef = useRef<any>(null);
  const googleOverlaysRef = useRef<any[]>([]);
  const hasFittedGoogleRef = useRef(false);

  // Free-forever Leaflet + OpenStreetMap refs (used when Google Maps JS API key is absent)
  const leafletContainerRef = useRef<HTMLDivElement>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const leafletLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const hasFittedLeafletRef = useRef(false);

  useEffect(() => {
    if (mapMode !== 'google') {
      googleMapRef.current = null;
      hasFittedGoogleRef.current = false;
      return;
    }
    if (!hasGoogleMapsApiKey()) {
      setSdkReady(false);
      setGoogleMapError(true);
      return;
    }
    setGoogleMapError(false);
    let cancelled = false;
    void loadGoogleMapsSdk().then((ok) => {
      if (cancelled) return;
      setSdkReady(ok);
      if (!ok) setGoogleMapError(true);
    });
    return () => {
      cancelled = true;
    };
  }, [mapMode]);

  // Ordered bottom-to-top: Start at bottom, stops upward, Finish at top
  const orderedLocations = useMemo(
    () => [
      {
        id: 'start',
        name: trip.startLocation,
        role: 'Start' as const,
        lat: trip.startLat,
        lng: trip.startLng,
        mode: undefined,
      },
      ...(trip.stops ?? []).map((s, idx) => ({
        id: s.id,
        name: s.name,
        role: 'Stop' as const,
        stopNumber: idx + 1,
        lat: s.lat,
        lng: s.lng,
        mode: s.mode,
      })),
      {
        id: 'finish',
        name: trip.endLocation,
        role: 'Finish' as const,
        lat: trip.endLat,
        lng: trip.endLng,
        mode: trip.endMode,
      },
    ],
    [trip.startLocation, trip.startLat, trip.startLng, trip.stops, trip.endLocation, trip.endLat, trip.endLng, trip.endMode]
  );

  // Render & refresh interactive Google Maps with clickable segment lines
  useEffect(() => {
    if (mapMode !== 'google' || !sdkReady || !googleMapContainerRef.current) return;
    const g = (window as unknown as { google?: any }).google;
    if (!g?.maps) return;

    let cancelled = false;

    if (!googleMapRef.current) {
      googleMapRef.current = new g.maps.Map(googleMapContainerRef.current, {
        center: { lat: 26.9124, lng: 75.7873 },
        zoom: 6,
        minZoom: 2,
        maxZoom: 20,
        disableDefaultUI: false,
        zoomControl: true,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
        draggable: true,
        scrollwheel: true,
        gestureHandling: 'greedy',
      });
    }

    const map = googleMapRef.current;

    async function renderGoogleRoute() {
      const coords: PlaceCandidate[] = await Promise.all(
        orderedLocations.map(async (loc, i) => {
          if (typeof loc.lat === 'number' && typeof loc.lng === 'number') {
            return {
              placeId: loc.id,
              name: loc.name,
              formattedAddress: loc.name,
              lat: loc.lat,
              lng: loc.lng,
            };
          }
          const res = await resolvePlaceQuery(loc.name);
          if (res.bestMatch) {
            return res.bestMatch;
          }
          return {
            placeId: `fallback-${loc.id}`,
            name: loc.name,
            formattedAddress: loc.name,
            lat: 26.9 + i * 0.45,
            lng: 75.7 + (i % 2 === 0 ? 0.3 : -0.3),
          };
        })
      );
      if (cancelled) return;

      for (const ov of googleOverlaysRef.current) {
        ov.setMap(null);
      }
      googleOverlaysRef.current = [];

      const bounds = new g.maps.LatLngBounds();

      orderedLocations.forEach((loc, idx) => {
        const pt = coords[idx];
        if (!pt) return;
        bounds.extend(pt);

        const color =
          loc.role === 'Start' ? '#2563EB' : loc.role === 'Finish' ? '#0D9488' : '#D97706';
        const label =
          loc.role === 'Start'
            ? 'S'
            : loc.role === 'Finish'
              ? 'F'
              : String((loc as { stopNumber?: number }).stopNumber ?? '');

        const marker = new g.maps.Marker({
          position: pt,
          map,
          title: `${loc.role}: ${loc.name}`,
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
        googleOverlaysRef.current.push(marker);
      });

      await Promise.all(
        orderedLocations.slice(0, -1).map(async (_fromLoc, idx) => {
          const toLoc = orderedLocations[idx + 1];
          const p1 = coords[idx];
          const p2 = coords[idx + 1];
          if (!p1 || !p2) return;

          const leg = await computeLegRoute(p1, p2, toLoc.mode);
          if (cancelled) return;

          const path = leg.polyline && leg.polyline.length >= 2 ? leg.polyline : [p1, p2];
          const isSelected = selectedSegment === idx;

          const visibleLine = new g.maps.Polyline({
            path,
            geodesic: true,
            strokeColor: isSelected ? '#FF512F' : '#F59E0B',
            strokeOpacity: isSelected ? 0.98 : 0.88,
            strokeWeight: isSelected ? 6 : 4.5,
            clickable: true,
            map,
          });

          const hitLine = new g.maps.Polyline({
            path,
            geodesic: true,
            strokeColor: '#000000',
            strokeOpacity: 0.01,
            strokeWeight: 26,
            clickable: true,
            zIndex: 10,
            map,
          });

          const onSegClick = () => handleSelectSegment(idx);
          visibleLine.addListener('click', onSegClick);
          hitLine.addListener('click', onSegClick);

          googleOverlaysRef.current.push(visibleLine, hitLine);
        })
      );

      if (!cancelled && !hasFittedGoogleRef.current && coords.some(Boolean)) {
        map.fitBounds(bounds, 44);
        hasFittedGoogleRef.current = true;
      }
    }

    void renderGoogleRoute();
    return () => {
      cancelled = true;
    };
  }, [mapMode, sdkReady, orderedLocations, selectedSegment]);

  // Free-forever Leaflet + OpenStreetMap clickable route map (when Google Maps JS API key is absent)
  useEffect(() => {
    const useLeaflet = mapMode === 'google' && !sdkReady;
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

    let cancelled = false;

    if (!leafletMapRef.current) {
      const map = L.map(leafletContainerRef.current, {
        center: [26.9124, 75.7873],
        zoom: 6,
        minZoom: 2,
        maxZoom: 19,
        zoomControl: true,
        dragging: true,
        touchZoom: true,
        scrollWheelZoom: true,
        doubleClickZoom: true,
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

    async function renderLeafletRoute() {
      const coords: PlaceCandidate[] = await Promise.all(
        orderedLocations.map(async (loc, i) => {
          if (typeof loc.lat === 'number' && typeof loc.lng === 'number') {
            return {
              placeId: loc.id,
              name: loc.name,
              formattedAddress: loc.name,
              lat: loc.lat,
              lng: loc.lng,
            };
          }
          const res = await resolvePlaceQuery(loc.name);
          if (res.bestMatch) return res.bestMatch;
          return {
            placeId: `fallback-${loc.id}`,
            name: loc.name,
            formattedAddress: loc.name,
            lat: 26.9 + i * 0.45,
            lng: 75.7 + (i % 2 === 0 ? 0.3 : -0.3),
          };
        })
      );
      if (cancelled || !layerGroup) return;

      layerGroup.clearLayers();
      const bounds = L.latLngBounds([]);

      orderedLocations.forEach((loc, idx) => {
        const pt = coords[idx];
        if (!pt) return;
        bounds.extend([pt.lat, pt.lng]);

        const color =
          loc.role === 'Start' ? '#2563EB' : loc.role === 'Finish' ? '#0D9488' : '#D97706';
        const label =
          loc.role === 'Start'
            ? 'S'
            : loc.role === 'Finish'
              ? 'F'
              : String((loc as { stopNumber?: number }).stopNumber ?? '');

        const icon = L.divIcon({
          className: 'leaflet-pin-badge-wrap',
          html: `<div style="width:26px;height:26px;border-radius:999px;background:${color};color:#fff;border:2px solid #fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:11px;box-shadow:0 3px 8px rgba(0,0,0,0.35);">${label}</div>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        });

        L.marker([pt.lat, pt.lng], {
          icon,
          title: `${loc.role}: ${loc.name}`,
        }).addTo(layerGroup);
      });

      await Promise.all(
        orderedLocations.slice(0, -1).map(async (_fromLoc, idx) => {
          const toLoc = orderedLocations[idx + 1];
          const p1 = coords[idx];
          const p2 = coords[idx + 1];
          if (!p1 || !p2) return;

          const leg = await computeLegRoute(p1, p2, toLoc.mode);
          if (cancelled) return;

          const path = (leg.polyline && leg.polyline.length >= 2 ? leg.polyline : [p1, p2]).map(
            (c) => [c.lat, c.lng] as [number, number]
          );
          const isSelected = selectedSegment === idx;

          const visibleLine = L.polyline(path, {
            color: isSelected ? '#FF512F' : '#F59E0B',
            opacity: isSelected ? 0.98 : 0.9,
            weight: isSelected ? 6 : 4.5,
          }).addTo(layerGroup);

          const hitLine = L.polyline(path, {
            color: '#000000',
            opacity: 0.01,
            weight: 26,
          }).addTo(layerGroup);

          const onSegClick = () => handleSelectSegment(idx);
          visibleLine.on('click', onSegClick);
          hitLine.on('click', onSegClick);
        })
      );

      if (!cancelled && !hasFittedLeafletRef.current && coords.length > 0) {
        map.fitBounds(bounds, { padding: [36, 36] });
        hasFittedLeafletRef.current = true;
      }
    }

    void renderLeafletRoute();
    return () => {
      cancelled = true;
    };
  }, [mapMode, sdkReady, orderedLocations, selectedSegment]);

  useEffect(() => {
    return () => {
      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
      }
    };
  }, []);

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
    if (trip.status === 'completed') return;
    setShowHint(false);
    setSelectedSegment(segIdx);
    setStopDraft('');
    setSaveStatus('idle');
    window.setTimeout(() => inputRef.current?.focus(), 40);
  }

  async function saveStopInsertion() {
    if (trip.status === 'completed') return;
    const nextName = selectedCandidate?.name || stopDraft.trim();
    if (selectedSegment === null || !nextName || isSavingStop) return;

    if (scrollerRef.current) {
      preservedScrollRef.current = scrollerRef.current.scrollTop;
    }

    setIsSavingStop(true);
    setSaveStatus('idle');
    try {
      const result = await tripRepository.insertStopAtSegment(
        trip.id,
        selectedSegment,
        nextName
      );
      if (result.trip && result.insertedStopId && selectedCandidate) {
        const updatedTrip = await tripRepository.updateTripLocation(trip.id, result.insertedStopId, {
          name: selectedCandidate.name,
          placeId: selectedCandidate.placeId,
          formattedAddress: selectedCandidate.formattedAddress,
          lat: selectedCandidate.lat,
          lng: selectedCandidate.lng,
        });
        result.trip = updatedTrip ?? result.trip;
      }
      setIsSavingStop(false);
      setSelectedSegment(null);
      setStopDraft('');
      setSelectedCandidate(null);
      setPlaceSuggestions([]);
      setSaveStatus('saved');

      if (result.trip) {
        playDestinationSavedSound();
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
          {trip.status === 'completed'
            ? 'Trip ended · Destinations are read-only.'
            : 'Click the path between destinations where you want to add a new destination'}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
        <h1 className="page-title-serif" style={{ margin: 0 }}>
          Add Destination
        </h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div className="dest-mode-switch" role="group" aria-label="Destination map mode">
            <button
              type="button"
              className={`dest-mode-btn ${mapMode === 'vintage' ? 'dest-mode-btn--active' : ''}`}
              onClick={() => setMapMode('vintage')}
            >
              Vintage Map
            </button>
            <button
              type="button"
              className={`dest-mode-btn ${mapMode === 'google' ? 'dest-mode-btn--active' : ''}`}
              onClick={() => setMapMode('google')}
            >
              Google Maps
            </button>
          </div>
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
      </div>

      {showHint && (
        <div className="dest-hint-banner" role="status">
          {mapMode === 'google'
            ? 'Click any route line on Google Maps to insert a stop'
            : 'Tap a path to add a stop'}
        </div>
      )}

      {mapMode === 'google' ? (
        <div className="dest-google-map-wrap">
          {sdkReady && !googleMapError ? (
            <div ref={googleMapContainerRef} className="dest-google-map-canvas" />
          ) : (
            <div ref={leafletContainerRef} className="dest-google-map-canvas" />
          )}

          {selectedSegment !== null && nodes[selectedSegment] && nodes[selectedSegment + 1] && (
            <form
              className="cloud-editor"
              style={{ bottom: '12px', top: 'auto', zIndex: 1000 }}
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
                  placeholder="Search legit destination on Maps..."
                  value={stopDraft}
                  onChange={(e) => {
                    setStopDraft(e.target.value);
                    setSelectedCandidate(null);
                  }}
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
              {stopDraft.trim().length >= 2 && (
                <div className="dest-place-suggestions">
                  {searchingPlace ? (
                    <div className="dest-place-status">Checking Google Maps…</div>
                  ) : placeSuggestions.length > 0 ? (
                    <>
                      <div className="dest-place-status dest-place-status--ok">
                        {selectedCandidate
                          ? `Verified: ${selectedCandidate.name}`
                          : 'Legit location found — click to select:'}
                      </div>
                      {placeSuggestions.map((cand) => (
                        <button
                          key={cand.placeId}
                          type="button"
                          className={`dest-place-option ${
                            selectedCandidate?.placeId === cand.placeId ? 'dest-place-option--active' : ''
                          }`}
                          onClick={() => {
                            setSelectedCandidate(cand);
                            setStopDraft(cand.name);
                          }}
                        >
                          <strong>{cand.name}</strong>
                          <span>{cand.formattedAddress}</span>
                        </button>
                      ))}
                    </>
                  ) : (
                    <div className="dest-place-status">
                      No exact Maps match yet — you can still add it manually
                    </div>
                  )}
                </div>
              )}
            </form>
          )}
        </div>
      ) : (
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
                  placeholder="Search legit destination on Maps..."
                  value={stopDraft}
                  onChange={(e) => {
                    setStopDraft(e.target.value);
                    setSelectedCandidate(null);
                  }}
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
              {stopDraft.trim().length >= 2 && (
                <div className="dest-place-suggestions">
                  {searchingPlace ? (
                    <div className="dest-place-status">Checking Google Maps…</div>
                  ) : placeSuggestions.length > 0 ? (
                    <>
                      <div className="dest-place-status dest-place-status--ok">
                        {selectedCandidate
                          ? `Verified: ${selectedCandidate.name}`
                          : 'Legit location found — click to select:'}
                      </div>
                      {placeSuggestions.map((cand) => (
                        <button
                          key={cand.placeId}
                          type="button"
                          className={`dest-place-option ${
                            selectedCandidate?.placeId === cand.placeId ? 'dest-place-option--active' : ''
                          }`}
                          onClick={() => {
                            setSelectedCandidate(cand);
                            setStopDraft(cand.name);
                          }}
                        >
                          <strong>{cand.name}</strong>
                          <span>{cand.formattedAddress}</span>
                        </button>
                      ))}
                    </>
                  ) : (
                    <div className="dest-place-status">
                      No exact Maps match yet — you can still add it manually
                    </div>
                  )}
                </div>
              )}
            </form>
          )}
        </div>
      </div>
      )}
    </section>
  );
}
