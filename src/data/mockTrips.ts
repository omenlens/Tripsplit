import type { JoinPreviewTrip, Trip } from '../types/trip';

export const CURRENT_USER = {
  username: 'omenlens',
  initial: 'O',
  displayName: 'Omen Lens',
};

export const APPROVED_JOIN_CODE = 'GOA-102';
export const PENDING_JOIN_CODE = 'GOA-2026';

export const PENDING_JOIN_TRIPS: Record<string, JoinPreviewTrip> = {
  'GOA-2026': {
    id: 'GOA-2026',
    name: 'Goa Monsoon Escape',
    startLocation: 'Mumbai',
    endLocation: 'Panaji',
    adminUsername: 'arjun_k',
    currentTravellers: 3,
    maxTravellers: 6,
    startDate: '2026-08-14',
    endDate: '2026-08-18',
    baseCurrency: 'INR',
  },
};

export const INITIAL_TRIPS_SEED: Trip[] = [
  {
    id: 'RAJ-101',
    name: 'Rajasthan Trip',
    startLocation: 'Delhi',
    endLocation: 'Udaipur',
    maxTravellers: 10,
    currentTravellers: 4,
    status: 'completed',
    startDate: '2026-02-12',
    endDate: '2026-02-18',
    baseCurrency: 'INR',
    adminUsername: 'omenlens',
    theme: 'palace',
    stops: [
      { id: 'stop-jai', name: 'Jaipur', mode: 'car', note: 'Pink City stopover' },
      { id: 'stop-ajm', name: 'Ajmer', mode: 'car', note: 'Lunch & lake break' },
    ],
    createdAt: '2026-04-01T09:00:00.000Z',
  },
  {
    id: 'GOA-102',
    name: 'Goa Weekend',
    startLocation: 'Mumbai',
    endLocation: 'Panaji',
    maxTravellers: 4,
    currentTravellers: 3,
    status: 'completed',
    startDate: '2026-03-05',
    endDate: '2026-03-08',
    baseCurrency: 'INR',
    adminUsername: 'omenlens',
    theme: 'coast',
    createdAt: '2026-03-20T10:00:00.000Z',
  },
  {
    id: 'KER-103',
    name: 'Kerala Escape',
    startLocation: 'Bengaluru',
    endLocation: 'Kochi',
    maxTravellers: 6,
    currentTravellers: 5,
    status: 'completed',
    startDate: '2026-04-10',
    endDate: '2026-04-15',
    baseCurrency: 'INR',
    adminUsername: 'omenlens',
    theme: 'backwaters',
    createdAt: '2026-03-10T11:30:00.000Z',
  },
];
