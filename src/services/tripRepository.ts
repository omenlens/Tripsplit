import type { SupabaseClient } from '@supabase/supabase-js';
import {
  CURRENT_USER,
  INITIAL_TRIPS_SEED,
  PENDING_JOIN_TRIPS,
} from '../data/mockTrips';
import { formatMinorCurrency } from '../utils/currency';
import { serializeStopsForDb, type OnlineSnapshot } from './onlineSync';
import type {
  CreateTripInput,
  JoinPreviewTrip,
  RouteIllustrationTheme,
  ThemeMode,
  TravelLegMode,
  Trip,
  TripCrewHistoryEvent,
  TripCrewMember,
  TripExpense,
  TripMemoryItem,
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
  memories: 'tripsplit.v1.memories',
  crew: 'tripsplit.v1.crew',
  crewHistory: 'tripsplit.v1.crew_history',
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
  // Only isolate per-user cache when Supabase online sync is active;
  // when running locally without Supabase, share localStorage so multi-user join works on localhost.
  if (!activeOnlineUserId || !activeOnlineSupabase) return key;
  if (key === STORAGE_KEYS.theme) return key;
  return `${key}::online::${activeOnlineUserId}`;
}

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(resolveStorageKey(key));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(fallback) && !Array.isArray(parsed)) {
      if (parsed && typeof parsed === 'object') {
        return Object.values(parsed as Record<string, unknown>).flat() as unknown as T;
      }
      return fallback;
    }
    return parsed as T;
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
  // Never seed mock trips into an authenticated Supabase online account
  if (activeOnlineUserId && activeOnlineSupabase) return;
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
    const visible = allTrips
      .filter((t) => !hiddenIds.has(t.id))
      .map((t) => (t.joinCode ? t : { ...t, joinCode: t.id }));
    return sortTripsForDisplay(visible);
  },

  getTripById(tripId: string): Trip | null {
    ensureSeeded();
    const allTrips = safeReadJson<Trip[]>(STORAGE_KEYS.trips, []);
    const target = tripId.trim().toUpperCase();
    const found =
      allTrips.find(
        (t) =>
          t.id.toUpperCase() === target ||
          (t.joinCode && t.joinCode.toUpperCase() === target)
      ) ?? null;
    return found ? (found.joinCode ? found : { ...found, joinCode: found.id }) : null;
  },

  createTrip(input: CreateTripInput): Trip {
    ensureSeeded();
    const existing = safeReadJson<Trip[]>(STORAGE_KEYS.trips, []);
    let id = generateTripId(input.name);
    while (existing.some((t) => t.id === id)) {
      id = generateTripId(input.name);
    }

    const nowIso = new Date().toISOString();
    const adminId = this.getCurrentViewerId();
    const adminHandle = `@${this.getCurrentUsername().replace(/^@+/, '')}`;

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
      adminUsername: adminId,
      joinCode: id,
      isOpen: true,
      theme: inferTheme(input.startLocation, input.endLocation, input.name),
      createdAt: nowIso,
    };

    const next = [newTrip, ...existing];
    safeWriteJson(STORAGE_KEYS.trips, next);

    // Seed Admin as active crew member immediately (stored as flat TripCrewMember[])
    const allCrew = safeReadJson<TripCrewMember[]>(STORAGE_KEYS.crew, []);
    const adminMember: TripCrewMember = {
      id: `crew-${newTrip.id}-admin`,
      tripId: newTrip.id,
      userId: adminId,
      name: adminHandle,
      colorIndex: 0,
      isAdmin: true,
      isAccountMember: true,
      joinedAt: nowIso,
      createdAt: nowIso,
    };
    safeWriteJson(STORAGE_KEYS.crew, [...allCrew, adminMember]);
    const allHist = safeReadJson<TripCrewHistoryEvent[]>(STORAGE_KEYS.crewHistory, []);
    safeWriteJson(STORAGE_KEYS.crewHistory, [
      ...allHist,
      {
        id: `hist-${newTrip.id}-admin`,
        tripId: newTrip.id,
        memberId: adminMember.id,
        name: adminMember.name,
        colorIndex: 0,
        action: 'joined',
        timestamp: nowIso,
      },
    ]);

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
      if (
        stored === 'jaipur' ||
        stored === 'espresso' ||
        stored === 'kashmir' ||
        stored === 'banaras' ||
        stored === 'coorg'
      ) {
        return stored;
      }
      if (stored === 'light') return 'jaipur';
      if (stored === 'dark') return 'espresso';
      if (
        typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches
      ) {
        return 'espresso';
      }
      return 'jaipur';
    } catch {
      return 'jaipur';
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

  findCrewMemberForViewer(
    crew: TripCrewMember[],
    viewerId: string = tripRepository.getCurrentViewerId(),
    username: string = tripRepository.getCurrentUsername()
  ): TripCrewMember | null {
    const v = viewerId.trim().toLowerCase();
    const u = username.trim().replace(/^@+/, '').toLowerCase();
    return (
      crew.find((m) => m.userId?.toLowerCase() === v) ??
      crew.find((m) => m.name.toLowerCase() === `@${u}` || m.name.toLowerCase() === u) ??
      crew.find((m) => m.name.toLowerCase() === `@${v}` || m.name.toLowerCase() === v) ??
      null
    );
  },

  resolveMemberDisplayName(tripId: string, rawIdOrHandle?: string | null): string {
    const raw = (rawIdOrHandle ?? '').trim();
    if (!raw) return 'Crew member';
    const clean = raw.replace(/^@+/, '');
    const lower = clean.toLowerCase();
    const crew = this.getCrew(tripId);
    const matched = crew.find(
      (m) =>
        m.userId?.toLowerCase() === lower ||
        m.id.toLowerCase() === lower ||
        m.name.replace(/^@+/, '').toLowerCase() === lower
    );
    if (matched) return matched.name.replace(/^@+/, '');
    if (lower === this.getCurrentViewerId().toLowerCase()) {
      return this.getCurrentUsername().replace(/^@+/, '');
    }
    if (/^user_[a-zA-Z0-9]+$/.test(clean)) {
      return 'Crew member';
    }
    return clean;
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
    if (!snapshot.tripsError) {
      safeWriteJson(STORAGE_KEYS.trips, snapshot.trips);
    }
    if (!snapshot.membersError && !snapshot.tripsError) {
      safeWriteJson(STORAGE_KEYS.crew, Object.values(snapshot.crewByTrip).flat());
    }
    if (!snapshot.expensesError && !snapshot.tripsError) {
      safeWriteJson(
        STORAGE_KEYS.expenses,
        Object.values(snapshot.expensesByTrip).flat()
      );
    }
    if (!snapshot.settlementsError && !snapshot.tripsError) {
      safeWriteJson(
        STORAGE_KEYS.settlements,
        Object.values(snapshot.settlementsByTrip).flat()
      );
    }
    if (!snapshot.noticesError && !snapshot.tripsError) {
      safeWriteJson(
        STORAGE_KEYS.notices,
        Object.values(snapshot.noticesByTrip).flat()
      );
    }
    if (!snapshot.todosError && !snapshot.tripsError) {
      safeWriteJson(
        STORAGE_KEYS.todos,
        Object.values(snapshot.todosByTrip).flat()
      );
    }
    if (!snapshot.notesError && !snapshot.tripsError) {
      const notesObj: Record<string, string> = {};
      for (const [k, content] of Object.entries(snapshot.notesByKey)) {
        const [tripId, uid] = k.split(':');
        if (tripId && uid) {
          notesObj[`${uid}::${tripId}`] = content;
        }
      }
      safeWriteJson(STORAGE_KEYS.privateNotes, notesObj);
    }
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

  async savePrivateNote(
    tripId: string,
    text: string,
    userId: string = tripRepository.getCurrentViewerId()
  ): Promise<void> {
    if (activeOnlineSupabase && activeOnlineUserId) {
      const { error } = await activeOnlineSupabase.from('trip_notes').upsert(
        {
          trip_id: tripId,
          user_id: activeOnlineUserId,
          content: text,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'trip_id,user_id' }
      );
      if (error) {
        throw new Error(error.message || 'Could not save private note.');
      }
    }
    const allNotes = safeReadJson<Record<string, string>>(STORAGE_KEYS.privateNotes, {});
    allNotes[`${userId}::${tripId}`] = text;
    safeWriteJson(STORAGE_KEYS.privateNotes, allNotes);
  },

  // Trip To-do List: My (private) & Crew (shared, with assignees + visibility)
  getTodos(tripId: string): TripTodoItem[] {
    const allTodos = safeReadJson<TripTodoItem[]>(STORAGE_KEYS.todos, []);
    const leftAt = this.getViewerLeftAt(tripId);
    const leftMs = leftAt ? new Date(leftAt).getTime() : null;
    return allTodos.filter((item) => {
      if (item.tripId !== tripId) return false;
      if (item.scope !== 'personal' && leftMs !== null && new Date(item.createdAt).getTime() > leftMs) {
        return false;
      }
      return true;
    });
  },

  getMyTodos(
    tripId: string,
    viewerId: string = tripRepository.getCurrentViewerId()
  ): TripTodoItem[] {
    return this.getTodos(tripId).filter(
      (item) => item.scope === 'personal' && item.ownerId === viewerId
    );
  },

  getCrewTodos(
    tripId: string,
    viewerId: string = tripRepository.getCurrentViewerId()
  ): TripTodoItem[] {
    const crew = this.getCrew(tripId);
    const myMember = this.findCrewMemberForViewer(crew, viewerId);
    return this.getTodos(tripId).filter((item) => {
      if (item.scope === 'personal') return false;
      if (item.assigneeScope === 'specific' && item.visibility === 'assigned_only') {
        if (item.ownerId && item.ownerId.toLowerCase() === viewerId.toLowerCase()) return true;
        if (!myMember) return false;
        return (item.assignedMemberIds ?? []).includes(myMember.id);
      }
      return true;
    });
  },

  canEditTodo(
    tripId: string,
    item: TripTodoItem,
    viewerId: string = tripRepository.getCurrentViewerId()
  ): boolean {
    if (item.scope === 'personal') {
      return !item.ownerId || item.ownerId.toLowerCase() === viewerId.toLowerCase();
    }
    if ((item.assigneeScope ?? 'everyone') === 'everyone') {
      return !this.getViewerLeftAt(tripId, viewerId);
    }
    if (this.getViewerLeftAt(tripId, viewerId)) return false;
    const crew = this.getCrew(tripId);
    const myMember = this.findCrewMemberForViewer(crew, viewerId);
    if (!myMember) return false;
    return (item.assignedMemberIds ?? []).includes(myMember.id);
  },

  async addTodo(
    tripId: string,
    input:
      | string
      | {
          text: string;
          scope: 'personal' | 'group';
          assigneeScope?: 'everyone' | 'specific';
          assignedMemberIds?: string[];
          visibility?: 'everyone' | 'assigned_only';
        }
  ): Promise<TripTodoItem[]> {
    const opts = typeof input === 'string' ? { text: input, scope: 'group' as const } : input;
    const text = opts.text.trim();
    if (!text) return this.getTodos(tripId);

    const viewerId = this.getCurrentViewerId();
    const handle = `@${this.getCurrentUsername().replace(/^@+/, '')}`;
    const crew = this.getCrew(tripId);
    const myMember = this.findCrewMemberForViewer(crew, viewerId);

    const allTodos = safeReadJson<TripTodoItem[]>(STORAGE_KEYS.todos, []);
    const newItem: TripTodoItem = {
      id: `todo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tripId,
      text,
      completed: false,
      createdAt: new Date().toISOString(),
      scope: opts.scope,
      ownerId: viewerId,
      createdByMemberId: myMember?.id,
      createdByName: myMember?.name ?? handle,
      createdByColorIndex: myMember?.colorIndex ?? 0,
      assigneeScope: opts.scope === 'group' ? (opts.assigneeScope ?? 'everyone') : undefined,
      assignedMemberIds:
        opts.scope === 'group' && opts.assigneeScope === 'specific'
          ? opts.assignedMemberIds ?? []
          : undefined,
      visibility:
        opts.scope === 'group' && opts.assigneeScope === 'specific'
          ? (opts.visibility ?? 'everyone')
          : 'everyone',
    };

    if (activeOnlineSupabase && activeOnlineUserId) {
      let { error } = await activeOnlineSupabase.from('trip_todos').insert({
        id: newItem.id,
        trip_id: tripId,
        text: newItem.text,
        completed: newItem.completed,
        created_by: activeOnlineUserId,
        scope: newItem.scope,
        owner_id: activeOnlineUserId,
        payload: newItem,
        created_at: newItem.createdAt,
      });
      if (error && /column|schema cache/i.test(error.message || '')) {
        const fallbackRes = await activeOnlineSupabase.from('trip_todos').insert({
          id: newItem.id,
          trip_id: tripId,
          text: newItem.text,
          completed: newItem.completed,
          created_by: activeOnlineUserId,
          created_at: newItem.createdAt,
        });
        error = fallbackRes.error;
      }
      if (error) {
        throw new Error(error.message || 'Could not add to-do item.');
      }
    }
    safeWriteJson(STORAGE_KEYS.todos, [...allTodos, newItem]);
    return this.getTodos(tripId);
  },

  async editTodo(
    tripId: string,
    todoId: string,
    updates: {
      text: string;
      assigneeScope?: 'everyone' | 'specific';
      assignedMemberIds?: string[];
      visibility?: 'everyone' | 'assigned_only';
    }
  ): Promise<TripTodoItem[]> {
    const cleanText = updates.text.trim();
    if (!cleanText) return this.getTodos(tripId);

    const viewerId = this.getCurrentViewerId();
    const handle = `@${this.getCurrentUsername().replace(/^@+/, '')}`;
    const crew = this.getCrew(tripId);
    const myMember = this.findCrewMemberForViewer(crew, viewerId);

    const allTodos = safeReadJson<TripTodoItem[]>(STORAGE_KEYS.todos, []);
    const target = allTodos.find((t) => t.id === todoId && t.tripId === tripId);
    if (!target || !this.canEditTodo(tripId, target, viewerId)) {
      throw new Error('Only members assigned to this to-do can edit it.');
    }

    const nowIso = new Date().toISOString();
    let updatedItem: TripTodoItem | null = null;
    const next = allTodos.map((item) => {
      if (item.id !== todoId || item.tripId !== tripId) return item;
      updatedItem = {
        ...item,
        text: cleanText,
        editedByName: myMember?.name ?? handle,
        editedAt: nowIso,
        ...(item.scope !== 'personal'
          ? {
              assigneeScope: updates.assigneeScope ?? item.assigneeScope ?? 'everyone',
              assignedMemberIds:
                (updates.assigneeScope ?? item.assigneeScope) === 'specific'
                  ? updates.assignedMemberIds ?? item.assignedMemberIds ?? []
                  : undefined,
              visibility:
                (updates.assigneeScope ?? item.assigneeScope) === 'specific'
                  ? updates.visibility ?? item.visibility ?? 'everyone'
                  : 'everyone',
            }
          : {}),
      };
      return updatedItem;
    });

    if (activeOnlineSupabase && updatedItem) {
      let { error } = await activeOnlineSupabase
        .from('trip_todos')
        .update({ text: cleanText, payload: updatedItem })
        .eq('id', todoId)
        .eq('trip_id', tripId);
      if (error && /column|schema cache/i.test(error.message || '')) {
        const fallbackRes = await activeOnlineSupabase
          .from('trip_todos')
          .update({ text: cleanText })
          .eq('id', todoId)
          .eq('trip_id', tripId);
        error = fallbackRes.error;
      }
      if (error) {
        throw new Error(error.message || 'Could not update to-do item.');
      }
    }
    safeWriteJson(STORAGE_KEYS.todos, next);
    return this.getTodos(tripId);
  },

  async toggleTodo(tripId: string, todoId: string): Promise<TripTodoItem[]> {
    const viewerId = this.getCurrentViewerId();
    const handle = `@${this.getCurrentUsername().replace(/^@+/, '')}`;
    const crew = this.getCrew(tripId);
    const myMember = this.findCrewMemberForViewer(crew, viewerId);

    const allTodos = safeReadJson<TripTodoItem[]>(STORAGE_KEYS.todos, []);
    const target = allTodos.find((t) => t.id === todoId && t.tripId === tripId);
    if (!target || !this.canEditTodo(tripId, target, viewerId)) {
      throw new Error('Only members assigned to this to-do can update it.');
    }

    let toggledItem: TripTodoItem | null = null;
    const nowIso = new Date().toISOString();
    const next = allTodos.map((item) => {
      if (item.id === todoId && item.tripId === tripId) {
        const completed = !item.completed;
        toggledItem = {
          ...item,
          completed,
          completedByName: completed ? (myMember?.name ?? handle) : undefined,
          completedAt: completed ? nowIso : undefined,
        };
        return toggledItem;
      }
      return item;
    });
    if (activeOnlineSupabase && toggledItem) {
      const row = toggledItem as TripTodoItem;
      let { error } = await activeOnlineSupabase
        .from('trip_todos')
        .update({ completed: row.completed, payload: row })
        .eq('id', todoId)
        .eq('trip_id', tripId);
      if (error && /column|schema cache/i.test(error.message || '')) {
        const fallbackRes = await activeOnlineSupabase
          .from('trip_todos')
          .update({ completed: row.completed })
          .eq('id', todoId)
          .eq('trip_id', tripId);
        error = fallbackRes.error;
      }
      if (error) {
        throw new Error(error.message || 'Could not update to-do item.');
      }
    }
    safeWriteJson(STORAGE_KEYS.todos, next);
    return this.getTodos(tripId);
  },

  async deleteTodo(tripId: string, todoId: string): Promise<TripTodoItem[]> {
    const viewerId = this.getCurrentViewerId();
    const allTodos = safeReadJson<TripTodoItem[]>(STORAGE_KEYS.todos, []);
    const target = allTodos.find((t) => t.id === todoId && t.tripId === tripId);
    if (!target || !this.canEditTodo(tripId, target, viewerId)) {
      throw new Error('Only members assigned to this to-do can delete it.');
    }
    const next = allTodos.filter((item) => !(item.id === todoId && item.tripId === tripId));
    if (activeOnlineSupabase) {
      const { error } = await activeOnlineSupabase
        .from('trip_todos')
        .delete()
        .eq('id', todoId)
        .eq('trip_id', tripId);
      if (error) {
        throw new Error(error.message || 'Could not delete to-do item.');
      }
    }
    safeWriteJson(STORAGE_KEYS.todos, next);
    return this.getTodos(tripId);
  },

  // Trip Bulletin Notices: scoped per tripId, oldest first (filtered up to leftAt if viewer left)
  getNotices(tripId: string): TripNotice[] {
    const allNotices = safeReadJson<TripNotice[]>(STORAGE_KEYS.notices, []);
    const leftAt = this.getViewerLeftAt(tripId);
    const leftMs = leftAt ? new Date(leftAt).getTime() : null;
    return allNotices
      .filter((n) => {
        if (n.tripId !== tripId) return false;
        if (n.body.startsWith('__TRIPSPLIT_RESTART__:')) return false;
        if (n.body.startsWith('__TRIPSPLIT_MEMORY__:')) return false;
        if (n.body.startsWith('__TRIPSPLIT_MEMORY_RESP__:')) return false;
        if (leftMs !== null && new Date(n.createdAt).getTime() > leftMs) return false;
        return true;
      })
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  },

  async publishNotice(
    tripId: string,
    rawBody: string,
    authorId: string = tripRepository.getCurrentViewerId()
  ): Promise<TripNotice | null> {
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
    if (activeOnlineSupabase && activeOnlineUserId) {
      const { error } = await activeOnlineSupabase.from('trip_notices').insert({
        id: newNotice.id,
        trip_id: tripId,
        author_id: activeOnlineUserId,
        body: newNotice.body,
        created_at: newNotice.createdAt,
      });
      if (error) {
        throw new Error(error.message || 'Could not publish notice.');
      }
    }
    safeWriteJson(STORAGE_KEYS.notices, [...allNotices, newNotice]);
    return newNotice;
  },

  async deleteNotice(
    tripId: string,
    noticeId: string,
    viewerId: string = tripRepository.getCurrentViewerId()
  ): Promise<TripNotice[]> {
    const allNotices = safeReadJson<TripNotice[]>(STORAGE_KEYS.notices, []);
    const next = allNotices.filter(
      (n) => !(n.id === noticeId && n.tripId === tripId && n.authorId === viewerId)
    );
    if (activeOnlineSupabase) {
      const { error } = await activeOnlineSupabase
        .from('trip_notices')
        .delete()
        .eq('id', noticeId)
        .eq('trip_id', tripId);
      if (error) {
        throw new Error(error.message || 'Could not delete notice.');
      }
    }
    safeWriteJson(STORAGE_KEYS.notices, next);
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
    const cleanDisplay = displayName.trim() || `@${this.getCurrentUsername().replace(/^@+/, '')}`;
    const existingLeft = tripCrew.find(
      (m) =>
        Boolean(m.leftAt) &&
        (m.userId?.toLowerCase() === viewerId.toLowerCase() ||
          m.name.toLowerCase() === normalizedHandle)
    );

    const currentStoredCrew = safeReadJson<TripCrewMember[]>(STORAGE_KEYS.crew, []);
    // Ensure seeded crew is persisted before appending/updating
    const existingTripIds = new Set(currentStoredCrew.map((c) => c.id));
    const missingSeeded = tripCrew.filter((c) => !existingTripIds.has(c.id));
    const baseCrew = [...currentStoredCrew, ...missingSeeded];

    if (existingLeft) {
      const updatedCrew = baseCrew.map((m) =>
        m.id === existingLeft.id
          ? {
              ...m,
              name: cleanDisplay,
              userId: viewerId,
              joinedAt: nowIso,
              leftAt: undefined,
            }
          : m
      );
      safeWriteJson(STORAGE_KEYS.crew, updatedCrew);
      const allHist = safeReadJson<TripCrewHistoryEvent[]>(STORAGE_KEYS.crewHistory, []);
      safeWriteJson(STORAGE_KEYS.crewHistory, [
        ...allHist,
        {
          id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          tripId: targetTrip.id,
          memberId: existingLeft.id,
          name: cleanDisplay,
          colorIndex: existingLeft.colorIndex,
          action: 'rejoined',
          timestamp: nowIso,
        },
      ]);
    } else {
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
      safeWriteJson(STORAGE_KEYS.crew, [...baseCrew, newMember]);
      const allHist = safeReadJson<TripCrewHistoryEvent[]>(STORAGE_KEYS.crewHistory, []);
      safeWriteJson(STORAGE_KEYS.crewHistory, [
        ...allHist,
        {
          id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          tripId: targetTrip.id,
          memberId: newMember.id,
          name: newMember.name,
          colorIndex: newMember.colorIndex,
          action: 'joined',
          timestamp: nowIso,
        },
      ]);
    }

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
    const allHist = safeReadJson<TripCrewHistoryEvent[]>(STORAGE_KEYS.crewHistory, []);
    safeWriteJson(STORAGE_KEYS.crewHistory, [
      ...allHist,
      {
        id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tripId,
        memberId: target.id,
        name: target.name,
        colorIndex: target.colorIndex,
        action: 'removed',
        timestamp: nowIso,
      },
    ]);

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

  getViewerLeftAt(
    tripId: string,
    viewerId: string = tripRepository.getCurrentViewerId()
  ): string | null {
    const tripCrew = this.getCrew(tripId);
    const member = this.findCrewMemberForViewer(tripCrew, viewerId);
    if (!member || !member.leftAt) return null;
    return member.leftAt;
  },

  leaveTrip(
    tripId: string,
    viewerId: string = tripRepository.getCurrentViewerId()
  ): { ok: boolean; leftAt?: string; error?: string } {
    const trip = this.getTripById(tripId);
    if (!trip) return { ok: false, error: 'Trip not found.' };
    if (trip.adminUsername.toLowerCase() === viewerId.toLowerCase()) {
      return { ok: false, error: 'The Trip Admin cannot leave their own trip.' };
    }

    const tripCrew = this.getCrew(tripId);
    const target = this.findCrewMemberForViewer(tripCrew, viewerId);
    if (!target) {
      return { ok: false, error: 'You are not a crew member of this trip.' };
    }
    if (target.leftAt) {
      return { ok: true, leftAt: target.leftAt };
    }

    const nowIso = new Date().toISOString();
    const allCrew = safeReadJson<TripCrewMember[]>(STORAGE_KEYS.crew, []);
    const missingSeeded = tripCrew.filter((m) => !allCrew.some((c) => c.id === m.id));
    const nextAll = [...allCrew, ...missingSeeded].map((m) =>
      m.id === target.id && m.tripId === tripId ? { ...m, leftAt: nowIso } : m
    );
    safeWriteJson(STORAGE_KEYS.crew, nextAll);
    const allHist = safeReadJson<TripCrewHistoryEvent[]>(STORAGE_KEYS.crewHistory, []);
    safeWriteJson(STORAGE_KEYS.crewHistory, [
      ...allHist,
      {
        id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tripId,
        memberId: target.id,
        name: target.name,
        colorIndex: target.colorIndex,
        action: 'left',
        timestamp: nowIso,
      },
    ]);

    const nextActive = nextAll.filter(
      (m) =>
        m.tripId === tripId &&
        !m.leftAt &&
        (m.isAdmin || m.isAccountMember || m.name.startsWith('@'))
    );
    const allTrips = safeReadJson<Trip[]>(STORAGE_KEYS.trips, []);
    const updatedTrips = allTrips.map((t) =>
      t.id === tripId ? { ...t, currentTravellers: Math.max(1, nextActive.length) } : t
    );
    safeWriteJson(STORAGE_KEYS.trips, updatedTrips);

    return { ok: true, leftAt: nowIso };
  },

  transferAdminAndLeaveTrip(
    tripId: string,
    newAdminMemberId: string,
    actorViewerId: string = tripRepository.getCurrentViewerId()
  ): { ok: boolean; leftAt?: string; error?: string } {
    const trip = this.getTripById(tripId);
    if (!trip) return { ok: false, error: 'Trip not found.' };
    if (trip.adminUsername.toLowerCase() !== actorViewerId.toLowerCase()) {
      return { ok: false, error: 'Only the current Admin can transfer Admin.' };
    }

    const tripCrew = this.getCrew(tripId);
    const currentAdmin = this.findCrewMemberForViewer(tripCrew, actorViewerId);
    const nextAdmin = tripCrew.find(
      (m) => m.id === newAdminMemberId && !m.leftAt && m.id !== currentAdmin?.id
    );
    if (!currentAdmin || !nextAdmin) {
      return { ok: false, error: 'Select an active crewmate to become the new Admin.' };
    }

    const nowIso = new Date().toISOString();
    const nextAdminId = (nextAdmin.userId || nextAdmin.name.replace(/^@+/, '')).trim();
    const allCrew = safeReadJson<TripCrewMember[]>(STORAGE_KEYS.crew, []);
    const missingSeeded = tripCrew.filter((m) => !allCrew.some((c) => c.id === m.id));
    const nextAll = [...allCrew, ...missingSeeded].map((m) => {
      if (m.tripId !== tripId) return m;
      if (m.id === nextAdmin.id) return { ...m, isAdmin: true };
      if (m.id === currentAdmin.id) return { ...m, isAdmin: false, leftAt: nowIso };
      return m;
    });
    safeWriteJson(STORAGE_KEYS.crew, nextAll);

    const allHist = safeReadJson<TripCrewHistoryEvent[]>(STORAGE_KEYS.crewHistory, []);
    safeWriteJson(STORAGE_KEYS.crewHistory, [
      ...allHist,
      {
        id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tripId,
        memberId: currentAdmin.id,
        name: currentAdmin.name,
        colorIndex: currentAdmin.colorIndex,
        action: 'left',
        timestamp: nowIso,
      },
    ]);

    const nextActiveCount = nextAll.filter(
      (m) =>
        m.tripId === tripId &&
        !m.leftAt &&
        (m.isAdmin || m.isAccountMember || m.name.startsWith('@'))
    ).length;

    const allTrips = safeReadJson<Trip[]>(STORAGE_KEYS.trips, []);
    const updatedTrips = allTrips.map((t) =>
      t.id === tripId
        ? {
            ...t,
            adminUsername: nextAdminId,
            currentTravellers: Math.max(1, nextActiveCount),
          }
        : t
    );
    safeWriteJson(STORAGE_KEYS.trips, updatedTrips);

    return { ok: true, leftAt: nowIso };
  },

  getCrewHistory(tripId: string): {
    members: TripCrewMember[];
    events: TripCrewHistoryEvent[];
  } {
    const tripCrew = this.getCrew(tripId).filter(
      (m) => m.isAdmin || m.isAccountMember || m.name.startsWith('@')
    );
    const orderedMembers = [...tripCrew].sort(
      (a, b) =>
        new Date(a.createdAt || a.joinedAt || 0).getTime() -
        new Date(b.createdAt || b.joinedAt || 0).getTime()
    );

    const storedEvents = safeReadJson<TripCrewHistoryEvent[]>(
      STORAGE_KEYS.crewHistory,
      []
    ).filter((e) => e.tripId === tripId);

    const synthesized: TripCrewHistoryEvent[] = [...storedEvents];
    for (const m of orderedMembers) {
      const joinTs = m.joinedAt ?? m.createdAt;
      const hasJoinEvent = synthesized.some(
        (e) => e.memberId === m.id && (e.action === 'joined' || e.action === 'rejoined')
      );
      if (!hasJoinEvent && joinTs) {
        synthesized.push({
          id: `synth-join-${m.id}`,
          tripId,
          memberId: m.id,
          name: m.name,
          colorIndex: m.colorIndex,
          action: 'joined',
          timestamp: joinTs,
        });
      }
      if (m.leftAt) {
        const hasLeftEvent = synthesized.some(
          (e) => e.memberId === m.id && (e.action === 'left' || e.action === 'removed')
        );
        if (!hasLeftEvent) {
          synthesized.push({
            id: `synth-left-${m.id}`,
            tripId,
            memberId: m.id,
            name: m.name,
            colorIndex: m.colorIndex,
            action: 'left',
            timestamp: m.leftAt,
          });
        }
      }
    }

    synthesized.sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );

    return { members: orderedMembers, events: synthesized };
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
    if (activeOnlineSupabase) {
      void activeOnlineSupabase
        .from('trips')
        .update({ max_travellers: newMax, updated_at: new Date().toISOString() })
        .eq('id', tripId);
    }
    return { trip: updatedTrips.find((t) => t.id === tripId) ?? null };
  },

  // Route Stop Insertion (shared with Main Trip horizontal map)
  async insertStopAtSegment(
    tripId: string,
    segmentIndex: number,
    rawName: string
  ): Promise<{ trip: Trip | null; insertedStopId?: string }> {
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

    if (activeOnlineSupabase) {
      const { error } = await activeOnlineSupabase
        .from('trips')
        .update({
          stops: serializeStopsForDb(nextStops, trip.endMode),
          updated_at: new Date().toISOString(),
        })
        .eq('id', tripId);
      if (error) {
        throw new Error(error.message || 'Could not save new stop.');
      }
    }

    const allTrips = safeReadJson<Trip[]>(STORAGE_KEYS.trips, []);
    const updatedTrips = allTrips.map((t) =>
      t.id === tripId ? { ...t, stops: nextStops } : t
    );
    safeWriteJson(STORAGE_KEYS.trips, updatedTrips);

    return {
      trip: updatedTrips.find((t) => t.id === tripId) ?? null,
      insertedStopId: newStop.id,
    };
  },

  // Expenses: Group & Personal (scoped per tripId; personal scoped per ownerId)
  getGroupExpenses(tripId: string): TripExpense[] {
    const all = safeReadJson<TripExpense[]>(STORAGE_KEYS.expenses, []);
    const leftAt = this.getViewerLeftAt(tripId);
    const leftMs = leftAt ? new Date(leftAt).getTime() : null;
    return all
      .filter((e) => {
        if (e.tripId !== tripId || e.scope !== 'group') return false;
        if (leftMs !== null && new Date(e.occurredAt).getTime() > leftMs) return false;
        return true;
      })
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

  async saveExpense(
    expense: Omit<TripExpense, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<TripExpense> {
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
        if (activeOnlineSupabase) {
          const { error } = await activeOnlineSupabase.from('trip_expenses').upsert({
            id: updated.id,
            trip_id: updated.tripId,
            scope: updated.scope,
            owner_id: updated.ownerId,
            payload: updated,
            updated_at: nowIso,
          });
          if (error) {
            throw new Error(error.message || 'Could not update expense in Supabase.');
          }
        }
        safeWriteJson(
          STORAGE_KEYS.expenses,
          all.map((e) => (e.id === existing.id ? updated : e))
        );
        return updated;
      }
    }

    const created: TripExpense = {
      ...expense,
      id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    if (activeOnlineSupabase) {
      const { error } = await activeOnlineSupabase.from('trip_expenses').insert({
        id: created.id,
        trip_id: created.tripId,
        scope: created.scope,
        owner_id: created.ownerId,
        payload: created,
        created_at: nowIso,
        updated_at: nowIso,
      });
      if (error) {
        throw new Error(error.message || 'Could not save expense to Supabase.');
      }
    }
    safeWriteJson(STORAGE_KEYS.expenses, [created, ...all]);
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
    const leftAt = this.getViewerLeftAt(tripId);
    const leftMs = leftAt ? new Date(leftAt).getTime() : null;
    return all
      .filter((p) => {
        if (p.tripId !== tripId) return false;
        if (leftMs !== null && new Date(p.createdAt).getTime() > leftMs) return false;
        return true;
      })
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
    let confirmedRow: TripSettlementPayment | null = null;
    const nowIso = new Date().toISOString();
    const next = all.map((p) => {
      if (p.id === paymentId && p.tripId === tripId && p.status === 'awaiting_confirmation') {
        confirmedRow = {
          ...p,
          status: 'confirmed' as const,
          confirmedByViewerId,
          confirmedAt: nowIso,
          fromConfirmed: true,
          toConfirmed: true,
        };
        return confirmedRow;
      }
      return p;
    });
    safeWriteJson(STORAGE_KEYS.settlements, next);
    if (activeOnlineSupabase && confirmedRow) {
      const updatedPayload = confirmedRow;
      void activeOnlineSupabase
        .from('trip_settlements')
        .update({
          to_confirmed: true,
          payload: updatedPayload,
          updated_at: nowIso,
        })
        .eq('id', paymentId)
        .eq('trip_id', tripId);
    }
    return this.getSettlementPayments(tripId);
  },

  // Journey Location & Mode Updates (shared with Main Trip & Destination)
  async updateTripLocation(
    tripId: string,
    target: 'start' | 'finish' | string,
    updates: {
      name: string;
      placeId?: string;
      formattedAddress?: string;
      lat?: number;
      lng?: number;
    }
  ): Promise<Trip | null> {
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
    const updatedTrip = updatedTrips.find((t) => t.id === tripId) ?? null;
    if (activeOnlineSupabase && updatedTrip) {
      const { error } = await activeOnlineSupabase
        .from('trips')
        .update({
          start_location: updatedTrip.startLocation,
          end_location: updatedTrip.endLocation,
          stops: serializeStopsForDb(updatedTrip.stops, updatedTrip.endMode),
          updated_at: new Date().toISOString(),
        })
        .eq('id', tripId);
      if (error) {
        throw new Error(error.message || 'Could not update trip location.');
      }
    }
    safeWriteJson(STORAGE_KEYS.trips, updatedTrips);
    return updatedTrip;
  },

  async updateLegTravelMode(
    tripId: string,
    target: 'finish' | string,
    mode: TravelLegMode
  ): Promise<Trip | null> {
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
    const updatedTrip = updatedTrips.find((t) => t.id === tripId) ?? null;
    if (activeOnlineSupabase && updatedTrip) {
      const { error } = await activeOnlineSupabase
        .from('trips')
        .update({
          stops: serializeStopsForDb(updatedTrip.stops, updatedTrip.endMode),
          updated_at: new Date().toISOString(),
        })
        .eq('id', tripId);
      if (error) {
        throw new Error(error.message || 'Could not update travel mode.');
      }
    }
    safeWriteJson(STORAGE_KEYS.trips, updatedTrips);
    return updatedTrip;
  },

  async updateStopDetails(
    tripId: string,
    stopId: string,
    details: { arrivalTime?: string; departureTime?: string; note?: string }
  ): Promise<Trip | null> {
    const allTrips = safeReadJson<Trip[]>(STORAGE_KEYS.trips, []);
    const updatedTrips = allTrips.map((t) => {
      if (t.id !== tripId) return t;
      return {
        ...t,
        stops: (t.stops ?? []).map((s) =>
          s.id === stopId
            ? {
                ...s,
                arrivalTime: details.arrivalTime?.trim() || undefined,
                departureTime: details.departureTime?.trim() || undefined,
                note: details.note?.trim() || undefined,
              }
            : s
        ),
      };
    });
    const updatedTrip = updatedTrips.find((t) => t.id === tripId) ?? null;
    if (activeOnlineSupabase && updatedTrip) {
      const { error } = await activeOnlineSupabase
        .from('trips')
        .update({
          stops: serializeStopsForDb(updatedTrip.stops, updatedTrip.endMode),
          updated_at: new Date().toISOString(),
        })
        .eq('id', tripId);
      if (error) {
        throw new Error(error.message || 'Could not update stop details.');
      }
    }
    safeWriteJson(STORAGE_KEYS.trips, updatedTrips);
    return updatedTrip;
  },

  async removeStop(tripId: string, stopId: string): Promise<Trip | null> {
    const allTrips = safeReadJson<Trip[]>(STORAGE_KEYS.trips, []);
    const updatedTrips = allTrips.map((t) => {
      if (t.id !== tripId) return t;
      return {
        ...t,
        stops: (t.stops ?? []).filter((s) => s.id !== stopId),
      };
    });
    const updatedTrip = updatedTrips.find((t) => t.id === tripId) ?? null;
    if (activeOnlineSupabase && updatedTrip) {
      const { error } = await activeOnlineSupabase
        .from('trips')
        .update({
          stops: serializeStopsForDb(updatedTrip.stops, updatedTrip.endMode),
          updated_at: new Date().toISOString(),
        })
        .eq('id', tripId);
      if (error) {
        throw new Error(error.message || 'Could not remove stop.');
      }
    }
    safeWriteJson(STORAGE_KEYS.trips, updatedTrips);
    return updatedTrip;
  },

  async moveStop(
    tripId: string,
    stopId: string,
    direction: 'up' | 'down'
  ): Promise<Trip | null> {
    const allTrips = safeReadJson<Trip[]>(STORAGE_KEYS.trips, []);
    let changed = false;
    const updatedTrips = allTrips.map((t) => {
      if (t.id !== tripId) return t;
      const list = [...(t.stops ?? [])];
      const idx = list.findIndex((s) => s.id === stopId);
      if (idx === -1) return t;
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= list.length) return t;
      const tmp = list[idx];
      list[idx] = list[swapIdx];
      list[swapIdx] = tmp;
      changed = true;
      return { ...t, stops: list };
    });

    const updatedTrip = updatedTrips.find((t) => t.id === tripId) ?? null;
    if (!changed) return updatedTrip;

    if (activeOnlineSupabase && updatedTrip) {
      const { error } = await activeOnlineSupabase
        .from('trips')
        .update({
          stops: serializeStopsForDb(updatedTrip.stops, updatedTrip.endMode),
          updated_at: new Date().toISOString(),
        })
        .eq('id', tripId);
      if (error) {
        throw new Error(error.message || 'Could not reorder stops.');
      }
    }
    safeWriteJson(STORAGE_KEYS.trips, updatedTrips);
    return updatedTrip;
  },

  isViewerAdmin(
    trip: Trip | null | undefined,
    viewerId: string = tripRepository.getCurrentViewerId(),
    username: string = tripRepository.getCurrentUsername()
  ): boolean {
    if (!trip) return false;
    const adminVal = (trip.adminUsername || '').trim().toLowerCase();
    const vLower = viewerId.trim().toLowerCase();
    const uLower = username.replace(/^@+/, '').trim().toLowerCase();
    if (adminVal && (adminVal === vLower || adminVal.replace(/^@+/, '') === uLower)) {
      return true;
    }
    const myMember = this.findCrewMemberForViewer(this.getCrew(trip.id), viewerId, username);
    return Boolean(myMember?.isAdmin);
  },

  async closeTrip(
    tripId: string,
    actorViewerId: string = tripRepository.getCurrentViewerId()
  ): Promise<{ trip: Trip | null; error?: string }> {
    const trip = this.getTripById(tripId);
    if (!trip) return { trip: null, error: 'Trip not found.' };
    if (!this.isViewerAdmin(trip, actorViewerId)) {
      return { trip, error: 'Only the Trip Admin can close this trip.' };
    }

    if (activeOnlineSupabase) {
      const { error } = await activeOnlineSupabase
        .from('trips')
        .update({ is_open: false, updated_at: new Date().toISOString() })
        .eq('id', tripId);
      if (error) {
        return { trip, error: error.message || 'Could not close trip on server.' };
      }
    }

    const allTrips = safeReadJson<Trip[]>(STORAGE_KEYS.trips, []);
    const updatedTrips = allTrips.map((t) =>
      t.id === tripId ? { ...t, status: 'completed' as const, isOpen: false } : t
    );
    safeWriteJson(STORAGE_KEYS.trips, updatedTrips);
    return { trip: updatedTrips.find((t) => t.id === tripId) ?? null };
  },

  async updateTripDates(
    tripId: string,
    startDate: string,
    endDate: string,
    actorViewerId: string = tripRepository.getCurrentViewerId()
  ): Promise<{ trip: Trip | null; error?: string }> {
    const trip = this.getTripById(tripId);
    if (!trip) return { trip: null, error: 'Trip not found.' };
    if (!this.isViewerAdmin(trip, actorViewerId)) {
      return { trip, error: 'Only the Trip Admin can change trip dates.' };
    }
    if (!startDate || !endDate) {
      return { trip, error: 'Please select both start and end dates.' };
    }
    if (endDate < startDate) {
      return { trip, error: 'End date cannot be before start date.' };
    }

    if (activeOnlineSupabase) {
      const { error } = await activeOnlineSupabase
        .from('trips')
        .update({
          start_date: startDate,
          end_date: endDate,
          updated_at: new Date().toISOString(),
        })
        .eq('id', tripId);
      if (error) {
        return { trip, error: error.message || 'Could not update trip dates on server.' };
      }
    }

    const allTrips = safeReadJson<Trip[]>(STORAGE_KEYS.trips, []);
    const updatedTrips = allTrips.map((t) =>
      t.id === tripId ? { ...t, startDate, endDate } : t
    );
    safeWriteJson(STORAGE_KEYS.trips, updatedTrips);
    return { trip: updatedTrips.find((t) => t.id === tripId) ?? null };
  },

  getRestartState(tripId: string): {
    active: boolean;
    requestedBy: string;
    requestedAt: string;
    consentedUserIds: string[];
    requiredUserIds: string[];
    pendingUserIds: string[];
  } | null {
    const trip = this.getTripById(tripId);
    if (!trip || trip.status !== 'completed') return null;
    const allNotices = safeReadJson<TripNotice[]>(STORAGE_KEYS.notices, []);
    const restartNotices = allNotices
      .filter((n) => n.tripId === tripId && n.body.startsWith('__TRIPSPLIT_RESTART__:'))
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    if (restartNotices.length === 0) return null;

    const latest = restartNotices[restartNotices.length - 1];
    try {
      const parsed = JSON.parse(latest.body.slice('__TRIPSPLIT_RESTART__:'.length)) as {
        status?: 'pending' | 'cancelled' | 'completed';
        requestedBy?: string;
        requestedAt?: string;
        consentedUserIds?: string[];
      };
      if (parsed.status !== 'pending') return null;

      const crew = this.getCrew(tripId);
      const adminLower = trip.adminUsername.toLowerCase();
      const requiredUserIds = crew
        .filter(
          (m) =>
            !m.leftAt &&
            m.isAccountMember &&
            (m.userId || '').trim() !== '' &&
            (m.userId || '').toLowerCase() !== adminLower
        )
        .map((m) => (m.userId || '').trim());

      const consentedSet = new Set(
        (parsed.consentedUserIds ?? []).map((id) => id.toLowerCase())
      );
      const pendingUserIds = requiredUserIds.filter(
        (uid) => !consentedSet.has(uid.toLowerCase())
      );

      return {
        active: true,
        requestedBy: parsed.requestedBy ?? trip.adminUsername,
        requestedAt: parsed.requestedAt ?? latest.createdAt,
        consentedUserIds: parsed.consentedUserIds ?? [],
        requiredUserIds,
        pendingUserIds,
      };
    } catch {
      return null;
    }
  },

  async reopenTripDirect(tripId: string): Promise<{ trip: Trip | null; error?: string }> {
    const trip = this.getTripById(tripId);
    if (!trip) return { trip: null, error: 'Trip not found.' };
    if (activeOnlineSupabase) {
      const { error } = await activeOnlineSupabase
        .from('trips')
        .update({ is_open: true, updated_at: new Date().toISOString() })
        .eq('id', tripId);
      if (error) {
        return { trip, error: error.message || 'Could not reopen trip on server.' };
      }
    }
    const allTrips = safeReadJson<Trip[]>(STORAGE_KEYS.trips, []);
    const updatedTrips = allTrips.map((t) =>
      t.id === tripId ? { ...t, status: 'active' as const, isOpen: true } : t
    );
    safeWriteJson(STORAGE_KEYS.trips, updatedTrips);
    return { trip: updatedTrips.find((t) => t.id === tripId) ?? null };
  },

  async requestRestartTrip(
    tripId: string,
    actorViewerId: string = tripRepository.getCurrentViewerId()
  ): Promise<{ restarted: boolean; trip: Trip | null; error?: string }> {
    const trip = this.getTripById(tripId);
    if (!trip) return { restarted: false, trip: null, error: 'Trip not found.' };
    if (!this.isViewerAdmin(trip, actorViewerId)) {
      return { restarted: false, trip, error: 'Only the Trip Admin can request to restart this trip.' };
    }

    const crew = this.getCrew(tripId);
    const otherActiveMembers = crew.filter(
      (m) =>
        !m.leftAt &&
        m.isAccountMember &&
        (m.userId || '').trim() !== '' &&
        (m.userId || '').toLowerCase() !== actorViewerId.toLowerCase()
    );

    if (otherActiveMembers.length === 0) {
      const res = await this.reopenTripDirect(tripId);
      return { restarted: !res.error, trip: res.trip, error: res.error };
    }

    const payload = JSON.stringify({
      status: 'pending',
      requestedBy: actorViewerId,
      requestedAt: new Date().toISOString(),
      consentedUserIds: [],
    });
    await this.publishNotice(tripId, `__TRIPSPLIT_RESTART__:${payload}`, actorViewerId);
    return { restarted: false, trip };
  },

  async consentRestartTrip(
    tripId: string,
    actorViewerId: string = tripRepository.getCurrentViewerId()
  ): Promise<{ restarted: boolean; trip: Trip | null; error?: string }> {
    const state = this.getRestartState(tripId);
    if (!state) return { restarted: false, trip: this.getTripById(tripId), error: 'No active restart request.' };

    const nextConsented = Array.from(
      new Set([...state.consentedUserIds, actorViewerId])
    );
    const consentedLower = new Set(nextConsented.map((id) => id.toLowerCase()));
    const allConsented = state.requiredUserIds.every((uid) =>
      consentedLower.has(uid.toLowerCase())
    );

    if (allConsented) {
      const completedPayload = JSON.stringify({
        status: 'completed',
        requestedBy: state.requestedBy,
        requestedAt: state.requestedAt,
        consentedUserIds: nextConsented,
      });
      await this.publishNotice(tripId, `__TRIPSPLIT_RESTART__:${completedPayload}`, actorViewerId);
      const res = await this.reopenTripDirect(tripId);
      return { restarted: !res.error, trip: res.trip, error: res.error };
    }

    const pendingPayload = JSON.stringify({
      status: 'pending',
      requestedBy: state.requestedBy,
      requestedAt: state.requestedAt,
      consentedUserIds: nextConsented,
    });
    await this.publishNotice(tripId, `__TRIPSPLIT_RESTART__:${pendingPayload}`, actorViewerId);
    return { restarted: false, trip: this.getTripById(tripId) };
  },

  async cancelRestartTrip(
    tripId: string,
    actorViewerId: string = tripRepository.getCurrentViewerId()
  ): Promise<void> {
    const state = this.getRestartState(tripId);
    if (!state) return;
    const cancelledPayload = JSON.stringify({
      status: 'cancelled',
      requestedBy: state.requestedBy,
      requestedAt: state.requestedAt,
      consentedUserIds: state.consentedUserIds,
    });
    await this.publishNotice(tripId, `__TRIPSPLIT_RESTART__:${cancelledPayload}`, actorViewerId);
  },

  // Trip Memories: destination-segregated photos & videos with My / Crew / Specific + Accept Offer flow
  getAllTripMemoriesRaw(tripId: string): TripMemoryItem[] {
    const local = safeReadJson<TripMemoryItem[]>(STORAGE_KEYS.memories, []).filter(
      (m) => m.tripId === tripId
    );
    const byId = new Map<string, TripMemoryItem>();
    for (const item of local) {
      byId.set(item.id, {
        ...item,
        acceptedUserIds: Array.isArray(item.acceptedUserIds) ? [...item.acceptedUserIds] : [],
        declinedUserIds: Array.isArray(item.declinedUserIds) ? [...item.declinedUserIds] : [],
      });
    }

    const allNotices = safeReadJson<TripNotice[]>(STORAGE_KEYS.notices, []).filter(
      (n) => n.tripId === tripId
    );
    const leftAt = this.getViewerLeftAt(tripId);
    const leftMs = leftAt ? new Date(leftAt).getTime() : null;

    for (const n of allNotices) {
      if (leftMs !== null && new Date(n.createdAt).getTime() > leftMs) continue;
      if (n.body.startsWith('__TRIPSPLIT_MEMORY__:')) {
        try {
          const parsed = JSON.parse(n.body.slice('__TRIPSPLIT_MEMORY__:'.length)) as TripMemoryItem;
          if (parsed?.id && !byId.has(parsed.id)) {
            byId.set(parsed.id, {
              ...parsed,
              acceptedUserIds: Array.isArray(parsed.acceptedUserIds) ? [...parsed.acceptedUserIds] : [],
              declinedUserIds: Array.isArray(parsed.declinedUserIds) ? [...parsed.declinedUserIds] : [],
            });
          }
        } catch {
          // Ignore malformed memory notice
        }
      }
    }

    for (const n of allNotices) {
      if (n.body.startsWith('__TRIPSPLIT_MEMORY_RESP__:')) {
        try {
          const resp = JSON.parse(
            n.body.slice('__TRIPSPLIT_MEMORY_RESP__:'.length)
          ) as { memoryId?: string; userId?: string; decision?: 'accepted' | 'declined' };
          if (resp.memoryId && resp.userId && byId.has(resp.memoryId)) {
            const target = byId.get(resp.memoryId)!;
            const uidLower = resp.userId.toLowerCase();
            if (resp.decision === 'accepted') {
              if (!target.acceptedUserIds.some((id) => id.toLowerCase() === uidLower)) {
                target.acceptedUserIds.push(resp.userId);
              }
              target.declinedUserIds = target.declinedUserIds.filter(
                (id) => id.toLowerCase() !== uidLower
              );
            } else if (resp.decision === 'declined') {
              if (!target.declinedUserIds.some((id) => id.toLowerCase() === uidLower)) {
                target.declinedUserIds.push(resp.userId);
              }
            }
          }
        } catch {
          // Ignore malformed response notice
        }
      }
    }

    return Array.from(byId.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  },

  isViewerTargetedByMemory(
    item: TripMemoryItem,
    viewerId: string,
    crew: TripCrewMember[]
  ): boolean {
    const vLower = viewerId.toLowerCase();
    if (item.senderUserId.toLowerCase() === vLower) return false;
    if (item.shareScope === 'personal') return false;
    if (item.shareScope === 'everyone') return true;
    const myMember = this.findCrewMemberForViewer(crew, viewerId);
    if (!myMember) return false;
    return (item.targetMemberIds ?? []).includes(myMember.id);
  },

  getPendingMemoryOffers(
    tripId: string,
    viewerId: string = tripRepository.getCurrentViewerId()
  ): TripMemoryItem[] {
    if (this.getViewerLeftAt(tripId, viewerId)) return [];
    const crew = this.getCrew(tripId);
    const vLower = viewerId.toLowerCase();
    return this.getAllTripMemoriesRaw(tripId).filter((item) => {
      if (!this.isViewerTargetedByMemory(item, viewerId, crew)) return false;
      const accepted = item.acceptedUserIds.some((id) => id.toLowerCase() === vLower);
      const declined = item.declinedUserIds.some((id) => id.toLowerCase() === vLower);
      return !accepted && !declined;
    });
  },

  getVisibleMemories(
    tripId: string,
    viewerId: string = tripRepository.getCurrentViewerId()
  ): TripMemoryItem[] {
    const crew = this.getCrew(tripId);
    const vLower = viewerId.toLowerCase();
    return this.getAllTripMemoriesRaw(tripId).filter((item) => {
      if (item.senderUserId.toLowerCase() === vLower) return true;
      if (item.shareScope === 'personal') return false;
      if (!this.isViewerTargetedByMemory(item, viewerId, crew)) return false;
      return item.acceptedUserIds.some((id) => id.toLowerCase() === vLower);
    });
  },

  async addTripMemory(
    tripId: string,
    input: {
      destinationKey: string;
      destinationName: string;
      mediaKind: 'image' | 'video';
      mimeType: string;
      dataUrl: string;
      caption?: string;
      fileName: string;
      shareScope: 'personal' | 'everyone' | 'specific';
      targetMemberIds?: string[];
    }
  ): Promise<TripMemoryItem> {
    const viewerId = this.getCurrentViewerId();
    const handle = `@${this.getCurrentUsername().replace(/^@+/, '')}`;
    const crew = this.getCrew(tripId);
    const myMember = this.findCrewMemberForViewer(crew, viewerId);

    const newMemory: TripMemoryItem = {
      id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tripId,
      destinationKey: input.destinationKey,
      destinationName: input.destinationName,
      mediaKind: input.mediaKind,
      mimeType: input.mimeType,
      dataUrl: input.dataUrl,
      caption: input.caption?.trim() || undefined,
      fileName: input.fileName,
      shareScope: input.shareScope,
      targetMemberIds:
        input.shareScope === 'specific' ? input.targetMemberIds ?? [] : undefined,
      senderUserId: viewerId,
      senderMemberId: myMember?.id,
      senderName: myMember?.name ?? handle,
      senderColorIndex: myMember?.colorIndex ?? 0,
      acceptedUserIds: [viewerId],
      declinedUserIds: [],
      createdAt: new Date().toISOString(),
    };

    // Upload media to Supabase Storage ('trip-memories' bucket) when online so
    // large photos/videos don't fill browser localStorage; fall back gracefully if unavailable.
    if (activeOnlineSupabase && input.dataUrl.startsWith('data:')) {
      try {
        const res = await fetch(input.dataUrl);
        const blob = await res.blob();
        const safeName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = `${tripId}/${newMemory.id}-${safeName}`;
        const { error: upErr } = await activeOnlineSupabase.storage
          .from('trip-memories')
          .upload(path, blob, { contentType: input.mimeType, upsert: true });
        if (!upErr) {
          const { data: pub } = activeOnlineSupabase.storage
            .from('trip-memories')
            .getPublicUrl(path);
          if (pub?.publicUrl) {
            newMemory.dataUrl = pub.publicUrl;
          }
        }
      } catch {
        // Fall back to inline dataUrl if storage bucket is not configured
      }
    }

    if (newMemory.shareScope !== 'personal') {
      await this.publishNotice(
        tripId,
        `__TRIPSPLIT_MEMORY__:${JSON.stringify(newMemory)}`,
        viewerId
      );
    }

    const existing = safeReadJson<TripMemoryItem[]>(STORAGE_KEYS.memories, []);
    safeWriteJson(STORAGE_KEYS.memories, [newMemory, ...existing]);
    return newMemory;
  },

  async respondToMemoryOffer(
    tripId: string,
    memoryId: string,
    decision: 'accepted' | 'declined',
    viewerId: string = tripRepository.getCurrentViewerId()
  ): Promise<void> {
    const existing = safeReadJson<TripMemoryItem[]>(STORAGE_KEYS.memories, []);
    const vLower = viewerId.toLowerCase();
    const updated = existing.map((m) => {
      if (m.id !== memoryId || m.tripId !== tripId) return m;
      const accepted = new Set(m.acceptedUserIds ?? []);
      const declined = new Set(m.declinedUserIds ?? []);
      if (decision === 'accepted') {
        accepted.add(viewerId);
        for (const d of declined) {
          if (d.toLowerCase() === vLower) declined.delete(d);
        }
      } else {
        declined.add(viewerId);
      }
      return {
        ...m,
        acceptedUserIds: Array.from(accepted),
        declinedUserIds: Array.from(declined),
      };
    });
    safeWriteJson(STORAGE_KEYS.memories, updated);

    await this.publishNotice(
      tripId,
      `__TRIPSPLIT_MEMORY_RESP__:${JSON.stringify({ memoryId, userId: viewerId, decision })}`,
      viewerId
    );
  },

  deleteTripMemory(
    tripId: string,
    memoryId: string,
    viewerId: string = tripRepository.getCurrentViewerId()
  ): void {
    const existing = safeReadJson<TripMemoryItem[]>(STORAGE_KEYS.memories, []);
    safeWriteJson(
      STORAGE_KEYS.memories,
      existing.filter(
        (m) =>
          !(
            m.id === memoryId &&
            m.tripId === tripId &&
            m.senderUserId.toLowerCase() === viewerId.toLowerCase()
          )
      )
    );
  },
};
