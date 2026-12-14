import type { SupabaseClient, RealtimeChannel } from '@supabase/supabase-js';
import type {
  CreateTripInput,
  TravelLegMode,
  Trip,
  TripCrewMember,
  TripExpense,
  TripNotice,
  TripSettlementPayment,
  TripStop,
  TripTodoItem,
} from '../types/trip';

const END_MODE_META_ID = '__end_mode__';

export function serializeStopsForDb(
  stops: TripStop[] = [],
  endMode?: TravelLegMode
): TripStop[] {
  const clean = stops.filter((s) => s.id !== END_MODE_META_ID);
  if (endMode) {
    return [...clean, { id: END_MODE_META_ID, name: '', mode: endMode }];
  }
  return clean;
}

export function deserializeStopsFromDb(rawStops: unknown): {
  stops: TripStop[];
  endMode?: TravelLegMode;
} {
  if (!Array.isArray(rawStops)) return { stops: [] };
  const all = rawStops as TripStop[];
  const meta = all.find((s) => s.id === END_MODE_META_ID);
  return {
    stops: all.filter((s) => s.id !== END_MODE_META_ID),
    endMode: meta?.mode,
  };
}

export interface OnlineSnapshot {
  trips: Trip[];
  tripsError?: string;
  crewByTrip: Record<string, TripCrewMember[]>;
  membersError?: string;
  expensesByTrip: Record<string, TripExpense[]>;
  expensesError?: string;
  settlementsByTrip: Record<string, TripSettlementPayment[]>;
  settlementsError?: string;
  noticesByTrip: Record<string, TripNotice[]>;
  noticesError?: string;
  todosByTrip: Record<string, TripTodoItem[]>;
  todosError?: string;
  notesByKey: Record<string, string>;
  notesError?: string;
}

interface DbTripRow {
  id: string;
  name: string;
  start_location: string;
  end_location: string;
  start_date: string;
  end_date: string;
  base_currency: Trip['baseCurrency'];
  max_travellers: number;
  join_code: string;
  is_open: boolean;
  admin_user_id: string;
  admin_username: string;
  stops: TripStop[];
  created_at: string;
}

interface DbMemberRow {
  id: string;
  trip_id: string;
  user_id: string;
  username: string;
  name: string;
  color_index: number;
  is_admin: boolean;
  is_account_member: boolean;
  joined_at: string;
  left_at: string | null;
  created_at: string;
}

function makeJoinCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let part = '';
  for (let i = 0; i < 4; i++) {
    part += chars[Math.floor(Math.random() * chars.length)];
  }
  return `TRP-${part}`;
}

export async function syncUserProfile(
  supabase: SupabaseClient,
  userId: string,
  username: string
): Promise<void> {
  const clean = username.replace(/^@+/, '');
  const { error } = await supabase.from('profiles').upsert(
    {
      id: userId,
      username: clean,
      display_name: `@${clean}`,
    },
    { onConflict: 'id' }
  );
  if (error && (error.code === '23505' || /duplicate|unique/i.test(error.message))) {
    await supabase.from('profiles').upsert(
      {
        id: userId,
        username: `${clean}_${userId.slice(-4)}`,
        display_name: `@${clean}`,
      },
      { onConflict: 'id' }
    );
  }
}

