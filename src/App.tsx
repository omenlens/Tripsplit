import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useAuth, useClerk, useUser } from '@clerk/react';
import { Plus } from 'lucide-react';
import { AddActionScreen } from './components/AddActionScreen';
import { AppHeader } from './components/AppHeader';
import { BackgroundScenery } from './components/BackgroundScenery';
import { BulletinScreen } from './components/BulletinScreen';
import { CrewScreen } from './components/CrewScreen';
import { DestinationMapScreen } from './components/DestinationMapScreen';
import { FeaturePlaceholderScreen } from './components/FeaturePlaceholderScreen';
import { JoinWaitingScreen } from './components/JoinWaitingScreen';
import { JourneyScreen } from './components/JourneyScreen';
import { NotepadScreen } from './components/NotepadScreen';
import { NoticeComposerScreen } from './components/NoticeComposerScreen';
import { SettlementScreen } from './components/SettlementScreen';
import { SpendingScreen } from './components/SpendingScreen';
import { TodoScreen } from './components/TodoScreen';
import { TripCard } from './components/TripCard';
import { TripMainScreen, type TripSubRouteKey } from './components/TripMainScreen';
import { WelcomeAuthScreen } from './components/WelcomeAuthScreen';
import {
  fetchOnlineSnapshot,
  leaveOnlineTripRpc,
  subscribeOnlineTrips,
  syncUserProfile,
  transferAdminAndLeaveRpc,
} from './services/onlineSync';
import { createClerkSupabaseClient, hasSupabaseConfig } from './services/supabaseClient';
import { tripRepository } from './services/tripRepository';
import {
  getSoundEffectsEnabled,
  installButtonPopListener,
  setSoundEffectsEnabled,
} from './utils/soundEffects';
import type { JoinPreviewTrip, ThemeMode, Trip } from './types/trip';

const PENDING_INVITE_KEY = 'tripsplit_pending_invite_code';

const TRIP_SUB_ROUTES = new Set<string>([
  'spending',
  'journey',
  'settlement',
  'crew',
  'todo',
  'bulletin',
  'notepad',
  'notice',
  'destination',
]);

type RouteState =
  | { view: 'my-trips' }
  | { view: 'add' }
  | { view: 'join'; tripId: string }
  | { view: 'trip'; tripId: string }
  | { view: 'trip-feature'; tripId: string; feature: TripSubRouteKey };

function parseLocationRoute(): RouteState {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/add') return { view: 'add' };
  if (path.startsWith('/join/')) {
    const tripId = decodeURIComponent(path.slice('/join/'.length));
    if (tripId) return { view: 'join', tripId };
  }
  if (path.startsWith('/trips/')) {
    const rest = path.slice('/trips/'.length).split('/').filter(Boolean);
    if (rest.length === 1) {
      return { view: 'trip', tripId: decodeURIComponent(rest[0]) };
    }
    if (rest.length >= 2 && TRIP_SUB_ROUTES.has(rest[1])) {
      return {
        view: 'trip-feature',
        tripId: decodeURIComponent(rest[0]),
        feature: rest[1] as TripSubRouteKey,
      };
    }
  }
  return { view: 'my-trips' };
}

interface AppContentProps {
  clerkConfigured: boolean;
  authLoaded: boolean;
  isSignedIn: boolean;
  onlineUserId: string | null;
  onlineUsername: string | null;
  getToken: (() => Promise<string | null>) | null;
  onSignOut?: () => void;
}

function getInviteCodeFromLocation(): string | null {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  if (path.startsWith('/join/')) {
    const code = decodeURIComponent(path.slice('/join/'.length));
    if (code) return code;
  }
  const q = new URLSearchParams(window.location.search).get('code');
  return q ? q.trim() : null;
}

