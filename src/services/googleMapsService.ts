import type { TravelLegMode } from '../types/trip';

export interface PlaceCandidate {
  placeId: string;
  name: string;
  formattedAddress: string;
  lat: number;
  lng: number;
}

export interface PlaceResolutionResult {
  status: 'resolved' | 'ambiguous' | 'not_found';
  bestMatch?: PlaceCandidate;
  candidates: PlaceCandidate[];
}

export interface LegRouteResult {
  routed: boolean;
  visualOnly: boolean;
  distanceMeters?: number;
  durationSeconds?: number;
  distanceText?: string;
  durationText?: string;
  polyline?: Array<{ lat: number; lng: number }>;
}

// Known local/reference coordinates for offline or no-API-key fallback
const KNOWN_PLACES: PlaceCandidate[] = [
  { placeId: 'local-delhi', name: 'Delhi', formattedAddress: 'New Delhi, Delhi, India', lat: 28.6139, lng: 77.209 },
  { placeId: 'local-jaipur', name: 'Jaipur', formattedAddress: 'Jaipur, Rajasthan, India', lat: 26.9124, lng: 75.7873 },
  { placeId: 'local-ajmer', name: 'Ajmer', formattedAddress: 'Ajmer, Rajasthan, India', lat: 26.4499, lng: 74.6399 },
  { placeId: 'local-udaipur', name: 'Udaipur', formattedAddress: 'Udaipur, Rajasthan, India', lat: 24.5854, lng: 73.7125 },
  { placeId: 'local-chittorgarh', name: 'Chittorgarh', formattedAddress: 'Chittorgarh, Rajasthan, India', lat: 24.8887, lng: 74.6269 },
  { placeId: 'local-agra', name: 'Agra', formattedAddress: 'Agra, Uttar Pradesh, India', lat: 27.1767, lng: 78.0081 },
  { placeId: 'local-mumbai', name: 'Mumbai', formattedAddress: 'Mumbai, Maharashtra, India', lat: 19.076, lng: 72.8777 },
  { placeId: 'local-panaji', name: 'Panaji', formattedAddress: 'Panaji, Goa, India', lat: 15.4909, lng: 73.8278 },
  { placeId: 'local-bengaluru', name: 'Bengaluru', formattedAddress: 'Bengaluru, Karnataka, India', lat: 12.9716, lng: 77.5946 },
  { placeId: 'local-kochi', name: 'Kochi', formattedAddress: 'Kochi, Kerala, India', lat: 9.9312, lng: 76.2673 },
  { placeId: 'local-leh', name: 'Leh', formattedAddress: 'Leh, Ladakh, India', lat: 34.1526, lng: 77.5771 },
  { placeId: 'local-manali', name: 'Manali', formattedAddress: 'Manali, Himachal Pradesh, India', lat: 32.2432, lng: 77.1892 },
  { placeId: 'local-aurangabad-mh', name: 'Aurangabad', formattedAddress: 'Chhatrapati Sambhajinagar (Aurangabad), Maharashtra, India', lat: 19.8762, lng: 75.3433 },
  { placeId: 'local-aurangabad-br', name: 'Aurangabad', formattedAddress: 'Aurangabad, Bihar, India', lat: 24.752, lng: 84.3742 },
];

export function hasGoogleMapsApiKey(): boolean {
  const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  return typeof key === 'string' && key.trim().length > 0;
}

let loadPromise: Promise<boolean> | null = null;