export async function fetchOnlineSnapshot(
  supabase: SupabaseClient,
  userId: string
): Promise<OnlineSnapshot> {
  const { data: tripsData, error: tripsErr } = await supabase
    .from('trips')
    .select('*')
    .order('created_at', { ascending: false });

  if (tripsErr || !tripsData) {
    return {
      trips: [],
      tripsError: tripsErr?.message ?? 'Could not load trips.',
      crewByTrip: {},
      expensesByTrip: {},
      settlementsByTrip: {},
      noticesByTrip: {},
      todosByTrip: {},
      notesByKey: {},
    };
  }

  const dbTrips = tripsData as DbTripRow[];
  const tripIds = dbTrips.map((t) => t.id);

  if (tripIds.length === 0) {
    return {
      trips: [],
      crewByTrip: {},
      expensesByTrip: {},
      settlementsByTrip: {},
      noticesByTrip: {},
      todosByTrip: {},
      notesByKey: {},
    };
  }

  const [membersRes, expensesRes, settlementsRes, noticesRes, todosRes, notesRes] =
    await Promise.all([
      supabase.from('trip_members').select('*').in('trip_id', tripIds).order('created_at'),
      supabase.from('trip_expenses').select('*').in('trip_id', tripIds),
      supabase.from('trip_settlements').select('*').in('trip_id', tripIds),
      supabase
        .from('trip_notices')
        .select('*')
        .in('trip_id', tripIds)
        .order('created_at', { ascending: false }),
      supabase.from('trip_todos').select('*').in('trip_id', tripIds).order('created_at'),
      supabase.from('trip_notes').select('*').in('trip_id', tripIds).eq('user_id', userId),
    ]);

  const membersError = membersRes.error ? membersRes.error.message : undefined;
  const crewByTrip: Record<string, TripCrewMember[]> = {};
  if (!membersError) {
    for (const row of (membersRes.data ?? []) as DbMemberRow[]) {
      if (!crewByTrip[row.trip_id]) crewByTrip[row.trip_id] = [];
      crewByTrip[row.trip_id].push({
        id: row.id,
        tripId: row.trip_id,
        userId: row.user_id,
        name: row.name,
        colorIndex: row.color_index,
        isAdmin: row.is_admin,
        isAccountMember: row.is_account_member,
        joinedAt: row.joined_at,
        leftAt: row.left_at ?? undefined,
        createdAt: row.created_at,
      });
    }
  }

  const trips: Trip[] = dbTrips.map((row) => {
    const activeCount = (crewByTrip[row.id] ?? []).filter((m) => !m.leftAt).length;
    const { stops, endMode } = deserializeStopsFromDb(row.stops);
    return {
      id: row.id,
      name: row.name,
      startLocation: row.start_location,
      endLocation: row.end_location,
      startDate: row.start_date,
      endDate: row.end_date,
      baseCurrency: row.base_currency,
      maxTravellers: row.max_travellers,
      currentTravellers: activeCount || 1,
      status: row.is_open === false ? 'completed' : 'active',
      joinCode: row.join_code,
      isOpen: row.is_open,
      adminUsername: row.admin_user_id,
      theme: 'generic',
      stops,
      endMode,
      createdAt: row.created_at,
    };
  });

  const expensesError = expensesRes.error ? expensesRes.error.message : undefined;
  const expensesByTrip: Record<string, TripExpense[]> = {};
  if (!expensesError) {
    for (const row of (expensesRes.data ?? []) as Array<{ trip_id: string; payload: TripExpense }>) {
      if (!expensesByTrip[row.trip_id]) expensesByTrip[row.trip_id] = [];
      expensesByTrip[row.trip_id].push(row.payload);
    }
  }

  const settlementsError = settlementsRes.error ? settlementsRes.error.message : undefined;
  const settlementsByTrip: Record<string, TripSettlementPayment[]> = {};
  if (!settlementsError) {
    for (const row of (settlementsRes.data ?? []) as Array<{
      trip_id: string;
      from_confirmed: boolean;
      to_confirmed: boolean;
      payload: TripSettlementPayment;
    }>) {
      if (!settlementsByTrip[row.trip_id]) settlementsByTrip[row.trip_id] = [];
      settlementsByTrip[row.trip_id].push({
        ...row.payload,
        fromConfirmed: row.from_confirmed,
        toConfirmed: row.to_confirmed,
      });
    }
  }

  const noticesError = noticesRes.error ? noticesRes.error.message : undefined;
  const noticesByTrip: Record<string, TripNotice[]> = {};
  if (!noticesError) {
    for (const row of (noticesRes.data ?? []) as Array<{
      id: string;
      trip_id: string;
      author_id: string;
      body: string;
      created_at: string;
    }>) {
      if (!noticesByTrip[row.trip_id]) noticesByTrip[row.trip_id] = [];
      noticesByTrip[row.trip_id].push({
        id: row.id,
        tripId: row.trip_id,
        authorId: row.author_id,
        body: row.body,
        createdAt: row.created_at,
      });
    }
  }

  const todosError = todosRes.error ? todosRes.error.message : undefined;
  const todosByTrip: Record<string, TripTodoItem[]> = {};
  if (!todosError) {
    for (const row of (todosRes.data ?? []) as Array<{
      id: string;
      trip_id: string;
      text: string;
      completed: boolean;
      created_by?: string;
      scope?: 'group' | 'personal';
      owner_id?: string | null;
      payload?: Partial<TripTodoItem> | null;
      created_at: string;
    }>) {
      if (!todosByTrip[row.trip_id]) todosByTrip[row.trip_id] = [];
      const extra = row.payload && typeof row.payload === 'object' ? row.payload : {};
      todosByTrip[row.trip_id].push({
        ...extra,
        id: row.id,
        tripId: row.trip_id,
        text: row.text,
        completed: row.completed,
        createdAt: row.created_at,
        scope: row.scope ?? extra.scope ?? 'group',
        ownerId: row.owner_id ?? extra.ownerId ?? row.created_by,
      });
    }
  }

  const notesError = notesRes.error ? notesRes.error.message : undefined;
  const notesByKey: Record<string, string> = {};
  if (!notesError) {
    for (const row of (notesRes.data ?? []) as Array<{
      trip_id: string;
      user_id: string;
      content: string;
    }>) {
      notesByKey[`${row.trip_id}:${row.user_id}`] = row.content;
    }
  }

  return {
    trips,
    crewByTrip,
    membersError,
    expensesByTrip,
    expensesError,
    settlementsByTrip,
    settlementsError,
    noticesByTrip,
    noticesError,
    todosByTrip,
    todosError,
    notesByKey,
    notesError,
  };
}