export function AppContent({
  clerkConfigured,
  authLoaded,
  isSignedIn,
  onlineUserId,
  onlineUsername,
  getToken,
  onSignOut,
}: AppContentProps) {
  const [theme, setTheme] = useState<ThemeMode>(() => tripRepository.getTheme());
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => getSoundEffectsEnabled());
  const [route, setRoute] = useState<RouteState>(() => parseLocationRoute());
  const [isExiting, setIsExiting] = useState(false);
  const [bulletinScrollKey, setBulletinScrollKey] = useState(0);
  const [openAddExpenseOnSpending, setOpenAddExpenseOnSpending] = useState(false);
  const [pendingJoinCode, setPendingJoinCode] = useState<string | undefined>(() => {
    const fromUrl = getInviteCodeFromLocation();
    return fromUrl || undefined;
  });

  const [trips, setTrips] = useState<Trip[]>(() => tripRepository.getTrips());
  const [personalLabels, setPersonalLabels] = useState<Record<string, string>>(() =>
    tripRepository.getPersonalLabels()
  );

  // Join pending preview state (offline/local preview fallback)
  const [activeJoinPreview, setActiveJoinPreview] = useState<JoinPreviewTrip | null>(() => {
    const initial = parseLocationRoute();
    if (initial.view === 'join') {
      return tripRepository.getPendingPreview(initial.tripId);
    }
    return null;
  });

  // Rename modal state
  const [renameTarget, setRenameTarget] = useState<Trip | null>(null);
  const [renameInput, setRenameInput] = useState('');

  // Leave trip modal state
  const [leaveTarget, setLeaveTarget] = useState<Trip | null>(null);
  const [leaveNewAdminId, setLeaveNewAdminId] = useState<string>('');
  const [leaveError, setLeaveError] = useState('');

  // Undo remove toast
  const [removedTrip, setRemovedTrip] = useState<Trip | null>(null);
  const [expensesLoadError, setExpensesLoadError] = useState<string>('');

  const supabaseClient = useMemo(() => {
    if (!isSignedIn || !getToken || !hasSupabaseConfig()) return null;
    return createClerkSupabaseClient(getToken);
  }, [isSignedIn, getToken]);

  const refreshTrips = useCallback(() => {
    setTrips(tripRepository.getTrips());
    setPersonalLabels(tripRepository.getPersonalLabels());
  }, []);

  const refreshOnlineData = useCallback(async () => {
    if (!supabaseClient || !onlineUserId) return;
    const snapshot = await fetchOnlineSnapshot(supabaseClient, onlineUserId);
    const firstErr =
      snapshot.tripsError ||
      snapshot.membersError ||
      snapshot.expensesError ||
      snapshot.noticesError ||
      snapshot.todosError ||
      snapshot.notesError;
    if (firstErr) {
      setExpensesLoadError(`Failed to reload some trip data from server: ${firstErr}`);
    } else {
      setExpensesLoadError('');
    }
    tripRepository.hydrateOnlineSnapshot(snapshot);
    refreshTrips();
  }, [supabaseClient, onlineUserId, refreshTrips]);

  // Save invite code while signed out so user returns to it right after login/signup
  useEffect(() => {
    if (authLoaded && !isSignedIn) {
      const code = getInviteCodeFromLocation();
      if (code) {
        try {
          window.sessionStorage.setItem(PENDING_INVITE_KEY, code);
        } catch {
          // Ignore storage error
        }
      }
    }
  }, [authLoaded, isSignedIn]);

  // Connect online session + initial fetch + Realtime + reconnect reload
  useEffect(() => {
    if (!isSignedIn || !onlineUserId || !onlineUsername) {
      tripRepository.setOnlineSession(null, null, null);
      refreshTrips();
      return;
    }

    tripRepository.setOnlineSession(onlineUserId, onlineUsername, supabaseClient);

    // Check if visitor had opened an invite before signing in
    try {
      const savedInvite =
        window.sessionStorage.getItem(PENDING_INVITE_KEY) || getInviteCodeFromLocation();
      if (savedInvite) {
        window.sessionStorage.removeItem(PENDING_INVITE_KEY);
        setPendingJoinCode(savedInvite);
        window.history.replaceState({}, '', '/add');
        setRoute({ view: 'add' });
      }
    } catch {
      // Ignore storage error
    }

    if (!supabaseClient || !getToken) {
      refreshTrips();
      return;
    }

    let cancelled = false;
    void (async () => {
      await syncUserProfile(supabaseClient, onlineUserId, onlineUsername);
      if (cancelled) return;
      await refreshOnlineData();
    })();

    const unsubscribe = subscribeOnlineTrips(supabaseClient, getToken, () => {
      void refreshOnlineData();
    });

    const onReconnect = () => {
      void refreshOnlineData();
    };
    window.addEventListener('online', onReconnect);
    window.addEventListener('focus', onReconnect);

    return () => {
      cancelled = true;
      unsubscribe();
      window.removeEventListener('online', onReconnect);
      window.removeEventListener('focus', onReconnect);
    };
  }, [isSignedIn, onlineUserId, onlineUsername, supabaseClient, getToken, refreshOnlineData, refreshTrips]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    tripRepository.setTheme(theme);
  }, [theme]);

  useEffect(() => {
    return installButtonPopListener();
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const next = parseLocationRoute();
      setIsExiting(false);
      setRoute(next);
      if (next.view === 'join') {
        setActiveJoinPreview(tripRepository.getPendingPreview(next.tripId));
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function toggleTheme() {
    setTheme((t) => (t === 'light' ? 'dark' : 'light'));
  }

  function toggleSound() {
    setSoundEnabled((prev) => {
      const next = !prev;
      setSoundEffectsEnabled(next);
      return next;
    });
  }

  function navigateTo(path: string, nextRoute: RouteState) {
    setIsExiting(false);
    window.history.pushState({}, '', path);
    setRoute(nextRoute);
  }

  function navigateBackWithTransition(path: string, nextRoute: RouteState) {
    setIsExiting(true);
    window.setTimeout(() => {
      setIsExiting(false);
      window.history.pushState({}, '', path);
      setRoute(nextRoute);
    }, 180);
  }

  function handleTripCreated(created: Trip) {
    refreshTrips();
    navigateTo(`/trips/${encodeURIComponent(created.id)}`, {
      view: 'trip',
      tripId: created.id,
    });
  }

  function handleJoinedTrip(joinedTrip: Trip) {
    refreshTrips();
    navigateTo(`/trips/${encodeURIComponent(joinedTrip.id)}`, {
      view: 'trip',
      tripId: joinedTrip.id,
    });
  }

  function handleOpenRename(trip: Trip) {
    setRenameTarget(trip);
    setRenameInput(personalLabels[trip.id] ?? '');
  }

  function handleSaveRename(e: FormEvent) {
    e.preventDefault();
    if (!renameTarget) return;
    const nextLabels = tripRepository.setPersonalLabel(renameTarget.id, renameInput);
    setPersonalLabels(nextLabels);
    setRenameTarget(null);
  }

  function handleRemoveTrip(trip: Trip) {
    tripRepository.hideTrip(trip.id);
    setRemovedTrip(trip);
    refreshTrips();
  }

  function handleUndoRemove() {
    if (!removedTrip) return;
    tripRepository.restoreTrip(removedTrip.id);
    setRemovedTrip(null);
    refreshTrips();
  }

  async function handleConfirmLeaveTrip() {
    if (!leaveTarget) return;
    const viewerId = tripRepository.getCurrentViewerId();
    const isAdmin = leaveTarget.adminUsername.toLowerCase() === viewerId.toLowerCase();
    const onlineSb = tripRepository.getOnlineSupabase();

    if (isAdmin) {
      if (!leaveNewAdminId) {
        setLeaveError('Select another active crewmate to become Admin before leaving.');
        return;
      }
      if (tripRepository.isOnlineMode() && onlineSb) {
        const rpcRes = await transferAdminAndLeaveRpc(onlineSb, leaveTarget.id, leaveNewAdminId);
        if (!rpcRes.ok) {
          setLeaveError(rpcRes.error ?? 'Could not transfer Admin and leave.');
          return;
        }
        await refreshOnlineData();
        setLeaveTarget(null);
        setLeaveError('');
        return;
      }

      const res = tripRepository.transferAdminAndLeaveTrip(leaveTarget.id, leaveNewAdminId);
      if (!res.ok) {
        setLeaveError(res.error ?? 'Could not transfer Admin and leave.');
        return;
      }
      setLeaveTarget(null);
      setLeaveError('');
      refreshTrips();
      return;
    }

    if (tripRepository.isOnlineMode() && onlineSb) {
      const rpcRes = await leaveOnlineTripRpc(onlineSb, leaveTarget.id);
      if (!rpcRes.ok) {
        setLeaveError(rpcRes.error ?? 'Could not leave trip.');
        return;
      }
      await refreshOnlineData();
      setLeaveTarget(null);
      setLeaveError('');
      return;
    }

    const res = tripRepository.leaveTrip(leaveTarget.id);
    if (!res.ok) {
      setLeaveError(res.error ?? 'Could not leave trip.');
      return;
    }
    setLeaveTarget(null);
    setLeaveError('');
    refreshTrips();
  }

  const isEmptyMyTrips = route.view === 'my-trips' && trips.length === 0;
  const isMainTripRoute = route.view === 'trip';
  const activeTrip =
    route.view === 'trip' || route.view === 'trip-feature'
      ? tripRepository.getTripById(route.tripId)
      : null;

  return (
    <div className="app-outer">
      <div className="phone-shell">
        <BackgroundScenery
          variant={isEmptyMyTrips ? 'empty' : isMainTripRoute ? 'full' : 'header'}
          showPauseControl={route.view === 'my-trips' || isMainTripRoute}
        />

        {!isMainTripRoute && (
          <AppHeader
            theme={theme}
            onToggleTheme={toggleTheme}
            soundEnabled={soundEnabled}
            onToggleSound={toggleSound}
            username={onlineUsername ?? undefined}
            onSignOut={isSignedIn ? onSignOut : undefined}
          />
        )}

        {expensesLoadError && (
          <div
            className="field-error"
            role="alert"
            style={{
              margin: '8px 16px 0',
              padding: '8px 12px',
              borderRadius: '10px',
              backgroundColor: 'rgba(180, 50, 40, 0.1)',
              fontSize: '12.5px',
            }}
          >
            {expensesLoadError}
          </div>
        )}

        {clerkConfigured && !authLoaded ? (
          <WelcomeAuthScreen clerkConfigured />
        ) : !isSignedIn &&
          !(
            !clerkConfigured &&
            typeof window !== 'undefined' &&
            new URLSearchParams(window.location.search).has('local')
          ) ? (
          <WelcomeAuthScreen clerkConfigured={clerkConfigured} />
        ) : null}

        {route.view === 'my-trips' && (
          <>
            <main className="screen-scroll">
              <h1 className="page-title-serif">My Trips</h1>

              {trips.length === 0 ? (
                <div className="empty-state">
                  <h2 className="empty-headline">Your first trip starts here.</h2>
                  <p className="empty-subtitle">
                    Tap + to create a trip or join your friends.
                  </p>
                  {isSignedIn && tripRepository.getBrowserOnlyTripsCount() > 0 && (
                    <p className="field-hint" style={{ marginTop: '10px' }}>
                      Browser-only trips saved on this device before sign-in are preserved locally
                      and still need to be imported to sync online.
                    </p>
                  )}
                </div>
              ) : (
                <div className="trips-grid">
                  {trips.map((trip) => {
                    const leftAt = tripRepository.getViewerLeftAt(trip.id);
                    return (
                      <TripCard
                        key={trip.id}
                        trip={trip}
                        personalLabel={personalLabels[trip.id]}
                        leftAt={leftAt}
                        onSelect={(t) =>
                          navigateTo(`/trips/${encodeURIComponent(t.id)}`, {
                            view: 'trip',
                            tripId: t.id,
                          })
                        }
                        onRequestRename={handleOpenRename}
                        onLeaveTrip={(t) => {
                          const candidates = tripRepository
                            .getActiveCrew(t.id)
                            .filter((m) => !m.isAdmin);
                          setLeaveNewAdminId(candidates[0]?.id ?? '');
                          setLeaveError('');
                          setLeaveTarget(t);
                        }}
                        onRemove={handleRemoveTrip}
                      />
                    );
                  })}
                </div>
              )}
            </main>

            {removedTrip && (
              <div className="undo-toast" role="status">
                <span>Removed “{personalLabels[removedTrip.id] || removedTrip.name}”</span>
                <button type="button" className="undo-toast-btn" onClick={handleUndoRemove}>
                  Undo
                </button>
              </div>
            )}

            <div className="fab-container">
              <button
                type="button"
                className="fab-add"
                aria-label="Create or join a trip"
                onClick={() => navigateTo('/add', { view: 'add' })}
              >
                <Plus size={28} strokeWidth={2.4} />
              </button>
            </div>
          </>
        )}

        {route.view === 'add' && (
          <AddActionScreen
            isExiting={isExiting}
            onBack={() => {
              setPendingJoinCode(undefined);
              navigateBackWithTransition('/', { view: 'my-trips' });
            }}
            onTripCreated={handleTripCreated}
            onJoinedTrip={handleJoinedTrip}
            onRefreshOnline={refreshOnlineData}
            initialJoinCode={pendingJoinCode}
          />
        )}

        {route.view === 'join' &&
          (isSignedIn ? (
            <AddActionScreen
              isExiting={isExiting}
              onBack={() => navigateBackWithTransition('/', { view: 'my-trips' })}
              onTripCreated={handleTripCreated}
              onJoinedTrip={handleJoinedTrip}
              onRefreshOnline={refreshOnlineData}
              initialTab="join"
              initialJoinCode={route.tripId}
            />
          ) : (
            <JoinWaitingScreen
              tripId={route.tripId}
              preview={activeJoinPreview}
              isExiting={isExiting}
              onBack={() => navigateBackWithTransition('/', { view: 'my-trips' })}
            />
          ))}

        {route.view === 'trip' && (
          <TripMainScreen
            trip={activeTrip}
            personalLabel={activeTrip ? personalLabels[activeTrip.id] : undefined}
            leftAt={activeTrip ? tripRepository.getViewerLeftAt(activeTrip.id) : null}
            theme={theme}
            soundEnabled={soundEnabled}
            isExiting={isExiting}
            onToggleTheme={toggleTheme}
            onToggleSound={toggleSound}
            onBack={() => navigateBackWithTransition('/', { view: 'my-trips' })}
            onRejoinTrip={
              activeTrip
                ? () => {
                    setPendingJoinCode(activeTrip.joinCode || activeTrip.id);
                    navigateTo('/add', { view: 'add' });
                  }
                : undefined
            }
            onTripClosed={
              activeTrip
                ? () => {
                    refreshTrips();
                    navigateTo(`/trips/${encodeURIComponent(activeTrip.id)}/settlement`, {
                      view: 'trip-feature',
                      tripId: activeTrip.id,
                      feature: 'settlement',
                    });
                  }
                : undefined
            }
            onOpenSubRoute={(feature) => {
              setOpenAddExpenseOnSpending(false);
              navigateTo(`/trips/${encodeURIComponent(route.tripId)}/${feature}`, {
                view: 'trip-feature',
                tripId: route.tripId,
                feature,
              });
            }}
            onOpenAddExpense={() => {
              setOpenAddExpenseOnSpending(true);
              navigateTo(`/trips/${encodeURIComponent(route.tripId)}/spending`, {
                view: 'trip-feature',
                tripId: route.tripId,
                feature: 'spending',
              });
            }}
          />
        )}

        {route.view === 'trip-feature' &&
          (() => {
            const backToTrip = () =>
              navigateBackWithTransition(`/trips/${encodeURIComponent(route.tripId)}`, {
                view: 'trip',
                tripId: route.tripId,
              });
            const backToMyTrips = () =>
              navigateBackWithTransition('/', { view: 'my-trips' });

            if (activeTrip && route.feature === 'notepad') {
              return (
                <NotepadScreen
                  trip={activeTrip}
                  isExiting={isExiting}
                  onBackToTrip={backToTrip}
                />
              );
            }
            if (activeTrip && route.feature === 'todo') {
              return (
                <TodoScreen
                  trip={activeTrip}
                  isExiting={isExiting}
                  onBackToTrip={backToTrip}
                />
              );
            }
            if (activeTrip && route.feature === 'crew') {
              return (
                <CrewScreen
                  trip={activeTrip}
                  isExiting={isExiting}
                  onBackToTrip={backToTrip}
                  onTripUpdated={refreshTrips}
                />
              );
            }
            if (activeTrip && route.feature === 'spending') {
              return (
                <SpendingScreen
                  trip={activeTrip}
                  isExiting={isExiting}
                  initialOpenAdd={openAddExpenseOnSpending}
                  onBackToTrip={() => {
                    setOpenAddExpenseOnSpending(false);
                    backToTrip();
                  }}
                />
              );
            }
            if (activeTrip && route.feature === 'journey') {
              return (
                <JourneyScreen
                  trip={activeTrip}
                  isExiting={isExiting}
                  onBackToTrip={backToTrip}
                  onOpenAddDestination={() =>
                    navigateTo(`/trips/${encodeURIComponent(activeTrip.id)}/destination`, {
                      view: 'trip-feature',
                      tripId: activeTrip.id,
                      feature: 'destination',
                    })
                  }
                  onTripUpdated={() => refreshTrips()}
                />
              );
            }
            if (activeTrip && route.feature === 'settlement') {
              return (
                <SettlementScreen
                  trip={activeTrip}
                  isExiting={isExiting}
                  onBackToTrip={backToTrip}
                  onTripClosed={() => refreshTrips()}
                  onOpenSpendingBill={() => {
                    setOpenAddExpenseOnSpending(false);
                    navigateTo(`/trips/${encodeURIComponent(activeTrip.id)}/spending`, {
                      view: 'trip-feature',
                      tripId: activeTrip.id,
                      feature: 'spending',
                    });
                  }}
                />
              );
            }
            if (activeTrip && route.feature === 'destination') {
              return (
                <DestinationMapScreen
                  trip={activeTrip}
                  isExiting={isExiting}
                  onBackToTrip={backToTrip}
                  onTripUpdated={() => refreshTrips()}
                />
              );
            }
            if (activeTrip && route.feature === 'notice') {
              return (
                <NoticeComposerScreen
                  trip={activeTrip}
                  isExiting={isExiting}
                  onBack={backToTrip}
                  onPublished={() => {
                    setBulletinScrollKey((k) => k + 1);
                    navigateTo(
                      `/trips/${encodeURIComponent(activeTrip.id)}/bulletin`,
                      {
                        view: 'trip-feature',
                        tripId: activeTrip.id,
                        feature: 'bulletin',
                      }
                    );
                  }}
                />
              );
            }
            if (activeTrip && route.feature === 'bulletin') {
              return (
                <BulletinScreen
                  trip={activeTrip}
                  isExiting={isExiting}
                  forceScrollBottomKey={bulletinScrollKey}
                  onBackToTrip={backToTrip}
                  onOpenComposer={() =>
                    navigateTo(
                      `/trips/${encodeURIComponent(activeTrip.id)}/notice`,
                      {
                        view: 'trip-feature',
                        tripId: activeTrip.id,
                        feature: 'notice',
                      }
                    )
                  }
                />
              );
            }

            return (
              <FeaturePlaceholderScreen
                trip={activeTrip}
                feature={route.feature}
                isExiting={isExiting}
                onBackToTrip={backToTrip}
                onBackToMyTrips={backToMyTrips}
              />
            );
          })()}

        {renameTarget && (
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Rename trip for me"
            onClick={() => setRenameTarget(null)}
          >
            <form
              className="modal-sheet"
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSaveRename}
            >
              <h2 style={{ margin: '0 0 6px', fontSize: '17px', fontWeight: 700 }}>
                Rename for me
              </h2>
              <p style={{ margin: '0 0 12px', fontSize: '14px', color: 'var(--ink-muted)' }}>
                Only you see this label. Shared trip name stays “{renameTarget.name}”.
              </p>
              <div className="field-group">
                <input
                  type="text"
                  className="field-input"
                  placeholder="Personal label (leave blank to reset)"
                  value={renameInput}
                  onChange={(e) => setRenameInput(e.target.value)}
                  autoFocus
                />
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => setRenameTarget(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="primary-btn" style={{ marginTop: 0 }}>
                  Save
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Leave Trip Confirmation Modal */}
        {leaveTarget && (() => {
          const viewerId = tripRepository.getCurrentViewerId();
          const isAdmin = leaveTarget.adminUsername.toLowerCase() === viewerId.toLowerCase();
          const otherActiveMembers = tripRepository
            .getActiveCrew(leaveTarget.id)
            .filter((m) => !m.isAdmin);

          return (
            <div
              className="modal-backdrop"
              role="dialog"
              aria-modal="true"
              aria-label="Leave trip"
              onClick={() => setLeaveTarget(null)}
            >
              <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
                <h2 style={{ margin: '0 0 8px', fontSize: '18px', fontWeight: 700 }}>
                  Leave “{personalLabels[leaveTarget.id] || leaveTarget.name}”?
                </h2>
                <p style={{ margin: '0 0 12px', fontSize: '14px', lineHeight: '20px', color: 'var(--ink-muted)' }}>
                  This trip stays saved in My Trips with everything up to now. You won’t see new
                  activity added after you leave, and you can rejoin anytime with the trip code.
                </p>

                {isAdmin && (
                  <div className="field-group" style={{ marginBottom: '12px' }}>
                    {otherActiveMembers.length === 0 ? (
                      <div className="field-error">
                        You are the only active member in this trip. Invite another crewmate before leaving, or use “Remove from My Trips”.
                      </div>
                    ) : (
                      <>
                        <label className="field-label" htmlFor="new-admin-select">
                          Choose new Admin before leaving
                        </label>
                        <select
                          id="new-admin-select"
                          className="field-select"
                          value={leaveNewAdminId}
                          onChange={(e) => {
                            setLeaveNewAdminId(e.target.value);
                            if (leaveError) setLeaveError('');
                          }}
                        >
                          {otherActiveMembers.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </>
                    )}
                  </div>
                )}

                {leaveError && (
                  <div className="field-error" role="alert" style={{ marginBottom: '10px' }}>
                    {leaveError}
                  </div>
                )}
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => setLeaveTarget(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="primary-btn"
                    style={{ marginTop: 0 }}
                    disabled={isAdmin && otherActiveMembers.length === 0}
                    onClick={() => void handleConfirmLeaveTrip()}
                  >
                    {isAdmin ? 'Transfer Admin & Leave' : 'Leave trip'}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
}

function ClerkAppBridge() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { user } = useUser();
  const { signOut } = useClerk();

  return (
    <AppContent
      clerkConfigured
      authLoaded={isLoaded}
      isSignedIn={Boolean(isSignedIn && user)}
      onlineUserId={user?.id ?? null}
      onlineUsername={user?.username ?? user?.firstName ?? user?.id ?? null}
      getToken={getToken}
      onSignOut={() => void signOut({ redirectUrl: '/' })}
    />
  );
}

export function App({ clerkConfigured = false }: { clerkConfigured?: boolean }) {
  if (clerkConfigured) {
    return <ClerkAppBridge />;
  }

  return (
    <AppContent
      clerkConfigured={false}
      authLoaded
      isSignedIn={false}
      onlineUserId={null}
      onlineUsername={null}
      getToken={null}
    />
  );
}

export default App;
