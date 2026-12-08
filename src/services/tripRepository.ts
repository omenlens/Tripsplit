import type { SupabaseClient } from '@supabase/supabase-js';
import {
  CURRENT_USER,
  INITIAL_TRIPS_SEED,
  PENDING_JOIN_TRIPS,
} from '../data/mockTrips';
import { formatMinorCurrency } from '../utils/currency';
import type { OnlineSnapshot } from './onlineSync';
import type {
  CreateTripInput,
  JoinPreviewTrip,
  RouteIllustrationTheme,
  ThemeMode,
  TravelLegMode,
  Trip,
  TripCrewMember,
  TripExpense,
  TripNotice,
  TripSettlementPayment,
  TripStop,
  TripTodoItem,
} from '../types/trip';

const STORAGE_KEYS = {
  trips: 'tripsplit.v1.trips',
  initialized: 'tripsplit.v1.seed_3trips_v3',
  personalLabels: 'tripsplit.v1.personal_labels',
  hiddenIds: 'tripsplit.v1.hidden_trip_ids',
  theme: 'tripsplit.v1.theme',
  privateNotes: 'tripsplit.v1.private_notes',
  todos: 'tripsplit.v1.todos',
  notices: 'tripsplit.v1.notices',
  crew: 'tripsplit.v1.crew',
  expenses: 'tripsplit.v1.expenses',
  deletedExpenseAudit: 'tripsplit.v1.deleted_expense_audit',
  settlements: 'tripsplit.v1.settlement_payments',
} as const;

export type JoinResolution =
  | { status: 'approved'; trip: Trip }
  | { status: 'pending'; preview: JoinPreviewTrip }
  | { status: 'invalid' };

let activeOnlineUserId: string | null = null;
let activeOnlineUsername: string | null = null;
let activeOnlineSupabase: SupabaseClient | null = null;