export function loadGoogleMapsSdk(): Promise<boolean> {
  if (!hasGoogleMapsApiKey()) return Promise.resolve(false);
  if (typeof window !== 'undefined' && (window as unknown as { google?: { maps?: unknown } }).google?.maps) {
    return Promise.resolve(true);
  }
  if (loadPromise) return loadPromise;

  loadPromise = new Promise((resolve) => {
    const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string;
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      key.trim()
    )}&libraries=places,routes`;
    script.async = true;
    script.defer = true;

    (window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
      resolve(false);
    };

    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });

  return loadPromise;
}

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export async function resolvePlaceQuery(
  query: string,
  savedPlaceId?: string,
  savedLat?: number,
  savedLng?: number,
  savedAddress?: string
): Promise<PlaceResolutionResult> {
  const clean = query.trim();
  // Reject empty or purely numeric/trivial placeholder stop names like "0" or "1"
  if (!clean || /^[0-9]+$/.test(clean) || clean.replace(/[^a-zA-Z]/g, '').length < 2) {
    return { status: 'not_found', candidates: [] };
  }

  // If already confirmed with coordinates, return resolved immediately
  if (savedPlaceId && typeof savedLat === 'number' && typeof savedLng === 'number') {
    return {
      status: 'resolved',
      bestMatch: {
        placeId: savedPlaceId,
        name: clean,
        formattedAddress: savedAddress ?? clean,
        lat: savedLat,
        lng: savedLng,
      },
      candidates: [],
    };
  }

  // Try live Google Places TextSearch if SDK is loaded
  const g = (window as unknown as { google?: any }).google;
  if (g?.maps?.places) {
    try {
      const dummyDiv = document.createElement('div');
      const service = new g.maps.places.PlacesService(dummyDiv);
      const results: PlaceCandidate[] = await new Promise((resolve) => {
        service.textSearch({ query: clean }, (res: any[], status: string) => {
          if (status === g.maps.places.PlacesServiceStatus.OK && Array.isArray(res)) {
            resolve(
              res.slice(0, 5).map((r) => ({
                placeId: r.place_id,
                name: r.name || clean,
                formattedAddress: r.formatted_address || r.name || clean,
                lat: r.geometry?.location?.lat() ?? 0,
                lng: r.geometry?.location?.lng() ?? 0,
              }))
            );
          } else {
            resolve([]);
          }
        });
      });

      if (results.length === 1) {
        return { status: 'resolved', bestMatch: results[0], candidates: results };
      }
      if (results.length > 1) {
        // If top result is an exact name match and second isn't, or if ambiguous
        const exactMatches = results.filter(
          (r) => r.name.toLowerCase() === clean.toLowerCase()
        );
        if (exactMatches.length === 1) {
          return { status: 'resolved', bestMatch: exactMatches[0], candidates: results };
        }
        return { status: 'ambiguous', candidates: results };
      }
      return { status: 'not_found', candidates: [] };
    } catch {
      // Fall through to local reference lookup
    }
  }

  // Deterministic local fallback lookup, then Nominatim geocoding for any real place worldwide
  const lower = clean.toLowerCase();
  const exact = KNOWN_PLACES.filter((p) => p.name.toLowerCase() === lower);
  if (exact.length === 1) {
    return { status: 'resolved', bestMatch: exact[0], candidates: exact };
  }
  if (exact.length > 1) {
    return { status: 'ambiguous', candidates: exact };
  }

  const nomResults = await nominatimSearch(clean);
  if (nomResults.length === 1) {
    return { status: 'resolved', bestMatch: nomResults[0], candidates: nomResults };
  }
  if (nomResults.length > 1) {
    const exactNom = nomResults.filter((r) => r.name.toLowerCase() === lower);
    if (exactNom.length === 1) {
      return { status: 'resolved', bestMatch: exactNom[0], candidates: nomResults };
    }
    return { status: 'resolved', bestMatch: nomResults[0], candidates: nomResults };
  }
  return { status: 'not_found', candidates: [] };
}

const nominatimCache = new Map<string, PlaceCandidate[]>();

async function nominatimSearch(query: string): Promise<PlaceCandidate[]> {
  const key = query.trim().toLowerCase();
  if (!key || key.replace(/[^a-zA-Z]/g, '').length < 2) return [];
  if (nominatimCache.has(key)) return nominatimCache.get(key)!;

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(query)}`,
      { headers: { Accept: 'application/json' } }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as Array<{
      place_id: number;
      display_name: string;
      name?: string;
      lat: string;
      lon: string;
    }>;
    const mapped: PlaceCandidate[] = data
      .map((item) => {
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
        const shortName = item.name?.trim() || item.display_name.split(',')[0].trim() || query;
        return {
          placeId: `nom-${item.place_id}`,
          name: shortName,
          formattedAddress: item.display_name,
          lat,
          lng,
        };
      })
      .filter((x): x is PlaceCandidate => x !== null);
    nominatimCache.set(key, mapped);
    return mapped;
  } catch {
    return [];
  }
}

export function buildGoogleMapsEmbedUrl(locations: string[]): string | null {
  const clean = locations.map((l) => l.trim()).filter(Boolean);
  if (clean.length === 0) return null;
  if (clean.length === 1) {
    return `https://maps.google.com/maps?q=${encodeURIComponent(clean[0])}&z=11&output=embed`;
  }
  const saddr = encodeURIComponent(clean[0]);
  const daddr = clean.slice(1).map((c) => encodeURIComponent(c)).join('+to:');
  return `https://maps.google.com/maps?saddr=${saddr}&daddr=${daddr}&output=embed`;
}