export async function createOnlineTripRpc(
  supabase: SupabaseClient,
  input: CreateTripInput,
  adminUsername: string
): Promise<{ trip: Trip | null; error?: string }> {
  const tripId = `trip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  // Start every new trip with zero intermediate stops (only start & end locations)
  const stops: TripStop[] = [];

  const { data, error } = await supabase.rpc('create_online_trip', {
    p_id: tripId,
    p_name: input.name.trim(),
    p_start_location: input.startLocation.trim(),
    p_end_location: input.endLocation.trim(),
    p_start_date: input.startDate ?? '',
    p_end_date: input.endDate ?? '',
    p_base_currency: input.baseCurrency,
    p_max_travellers: input.maxTravellers,
    p_join_code: makeJoinCode(),
    p_admin_username: adminUsername,
    p_stops: stops,
  });

  if (error || !data) {
    return { trip: null, error: error?.message ?? 'Could not create trip in Supabase.' };
  }

  const row = data as DbTripRow;
  return {
    trip: {
      id: row.id,
      name: row.name,
      startLocation: row.start_location,
      endLocation: row.end_location,
      startDate: row.start_date,
      endDate: row.end_date,
      baseCurrency: row.base_currency,
      maxTravellers: row.max_travellers,
      currentTravellers: 1,
      status: 'active',
      joinCode: row.join_code,
      isOpen: row.is_open,
      adminUsername: row.admin_user_id,
      theme: 'generic',
      stops: Array.isArray(row.stops) ? row.stops : stops,
      createdAt: row.created_at,
    },
  };
}

export async function joinOnlineTripRpc(
  supabase: SupabaseClient,
  rawCode: string,
  displayName: string,
  username: string
): Promise<{ ok: true; tripId: string } | { ok: false; error: string }> {
  // Support full invite URLs like https://.../join/TRP-XXXX or ?code=TRP-XXXX
  let code = rawCode.trim();
  const joinMatch = code.match(/\/join\/([^/?#]+)/i);
  if (joinMatch?.[1]) {
    code = decodeURIComponent(joinMatch[1]);
  } else {
    const codeParam = code.match(/[?&]code=([^&#]+)/i);
    if (codeParam?.[1]) code = decodeURIComponent(codeParam[1]);
  }

  const { data, error } = await supabase.rpc('join_trip_by_code', {
    p_code: code,
    p_display_name: displayName.trim(),
    p_username: username,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  const res = data as { ok?: boolean; trip_id?: string; error?: string } | null;
  if (!res?.ok || !res.trip_id) {
    return { ok: false, error: res?.error ?? 'Could not join trip with this code.' };
  }
  return { ok: true, tripId: res.trip_id };
}

export async function removeOnlineCrewMemberRpc(
  supabase: SupabaseClient,
  tripId: string,
  memberId: string
): Promise<{ ok: boolean; error?: string }> {
  const { data, error } = await supabase.rpc('remove_trip_member', {
    p_trip_id: tripId,
    p_member_id: memberId,
  });
  if (error) return { ok: false, error: error.message };
  const res = data as { ok?: boolean; error?: string } | null;
  if (!res?.ok) return { ok: false, error: res?.error ?? 'Could not remove crew member.' };
  return { ok: true };
}

export async function leaveOnlineTripRpc(
  supabase: SupabaseClient,
  tripId: string
): Promise<{ ok: boolean; leftAt?: string; error?: string }> {
  const { data, error } = await supabase.rpc('leave_trip', {
    p_trip_id: tripId,
  });
  if (error) return { ok: false, error: error.message };
  const res = data as { ok?: boolean; left_at?: string; error?: string } | null;
  if (!res?.ok) return { ok: false, error: res?.error ?? 'Could not leave trip.' };
  return { ok: true, leftAt: res.left_at };
}

export async function transferAdminAndLeaveRpc(
  supabase: SupabaseClient,
  tripId: string,
  newAdminMemberId: string
): Promise<{ ok: boolean; leftAt?: string; error?: string }> {
  const { data, error } = await supabase.rpc('transfer_admin_and_leave', {
    p_trip_id: tripId,
    p_new_admin_member_id: newAdminMemberId,
  });
  if (error) return { ok: false, error: error.message };
  const res = data as { ok?: boolean; left_at?: string; error?: string } | null;
  if (!res?.ok) return { ok: false, error: res?.error ?? 'Could not transfer admin and leave.' };
  return { ok: true, leftAt: res.left_at };
}

export function subscribeOnlineTrips(
  supabase: SupabaseClient,
  getToken: () => Promise<string | null>,
  onRemoteChange: () => void
): () => void {
  let channel: RealtimeChannel | null = null;
  let cancelled = false;

  void (async () => {
    const token = await getToken();
    if (cancelled) return;
    if (token) {
      supabase.realtime.setAuth(token);
    }
    channel = supabase
      .channel('tripsplit-live-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trips' }, onRemoteChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trip_members' }, onRemoteChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trip_expenses' }, onRemoteChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trip_settlements' }, onRemoteChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trip_notices' }, onRemoteChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trip_todos' }, onRemoteChange)
      .subscribe();
  })();

  return () => {
    cancelled = true;
    if (channel) {
      void supabase.removeChannel(channel);
    }
  };
}