function resolveStorageKey(key: string): string {
  if (!activeOnlineUserId) return key;
  // Theme and browser-only labels stay shared; trip data is scoped per online user
  if (key === STORAGE_KEYS.theme) return key;
  return `${key}::online::${activeOnlineUserId}`;
}

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(resolveStorageKey(key));
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(resolveStorageKey(key), JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function ensureSeeded(): void {
  // Never seed mock trips into an authenticated online account
  if (activeOnlineUserId) return;
  try {
    const alreadyInit = window.localStorage.getItem(STORAGE_KEYS.initialized);
    if (!alreadyInit) {
      const existing = safeReadJson<Trip[]>(STORAGE_KEYS.trips, []);
      const existingMap = new Map(existing.map((t) => [t.id, t]));
      for (const seed of INITIAL_TRIPS_SEED) {
        const cur = existingMap.get(seed.id);
        if (!cur) {
          existingMap.set(seed.id, seed);
        } else {
          existingMap.set(seed.id, {
            ...cur,
            maxTravellers: Math.max(cur.maxTravellers, seed.maxTravellers),
            stops: cur.stops && cur.stops.length > 0 ? cur.stops : seed.stops,
          });
        }
      }
      safeWriteJson(STORAGE_KEYS.trips, Array.from(existingMap.values()));
      window.localStorage.setItem(STORAGE_KEYS.initialized, '1');
    }
  } catch {
    // Ignore storage access errors
  }
}

function generateTripId(name: string): string {
  const prefix = name
    .replace(/[^a-zA-Z]/g, '')
    .toUpperCase()
    .slice(0, 3)
    .padEnd(3, 'X');
  const randomPart = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `${prefix}-${randomPart}`;
}

function inferTheme(start: string, end: string, name: string): RouteIllustrationTheme {
  const text = `${start} ${end} ${name}`.toLowerCase();
  if (/(goa|panaji|beach|coast|kovalam|andaman|komodo|bali)/.test(text)) return 'coast';
  if (/(kerala|kochi|alleppey|backwater)/.test(text)) return 'backwaters';
  if (/(manali|shimla|ladakh|leh|himalaya|dolomites|mountain|spiti)/.test(text)) return 'mountains';
  if (/(jaipur|udaipur|delhi|agra|palace|rajasthan|fort)/.test(text)) return 'palace';
  if (/(jaisalmer|desert|wadi|thar|kutch)/.test(text)) return 'desert';
  if (/(chennai|puducherry|pondicherry|lighthouse)/.test(text)) return 'lighthouse';
  if (/(pune|monsoon|lonavala|mahabaleshwar|coorg)/.test(text)) return 'monsoon';
  if (/(srinagar|kashmir|gulmarg|valley)/.test(text)) return 'valley';
  return 'generic';
}

export function sortTripsForDisplay(trips: Trip[]): Trip[] {
  return [...trips].sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === 'active' ? -1 : 1;
    }
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

export function extractJoinCode(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';

  if (trimmed.includes('/') || trimmed.includes('?')) {
    try {
      const normalized = trimmed.startsWith('http')
        ? trimmed
        : `https://tripsplit.local/${trimmed.replace(/^\/+/, '')}`;
      const url = new URL(normalized);
      const queryCode = url.searchParams.get('trip') || url.searchParams.get('code');
      if (queryCode) return queryCode.trim().toUpperCase();

      const segments = url.pathname.split('/').filter(Boolean);
      const lastSegment = segments[segments.length - 1];
      if (lastSegment) return lastSegment.trim().toUpperCase();
    } catch {
      // Fall through to raw token parsing
    }
  }

  return trimmed.toUpperCase();
}

export const tripRepository = {
  getTrips(): Trip[] {
    ensureSeeded();
    const allTrips = safeReadJson<Trip[]>(STORAGE_KEYS.trips, []);
    const hiddenIds = new Set(this.getHiddenTripIds());
    const visible = allTrips.filter((t) => !hiddenIds.has(t.id));
    return sortTripsForDisplay(visible);
  },

  getTripById(tripId: string): Trip | null {
    ensureSeeded();
    const allTrips = safeReadJson<Trip[]>(STORAGE_KEYS.trips, []);
    return allTrips.find((t) => t.id.toUpperCase() === tripId.toUpperCase()) ?? null;
  },

  createTrip(input: CreateTripInput): Trip {
    ensureSeeded();
    const existing = safeReadJson<Trip[]>(STORAGE_KEYS.trips, []);
    let id = generateTripId(input.name);
    while (existing.some((t) => t.id === id)) {
      id = generateTripId(input.name);
    }

    const newTrip: Trip = {
      id,
      name: input.name.trim(),
      startLocation: input.startLocation.trim(),
      endLocation: input.endLocation.trim(),
      maxTravellers: input.maxTravellers,
      currentTravellers: 1,
      status: 'active',
      startDate: input.startDate,
      endDate: input.endDate,
      baseCurrency: input.baseCurrency || 'INR',
      adminUsername: CURRENT_USER.username,
      theme: inferTheme(input.startLocation, input.endLocation, input.name),
      createdAt: new Date().toISOString(),
    };

    const next = [newTrip, ...existing];
    safeWriteJson(STORAGE_KEYS.trips, next);
    return newTrip;
  },

  getPersonalLabels(): Record<string, string> {
    return safeReadJson<Record<string, string>>(STORAGE_KEYS.personalLabels, {});
  },

  setPersonalLabel(tripId: string, label: string): Record<string, string> {
    const current = this.getPersonalLabels();
    const trimmed = label.trim();
    const next = { ...current };
    if (trimmed) {
      next[tripId] = trimmed;
    } else {
      delete next[tripId];
    }
    safeWriteJson(STORAGE_KEYS.personalLabels, next);
    return next;
  },

  getHiddenTripIds(): string[] {
    return safeReadJson<string[]>(STORAGE_KEYS.hiddenIds, []);
  },

  hideTrip(tripId: string): string[] {
    const current = this.getHiddenTripIds();
    if (current.includes(tripId)) return current;
    const next = [...current, tripId];
    safeWriteJson(STORAGE_KEYS.hiddenIds, next);
    return next;
  },

  restoreTrip(tripId: string): string[] {
    const current = this.getHiddenTripIds();
    const next = current.filter((id) => id !== tripId);
    safeWriteJson(STORAGE_KEYS.hiddenIds, next);
    return next;
  },

  resolveJoinInput(rawInput: string): JoinResolution {
    ensureSeeded();
    const code = extractJoinCode(rawInput);
    if (!code) return { status: 'invalid' };

    // 1. Check if it matches an approved saved trip (no duplicate created)
    const existingTrip = this.getTripById(code);
    if (existingTrip) {
      // Ensure it is visible in My Trips if it was previously hidden
      this.restoreTrip(existingTrip.id);
      return { status: 'approved', trip: existingTrip };
    }

    // 2. Check if it matches a pending approval preview trip
    if (PENDING_JOIN_TRIPS[code]) {
      return { status: 'pending', preview: PENDING_JOIN_TRIPS[code] };
    }

    return { status: 'invalid' };
  },

  getPendingPreview(tripId: string): JoinPreviewTrip | null {
    return PENDING_JOIN_TRIPS[tripId.toUpperCase()] ?? null;
  },

  getTheme(): ThemeMode {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEYS.theme);
      return stored === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  },

  setTheme(theme: ThemeMode): void {
    try {
      window.localStorage.setItem(STORAGE_KEYS.theme, theme);
    } catch {
      // Ignore storage errors
    }
  },

  setOnlineSession(
    userId: string | null,
    username: string | null,
    supabase: SupabaseClient | null
  ): void {
    activeOnlineUserId = userId;
    activeOnlineUsername = username;
    activeOnlineSupabase = supabase;
  },

  isOnlineMode(): boolean {
    return Boolean(activeOnlineUserId && activeOnlineSupabase);
  },

  getOnlineSupabase(): SupabaseClient | null {
    return activeOnlineSupabase;
  },

  getCurrentUsername(): string {
    if (activeOnlineUsername) return activeOnlineUsername.replace(/^@+/, '');
    return this.getCurrentViewerId();
  },

  getBrowserOnlyTripsCount(): number {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEYS.trips);
      if (!raw) return 0;
      const parsed = JSON.parse(raw) as Trip[];
      return Array.isArray(parsed) ? parsed.length : 0;
    } catch {
      return 0;
    }
  },

  hydrateOnlineSnapshot(snapshot: OnlineSnapshot): void {
    if (!activeOnlineUserId) return;
    safeWriteJson(STORAGE_KEYS.trips, snapshot.trips);
    safeWriteJson(STORAGE_KEYS.crew, snapshot.crewByTrip);
    safeWriteJson(
      STORAGE_KEYS.expenses,
      Object.values(snapshot.expensesByTrip).flat()
    );
    safeWriteJson(
      STORAGE_KEYS.settlements,
      Object.values(snapshot.settlementsByTrip).flat()
    );
    safeWriteJson(
      STORAGE_KEYS.notices,
      Object.values(snapshot.noticesByTrip).flat()
    );
    safeWriteJson(
      STORAGE_KEYS.todos,
      Object.values(snapshot.todosByTrip).flat()
    );
    const notesObj: Record<string, string> = {};
    for (const [k, content] of Object.entries(snapshot.notesByKey)) {
      const [tripId, uid] = k.split(':');
      if (tripId && uid) {
        notesObj[`${uid}::${tripId}`] = content;
      }
    }
    safeWriteJson(STORAGE_KEYS.privateNotes, notesObj);
  },

  getCurrentViewerId(): string {
    if (activeOnlineUserId) return activeOnlineUserId;
    try {
      const params = new URLSearchParams(window.location.search);
      const viewer = params.get('viewer')?.trim();
      if (viewer) return viewer.replace(/^@/, '').toLowerCase();
    } catch {
      // Ignore URL parse errors
    }
    return CURRENT_USER.username;
  },

  // Private Notepad: one note per (userId, tripId)
  getPrivateNote(tripId: string, userId: string = tripRepository.getCurrentViewerId()): string {
    const allNotes = safeReadJson<Record<string, string>>(STORAGE_KEYS.privateNotes, {});
    return allNotes[`${userId}::${tripId}`] ?? '';
  },

  savePrivateNote(
    tripId: string,
    text: string,
    userId: string = tripRepository.getCurrentViewerId()
  ): void {
    const allNotes = safeReadJson<Record<string, string>>(STORAGE_KEYS.privateNotes, {});
    allNotes[`${userId}::${tripId}`] = text;
    safeWriteJson(STORAGE_KEYS.privateNotes, allNotes);
    if (activeOnlineSupabase && activeOnlineUserId) {
      void activeOnlineSupabase.from('trip_notes').upsert(
        {
          trip_id: tripId,
          user_id: activeOnlineUserId,
          content: text,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'trip_id,user_id' }
      );
    }
  },

  // Trip To-do List: scoped per tripId
  getTodos(tripId: string): TripTodoItem[] {
    const allTodos = safeReadJson<TripTodoItem[]>(STORAGE_KEYS.todos, []);
    return allTodos.filter((item) => item.tripId === tripId);
  },

  addTodo(tripId: string, rawText: string): TripTodoItem[] {
    const text = rawText.trim();
    if (!text) return this.getTodos(tripId);
    const allTodos = safeReadJson<TripTodoItem[]>(STORAGE_KEYS.todos, []);
    const newItem: TripTodoItem = {
      id: `todo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tripId,
      text,
      completed: false,
      createdAt: new Date().toISOString(),
    };
    safeWriteJson(STORAGE_KEYS.todos, [...allTodos, newItem]);
    if (activeOnlineSupabase && activeOnlineUserId) {
      void activeOnlineSupabase.from('trip_todos').insert({
        id: newItem.id,
        trip_id: tripId,
        text: newItem.text,
        completed: newItem.completed,
        created_by: activeOnlineUserId,
        created_at: newItem.createdAt,
      });
    }
    return this.getTodos(tripId);
  },

  toggleTodo(tripId: string, todoId: string): TripTodoItem[] {
    const allTodos = safeReadJson<TripTodoItem[]>(STORAGE_KEYS.todos, []);
    let toggledVal: boolean | null = null;
    const next = allTodos.map((item) => {
      if (item.id === todoId && item.tripId === tripId) {
        toggledVal = !item.completed;
        return { ...item, completed: toggledVal };
      }
      return item;
    });
    safeWriteJson(STORAGE_KEYS.todos, next);
    if (activeOnlineSupabase && toggledVal !== null) {
      void activeOnlineSupabase
        .from('trip_todos')
        .update({ completed: toggledVal })
        .eq('id', todoId)
        .eq('trip_id', tripId);
    }
    return this.getTodos(tripId);
  },

  deleteTodo(tripId: string, todoId: string): TripTodoItem[] {
    const allTodos = safeReadJson<TripTodoItem[]>(STORAGE_KEYS.todos, []);
    const next = allTodos.filter((item) => !(item.id === todoId && item.tripId === tripId));
    safeWriteJson(STORAGE_KEYS.todos, next);
    if (activeOnlineSupabase) {
      void activeOnlineSupabase.from('trip_todos').delete().eq('id', todoId).eq('trip_id', tripId);
    }
    return this.getTodos(tripId);
  },

  // Trip Bulletin Notices: scoped per tripId, oldest first
  getNotices(tripId: string): TripNotice[] {
    const allNotices = safeReadJson<TripNotice[]>(STORAGE_KEYS.notices, []);
    return allNotices
      .filter((n) => n.tripId === tripId)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  },

  publishNotice(
    tripId: string,
    rawBody: string,
    authorId: string = tripRepository.getCurrentViewerId()
  ): TripNotice | null {
    const body = rawBody.trim();
    if (!body) return null;
    const allNotices = safeReadJson<TripNotice[]>(STORAGE_KEYS.notices, []);
    const newNotice: TripNotice = {
      id: `notice-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tripId,
      authorId,
      body,
      createdAt: new Date().toISOString(),
    };
    safeWriteJson(STORAGE_KEYS.notices, [...allNotices, newNotice]);
    if (activeOnlineSupabase && activeOnlineUserId) {
      void activeOnlineSupabase.from('trip_notices').insert({
        id: newNotice.id,
        trip_id: tripId,
        author_id: activeOnlineUserId,
        body: newNotice.body,
        created_at: newNotice.createdAt,
      });
    }
    return newNotice;
  },

  deleteNotice(
    tripId: string,
    noticeId: string,
    viewerId: string = tripRepository.getCurrentViewerId()
  ): TripNotice[] {
    const allNotices = safeReadJson<TripNotice[]>(STORAGE_KEYS.notices, []);
    const next = allNotices.filter(
      (n) => !(n.id === noticeId && n.tripId === tripId && n.authorId === viewerId)
    );
    safeWriteJson(STORAGE_KEYS.notices, next);
    if (activeOnlineSupabase) {
      void activeOnlineSupabase.from('trip_notices').delete().eq('id', noticeId).eq('trip_id', tripId);
    }
    return this.getNotices(tripId);
  },

  // Crew Roster: scoped per tripId, repeating 5-color index
  getCrew(tripId: string): TripCrewMember[] {
    const allCrew = safeReadJson<TripCrewMember[]>(STORAGE_KEYS.crew, []);
    const existing = allCrew.filter((m) => m.tripId === tripId);
    if (existing.length > 0) return existing;

    const trip = this.getTripById(tripId);
    if (!trip) return [];

    const defaultAccounts = [
      { userId: trip.adminUsername, name: `@${trip.adminUsername}` },
      { userId: 'rohan', name: '@rohan' },
      { userId: 'meera', name: '@meera' },
      { userId: 'kabir', name: '@kabir' },
      { userId: 'naina', name: '@naina' },
    ];
    const count = Math.max(1, Math.min(trip.currentTravellers, defaultAccounts.length));
    const seeded: TripCrewMember[] = Array.from({ length: count }, (_, idx) => ({
      id: `crew-${tripId}-${idx + 1}`,
      tripId,
      userId: defaultAccounts[idx].userId,
      name: defaultAccounts[idx].name,
      colorIndex: idx % 5,
      isAdmin: idx === 0,
      isAccountMember: true,
      joinedAt: trip.createdAt,
      createdAt: trip.createdAt,
    }));

    safeWriteJson(STORAGE_KEYS.crew, [...allCrew, ...seeded]);
    return seeded;
  },

  addCrewMember(tripId: string, rawName: string): { members: TripCrewMember[]; error?: string } {
    const name = rawName.trim();
    const current = this.getCrew(tripId);
    if (!name) return { members: current };

    const trip = this.getTripById(tripId);
    if (trip && current.length >= trip.maxTravellers) {
      return {
        members: current,
        error: `Trip is at maximum capacity (${trip.maxTravellers} travellers).`,
      };
    }

    const nowIso = new Date().toISOString();
    const nextMember: TripCrewMember = {
      id: `crew-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tripId,
      name,
      colorIndex: current.length % 5,
      joinedAt: nowIso,
      createdAt: nowIso,
    };

    const allCrew = safeReadJson<TripCrewMember[]>(STORAGE_KEYS.crew, []);
    safeWriteJson(STORAGE_KEYS.crew, [...allCrew, nextMember]);

    // Keep trip.currentTravellers in sync
    if (trip) {
      const allTrips = safeReadJson<Trip[]>(STORAGE_KEYS.trips, []);
      const updatedTrips = allTrips.map((t) =>
        t.id === tripId ? { ...t, currentTravellers: current.length + 1 } : t
      );
      safeWriteJson(STORAGE_KEYS.trips, updatedTrips);
    }

    return { members: [...current, nextMember] };
  },

  // Active Crew only: Admin + real joined accounts that have not left
  getActiveCrew(tripId: string): TripCrewMember[] {
    return this.getCrew(tripId).filter(
      (m) => !m.leftAt && (m.isAdmin || m.isAccountMember || m.name.startsWith('@'))
    );
  },

  previewTripByCode(rawInput: string): {
    status: 'ok' | 'invalid' | 'closed' | 'full';
    preview?: JoinPreviewTrip;
    trip?: Trip;
    error?: string;
  } {
    ensureSeeded();
    const code = extractJoinCode(rawInput);
    if (!code) {
      return { status: 'invalid', error: 'Enter a trip code or invite link.' };
    }

    const existingTrip = this.getTripById(code);
    if (existingTrip) {
      const activeCount = this.getActiveCrew(existingTrip.id).length;
      if (existingTrip.status === 'completed') {
        return {
          status: 'closed',
          trip: existingTrip,
          error: 'This trip is closed and no longer accepting new members.',
        };
      }
      if (activeCount >= existingTrip.maxTravellers) {
        return {
          status: 'full',
          trip: existingTrip,
          error: `This trip is full (${activeCount}/${existingTrip.maxTravellers} travellers).`,
        };
      }
      return {
        status: 'ok',
        trip: existingTrip,
        preview: {
          id: existingTrip.id,
          name: existingTrip.name,
          startLocation: existingTrip.startLocation,
          endLocation: existingTrip.endLocation,
          adminUsername: existingTrip.adminUsername,
          currentTravellers: activeCount,
          maxTravellers: existingTrip.maxTravellers,
          startDate: existingTrip.startDate,
          endDate: existingTrip.endDate,
          baseCurrency: existingTrip.baseCurrency,
        },
      };
    }

    const sample = PENDING_JOIN_TRIPS[code];
    if (sample) {
      return { status: 'ok', preview: sample };
    }

    return {
      status: 'invalid',
      error: `We couldn’t find a trip for "${code}". Try GOA-2026 or RAJ-101.`,
    };
  },

  joinTripImmediately(
    rawInput: string,
    displayName: string,
    viewerId: string = tripRepository.getCurrentViewerId()
  ): { ok: true; trip: Trip } | { ok: false; error: string } {
    ensureSeeded();
    const code = extractJoinCode(rawInput);
    if (!code) return { ok: false, error: 'Enter a valid join code.' };

    let targetTrip = this.getTripById(code);
    const sample = PENDING_JOIN_TRIPS[code];

    if (!targetTrip && sample) {
      // Materialize the sample open trip into localStorage on first join
      const allTrips = safeReadJson<Trip[]>(STORAGE_KEYS.trips, []);
      targetTrip = {
        id: sample.id,
        name: sample.name,
        startLocation: sample.startLocation,
        endLocation: sample.endLocation,
        maxTravellers: sample.maxTravellers,
        currentTravellers: sample.currentTravellers,
        status: 'active',
        startDate: sample.startDate,
        endDate: sample.endDate,
        baseCurrency: sample.baseCurrency,
        adminUsername: sample.adminUsername,
        theme: inferTheme(sample.startLocation, sample.endLocation, sample.name),
        createdAt: new Date().toISOString(),
      };
      safeWriteJson(STORAGE_KEYS.trips, [targetTrip, ...allTrips]);
    }

    if (!targetTrip) {
      return { ok: false, error: `Invalid join code "${code}".` };
    }

    if (targetTrip.status === 'completed') {
      return { ok: false, error: 'This trip is closed.' };
    }

    const tripCrew = this.getCrew(targetTrip.id);
    const normalizedHandle = `@${viewerId}`.toLowerCase();

    // Check if already an active member (do not add duplicate)
    const existingActive = tripCrew.find(
      (m) =>
        !m.leftAt &&
        (m.userId?.toLowerCase() === viewerId.toLowerCase() ||
          m.name.toLowerCase() === normalizedHandle)
    );
    if (existingActive) {
      this.restoreTrip(targetTrip.id);
      return { ok: true, trip: targetTrip };
    }

    const activeCrew = this.getActiveCrew(targetTrip.id);
    if (activeCrew.length >= targetTrip.maxTravellers) {
      return {
        ok: false,
        error: `This trip is full (${activeCrew.length}/${targetTrip.maxTravellers} travellers).`,
      };
    }

    const nowIso = new Date().toISOString();
    const cleanDisplay = displayName.trim() || `@${viewerId}`;
    const newMember: TripCrewMember = {
      id: `crew-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tripId: targetTrip.id,
      userId: viewerId,
      name: cleanDisplay,
      colorIndex: tripCrew.length % 5,
      isAdmin: false,
      isAccountMember: true,
      joinedAt: nowIso,
      createdAt: nowIso,
    };

    const currentStoredCrew = safeReadJson<TripCrewMember[]>(STORAGE_KEYS.crew, []);
    // Ensure seeded crew is persisted before appending
    const existingTripIds = new Set(currentStoredCrew.map((c) => c.id));
    const missingSeeded = tripCrew.filter((c) => !existingTripIds.has(c.id));
    safeWriteJson(STORAGE_KEYS.crew, [...currentStoredCrew, ...missingSeeded, newMember]);

    // Sync currentTravellers
    const allTrips = safeReadJson<Trip[]>(STORAGE_KEYS.trips, []);
    const updatedTrips = allTrips.map((t) =>
      t.id === targetTrip!.id ? { ...t, currentTravellers: activeCrew.length + 1 } : t
    );
    safeWriteJson(STORAGE_KEYS.trips, updatedTrips);
    this.restoreTrip(targetTrip.id);

    return {
      ok: true,
      trip: updatedTrips.find((t) => t.id === targetTrip!.id) ?? targetTrip,
    };
  },

  removeCrewMember(
    tripId: string,
    memberId: string,
    actorViewerId: string = tripRepository.getCurrentViewerId()
  ): { members: TripCrewMember[]; error?: string } {
    const trip = this.getTripById(tripId);
    if (!trip || trip.adminUsername.toLowerCase() !== actorViewerId.toLowerCase()) {
      return {
        members: this.getActiveCrew(tripId),
        error: 'Only the Trip Admin can remove crew members.',
      };
    }

    const allCrew = safeReadJson<TripCrewMember[]>(STORAGE_KEYS.crew, []);
    const target = allCrew.find((m) => m.id === memberId && m.tripId === tripId);
    if (!target || target.isAdmin) {
      return { members: this.getActiveCrew(tripId) };
    }

    // Soft-leave: preserve past expenses/settlements, record leftAt timestamp
    const nowIso = new Date().toISOString();
    const nextAll = allCrew.map((m) =>
      m.id === memberId && m.tripId === tripId ? { ...m, leftAt: nowIso } : m
    );
    safeWriteJson(STORAGE_KEYS.crew, nextAll);

    const nextActive = nextAll.filter(
      (m) => m.tripId === tripId && !m.leftAt && (m.isAdmin || m.isAccountMember || m.name.startsWith('@'))
    );
    const allTrips = safeReadJson<Trip[]>(STORAGE_KEYS.trips, []);
    const updatedTrips = allTrips.map((t) =>
      t.id === tripId ? { ...t, currentTravellers: Math.max(1, nextActive.length) } : t
    );
    safeWriteJson(STORAGE_KEYS.trips, updatedTrips);

    return { members: nextActive };
  },

  isViewerRemovedFromTrip(
    tripId: string,
    viewerId: string = tripRepository.getCurrentViewerId()
  ): boolean {
    const allCrew = safeReadJson<TripCrewMember[]>(STORAGE_KEYS.crew, []);
    const forTrip = allCrew.filter((m) => m.tripId === tripId);
    const matching = forTrip.filter(
      (m) =>
        m.userId?.toLowerCase() === viewerId.toLowerCase() ||
        m.name.toLowerCase() === `@${viewerId}`.toLowerCase()
    );
    if (matching.length === 0) return false;
    return matching.every((m) => Boolean(m.leftAt));
  },

  updateMaxTravellers(tripId: string, newMax: number): { trip: Trip | null; error?: string } {
    const activeCrew = this.getActiveCrew(tripId);
    if (!Number.isInteger(newMax) || newMax < activeCrew.length || newMax > 50) {
      return {
        trip: this.getTripById(tripId),
        error: `Enter a number between ${activeCrew.length} and 50.`,
      };
    }

    const allTrips = safeReadJson<Trip[]>(STORAGE_KEYS.trips, []);
    const updatedTrips = allTrips.map((t) =>
      t.id === tripId ? { ...t, maxTravellers: newMax } : t
    );
    safeWriteJson(STORAGE_KEYS.trips, updatedTrips);
    return { trip: updatedTrips.find((t) => t.id === tripId) ?? null };
  },

  // Route Stop Insertion (shared with Main Trip horizontal map)
  insertStopAtSegment(
    tripId: string,
    segmentIndex: number,
    rawName: string
  ): { trip: Trip | null; insertedStopId?: string } {
    const name = rawName.trim();
    const trip = this.getTripById(tripId);
    if (!trip || !name) return { trip };

    const currentStops = trip.stops ?? [];
    // Determine inherited mode from the segment being split:
    // Segment i connects node[i] -> node[i+1].
    // node[0] = start, node[1..k] = currentStops[0..k-1], node[k+1] = finish.
    let inheritedMode: TravelLegMode = 'car';
    if (segmentIndex < currentStops.length && currentStops[segmentIndex]?.mode) {
      inheritedMode = currentStops[segmentIndex].mode!;
    } else if (currentStops.length > 0 && currentStops[currentStops.length - 1]?.mode) {
      inheritedMode = currentStops[currentStops.length - 1].mode!;
    }

    const newStop: TripStop = {
      id: `stop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      mode: inheritedMode,
    };

    const nextStops = [...currentStops];
    const insertAt = Math.max(0, Math.min(segmentIndex, nextStops.length));
    nextStops.splice(insertAt, 0, newStop);

    const allTrips = safeReadJson<Trip[]>(STORAGE_KEYS.trips, []);
    const updatedTrips = allTrips.map((t) =>
      t.id === tripId ? { ...t, stops: nextStops } : t
    );
    safeWriteJson(STORAGE_KEYS.trips, updatedTrips);

    if (activeOnlineSupabase) {
      void activeOnlineSupabase
        .from('trips')
        .update({ stops: nextStops, updated_at: new Date().toISOString() })
        .eq('id', tripId);
    }

    return {
      trip: updatedTrips.find((t) => t.id === tripId) ?? null,
      insertedStopId: newStop.id,
    };
  },

  // Expenses: Group & Personal (scoped per tripId; personal scoped per ownerId)
  getGroupExpenses(tripId: string): TripExpense[] {
    const all = safeReadJson<TripExpense[]>(STORAGE_KEYS.expenses, []);
    return all
      .filter((e) => e.tripId === tripId && e.scope === 'group')
      .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
  },

  getPersonalExpenses(
    tripId: string,
    ownerId: string = tripRepository.getCurrentViewerId()
  ): TripExpense[] {
    const all = safeReadJson<TripExpense[]>(STORAGE_KEYS.expenses, []);
    return all
      .filter((e) => e.tripId === tripId && e.scope === 'personal' && e.ownerId === ownerId)
      .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
  },

  saveExpense(
    expense: Omit<TripExpense, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): TripExpense {
    const all = safeReadJson<TripExpense[]>(STORAGE_KEYS.expenses, []);
    const nowIso = new Date().toISOString();

    if (expense.id) {
      const existing = all.find((e) => e.id === expense.id && e.tripId === expense.tripId);
      if (existing) {
        const updated: TripExpense = {
          ...existing,
          ...expense,
          id: existing.id,
          createdAt: existing.createdAt,
          updatedAt: nowIso,
        };
        safeWriteJson(
          STORAGE_KEYS.expenses,
          all.map((e) => (e.id === existing.id ? updated : e))
        );
        if (activeOnlineSupabase) {
          void activeOnlineSupabase.from('trip_expenses').upsert({
            id: updated.id,
            trip_id: updated.tripId,
            scope: updated.scope,
            owner_id: updated.ownerId,
            payload: updated,
            updated_at: nowIso,
          });
        }
        return updated;
      }
    }

    const created: TripExpense = {
      ...expense,
      id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    safeWriteJson(STORAGE_KEYS.expenses, [created, ...all]);
    if (activeOnlineSupabase) {
      void activeOnlineSupabase.from('trip_expenses').insert({
        id: created.id,
        trip_id: created.tripId,
        scope: created.scope,
        owner_id: created.ownerId,
        payload: created,
        created_at: nowIso,
        updated_at: nowIso,
      });
    }
    return created;
  },

  requestGroupExpenseDeletion(tripId: string, expenseId: string, requesterId: string): void {
    const all = safeReadJson<TripExpense[]>(STORAGE_KEYS.expenses, []);
    const next = all.map((e) =>
      e.id === expenseId && e.tripId === tripId && e.scope === 'group'
        ? {
            ...e,
            deletionRequest: {
              requestedBy: requesterId,
              requestedAt: new Date().toISOString(),
              status: 'pending' as const,
            },
          }
        : e
    );
    safeWriteJson(STORAGE_KEYS.expenses, next);
  },

  declineGroupExpenseDeletion(tripId: string, expenseId: string): void {
    const all = safeReadJson<TripExpense[]>(STORAGE_KEYS.expenses, []);
    const next = all.map((e) =>
      e.id === expenseId && e.tripId === tripId && e.deletionRequest
        ? {
            ...e,
            deletionRequest: {
              ...e.deletionRequest,
              status: 'declined' as const,
            },
          }
        : e
    );
    safeWriteJson(STORAGE_KEYS.expenses, next);
  },

  finalizeGroupExpenseDeletion(tripId: string, expenseId: string, actorId: string): void {
    const all = safeReadJson<TripExpense[]>(STORAGE_KEYS.expenses, []);
    const target = all.find(
      (e) => e.id === expenseId && e.tripId === tripId && e.scope === 'group'
    );
    if (!target) return;

    // Remove the shared expense
    safeWriteJson(
      STORAGE_KEYS.expenses,
      all.filter((e) => e.id !== expenseId)
    );
    if (activeOnlineSupabase) {
      void activeOnlineSupabase.from('trip_expenses').delete().eq('id', expenseId).eq('trip_id', tripId);
    }

    // Idempotent Bulletin notice: never post twice for the same expenseId
    const audited = safeReadJson<string[]>(STORAGE_KEYS.deletedExpenseAudit, []);
    if (audited.includes(expenseId)) return;
    safeWriteJson(STORAGE_KEYS.deletedExpenseAudit, [...audited, expenseId]);

    const trip = this.getTripById(tripId);
    const currency = target.currency ?? trip?.baseCurrency ?? 'INR';
    const amountLabel = formatMinorCurrency(target.amountMinor, currency);
    const now = new Date();
    const datePart = now.toLocaleDateString('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
    });
    const timePart = now
      .toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      })
      .toLowerCase();

    const body = `@${actorId} approved removal of ${target.title} · ${amountLabel} · ${datePart}, ${timePart}.`;
    this.publishNotice(tripId, body, actorId);
  },

  deletePersonalExpense(
    tripId: string,
    expenseId: string,
    ownerId: string = tripRepository.getCurrentViewerId()
  ): void {
    const all = safeReadJson<TripExpense[]>(STORAGE_KEYS.expenses, []);
    safeWriteJson(
      STORAGE_KEYS.expenses,
      all.filter(
        (e) =>
          !(
            e.id === expenseId &&
            e.tripId === tripId &&
            e.scope === 'personal' &&
            e.ownerId === ownerId
          )
      )
    );
    if (activeOnlineSupabase) {
      void activeOnlineSupabase.from('trip_expenses').delete().eq('id', expenseId).eq('trip_id', tripId);
    }
  },

  // Settlement Payments (persisted per tripId)
  getSettlementPayments(tripId: string): TripSettlementPayment[] {
    const all = safeReadJson<TripSettlementPayment[]>(STORAGE_KEYS.settlements, []);
    return all
      .filter((p) => p.tripId === tripId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  recordSettlementPayment(input: {
    tripId: string;
    fromMemberId: string;
    fromMemberName: string;
    toMemberId: string;
    toMemberName: string;
    amountMinor: number;
    createdByViewerId: string;
  }): TripSettlementPayment | null {
    if (input.amountMinor <= 0) return null;
    const all = safeReadJson<TripSettlementPayment[]>(STORAGE_KEYS.settlements, []);
    const payment: TripSettlementPayment = {
      id: `settle-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tripId: input.tripId,
      fromMemberId: input.fromMemberId,
      fromMemberName: input.fromMemberName,
      toMemberId: input.toMemberId,
      toMemberName: input.toMemberName,
      amountMinor: input.amountMinor,
      status: 'awaiting_confirmation',
      createdByViewerId: input.createdByViewerId,
      createdAt: new Date().toISOString(),
    };
    safeWriteJson(STORAGE_KEYS.settlements, [payment, ...all]);
    if (activeOnlineSupabase) {
      void activeOnlineSupabase.from('trip_settlements').insert({
        id: payment.id,
        trip_id: payment.tripId,
        from_user_id: payment.fromMemberId,
        to_user_id: payment.toMemberId,
        from_confirmed: false,
        to_confirmed: false,
        payload: payment,
        created_at: payment.createdAt,
        updated_at: payment.createdAt,
      });
    }
    return payment;
  },

  confirmSettlementPayment(
    tripId: string,
    paymentId: string,
    confirmedByViewerId: string
  ): TripSettlementPayment[] {
    const all = safeReadJson<TripSettlementPayment[]>(STORAGE_KEYS.settlements, []);
    const next = all.map((p) => {
      if (p.id === paymentId && p.tripId === tripId && p.status === 'awaiting_confirmation') {
        return {
          ...p,
          status: 'confirmed' as const,
          confirmedByViewerId,
          confirmedAt: new Date().toISOString(),
        };
      }
      return p;
    });
    safeWriteJson(STORAGE_KEYS.settlements, next);
    return this.getSettlementPayments(tripId);
  },

  // Journey Location & Mode Updates (shared with Main Trip & Destination)
  updateTripLocation(
    tripId: string,
    target: 'start' | 'finish' | string,
    updates: {
      name: string;
      placeId?: string;
      formattedAddress?: string;
      lat?: number;
      lng?: number;
    }
  ): Trip | null {
    const allTrips = safeReadJson<Trip[]>(STORAGE_KEYS.trips, []);
    const updatedTrips = allTrips.map((t) => {
      if (t.id !== tripId) return t;
      if (target === 'start') {
        return {
          ...t,
          startLocation: updates.name.trim(),
          startPlaceId: updates.placeId,
          startFormattedAddress: updates.formattedAddress,
          startLat: updates.lat,
          startLng: updates.lng,
        };
      }
      if (target === 'finish') {
        return {
          ...t,
          endLocation: updates.name.trim(),
          endPlaceId: updates.placeId,
          endFormattedAddress: updates.formattedAddress,
          endLat: updates.lat,
          endLng: updates.lng,
        };
      }
      return {
        ...t,
        stops: (t.stops ?? []).map((s) =>
          s.id === target
            ? {
                ...s,
                name: updates.name.trim(),
                placeId: updates.placeId,
                formattedAddress: updates.formattedAddress,
                lat: updates.lat,
                lng: updates.lng,
              }
            : s
        ),
      };
    });
    safeWriteJson(STORAGE_KEYS.trips, updatedTrips);
    const updatedTrip = updatedTrips.find((t) => t.id === tripId) ?? null;
    if (activeOnlineSupabase && updatedTrip) {
      void activeOnlineSupabase
        .from('trips')
        .update({
          start_location: updatedTrip.startLocation,
          end_location: updatedTrip.endLocation,
          stops: updatedTrip.stops ?? [],
          updated_at: new Date().toISOString(),
        })
        .eq('id', tripId);
    }
    return updatedTrip;
  },

  updateLegTravelMode(
    tripId: string,
    target: 'finish' | string,
    mode: TravelLegMode
  ): Trip | null {
    const allTrips = safeReadJson<Trip[]>(STORAGE_KEYS.trips, []);
    const updatedTrips = allTrips.map((t) => {
      if (t.id !== tripId) return t;
      if (target === 'finish') {
        return { ...t, endMode: mode };
      }
      return {
        ...t,
        stops: (t.stops ?? []).map((s) => (s.id === target ? { ...s, mode } : s)),
      };
    });
    safeWriteJson(STORAGE_KEYS.trips, updatedTrips);
    const updatedTrip = updatedTrips.find((t) => t.id === tripId) ?? null;
    if (activeOnlineSupabase && updatedTrip) {
      void activeOnlineSupabase
        .from('trips')
        .update({
          stops: updatedTrip.stops ?? [],
          updated_at: new Date().toISOString(),
        })
        .eq('id', tripId);
    }
    return updatedTrip;
  },
};