export async function searchPlaceCandidates(query: string): Promise<PlaceCandidate[]> {
  const clean = query.trim();
  if (!clean) return [];

  const g = (window as unknown as { google?: any }).google;
  if (g?.maps?.places) {
    try {
      const dummyDiv = document.createElement('div');
      const service = new g.maps.places.PlacesService(dummyDiv);
      const results: PlaceCandidate[] = await new Promise((resolve) => {
        service.textSearch({ query: clean }, (res: any[], status: string) => {
          if (status === g.maps.places.PlacesServiceStatus.OK && Array.isArray(res)) {
            resolve(
              res.slice(0, 6).map((r) => ({
                placeId: r.place_id,
                name: r.name || clean,
                formattedAddress: r.formatted_address || r.name || clean,
                lat: r.geometry?.location?.lat() ?? 0,
                lng: r.geometry?.location?.lng() ?? 0,
              }))
            );
          } else {
            resolve([]);
          }
        });
      });
      if (results.length > 0) return results;
    } catch {
      // Fall back to local search
    }
  }

  const lower = clean.toLowerCase();
  const localMatches = KNOWN_PLACES.filter(
    (p) =>
      p.name.toLowerCase().includes(lower) ||
      p.formattedAddress.toLowerCase().includes(lower)
  );
  if (localMatches.length > 0) return localMatches;

  return nominatimSearch(clean);
}

export async function computeLegRoute(
  from: PlaceCandidate,
  to: PlaceCandidate,
  mode: TravelLegMode = 'car'
): Promise<LegRouteResult> {
  if (mode === 'plane') {
    return {
      routed: false,
      visualOnly: true,
      polyline: [
        { lat: from.lat, lng: from.lng },
        { lat: to.lat, lng: to.lng },
      ],
    };
  }

  const g = (window as unknown as { google?: any }).google;
  if (g?.maps?.DirectionsService) {
    try {
      const ds = new g.maps.DirectionsService();
      const travelMode =
        mode === 'walking'
          ? g.maps.TravelMode.WALKING
          : mode === 'two-wheeler'
            ? g.maps.TravelMode.TWO_WHEELER ?? g.maps.TravelMode.DRIVING
            : mode === 'train' || mode === 'bus'
              ? g.maps.TravelMode.TRANSIT
              : g.maps.TravelMode.DRIVING;

      const result: any = await new Promise((resolve, reject) => {
        ds.route(
          {
            origin: from.placeId.startsWith('local-')
              ? { lat: from.lat, lng: from.lng }
              : { placeId: from.placeId },
            destination: to.placeId.startsWith('local-')
              ? { lat: to.lat, lng: to.lng }
              : { placeId: to.placeId },
            travelMode,
          },
          (res: any, status: string) => {
            if (status === 'OK' && res?.routes?.[0]?.legs?.[0]) {
              resolve(res);
            } else {
              reject(new Error(status));
            }
          }
        );
      });

      const leg = result.routes[0].legs[0];
      const path = (result.routes[0].overview_path ?? []).map((pt: any) => ({
        lat: pt.lat(),
        lng: pt.lng(),
      }));

      return {
        routed: true,
        visualOnly: false,
        distanceMeters: leg.distance?.value,
        durationSeconds: leg.duration?.value,
        distanceText: leg.distance?.text,
        durationText: leg.duration?.text,
        polyline: path.length > 0 ? path : [{ lat: from.lat, lng: from.lng }, { lat: to.lat, lng: to.lng }],
      };
    } catch {
      // Fallback to visual estimate if Directions fails (e.g. transit unavailable)
    }
  }

  // Fallback road estimate when Google Maps SDK is not configured
  const km = Math.round(haversineKm(from, to) * 1.18);
  const speedKmh =
    mode === 'walking' ? 4.5 : mode === 'two-wheeler' ? 45 : mode === 'bus' ? 48 : 58;
  const hrs = km / speedKmh;
  const totalMins = Math.max(15, Math.round(hrs * 60));
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;

  return {
    routed: true,
    visualOnly: false,
    distanceMeters: km * 1000,
    durationSeconds: totalMins * 60,
    distanceText: `${km} km`,
    durationText: h > 0 ? `${h} hr ${m} min` : `${m} min`,
    polyline: [
      { lat: from.lat, lng: from.lng },
      { lat: to.lat, lng: to.lng },
    ],
  };
}

export function buildExternalGoogleMapsUrl(
  resolvedNames: string[],
  mode: TravelLegMode = 'car'
): string {
  if (resolvedNames.length === 0) return 'https://www.google.com/maps';
  if (resolvedNames.length === 1) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(resolvedNames[0])}`;
  }
  const origin = encodeURIComponent(resolvedNames[0]);
  const destination = encodeURIComponent(resolvedNames[resolvedNames.length - 1]);
  const waypoints = resolvedNames.slice(1, -1).map(encodeURIComponent).join('|');
  const travelmode =
    mode === 'walking'
      ? 'walking'
      : mode === 'bus' || mode === 'train'
        ? 'transit'
        : 'driving';

  return `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}${
    waypoints ? `&waypoints=${waypoints}` : ''
  }&travelmode=${travelmode}`;
}
