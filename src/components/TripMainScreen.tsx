import { useState, type FormEvent } from 'react';
import { ArrowLeft, Check, Copy, Link2, Lock, MapPin, Megaphone, Pencil, Plus, RotateCcw, Users } from 'lucide-react';
import { CalendarIcon3D } from './Icons3D';
import { tripRepository } from '../services/tripRepository';
import type { Trip } from '../types/trip';
import { formatJoinedDateTime } from '../utils/dateTime';
import { playSoundEvent } from '../utils/soundEffects';
import { InteractiveRouteMap } from './InteractiveRouteMap';

export type TripSubRouteKey =
  | 'spending'
  | 'journey'
  | 'memories'
  | 'settlement'
  | 'crew'
  | 'todo'
  | 'bulletin'
  | 'notepad'
  | 'notice'
  | 'destination'
  | 'tools'
  | 'settings'
  | 'sound-theme';

interface TripMainScreenProps {
  trip: Trip | null;
  personalLabel?: string;
  leftAt?: string | null;
  isExiting: boolean;
  onBack: () => void;
  onOpenSubRoute: (subRoute: TripSubRouteKey) => void;
  onRejoinTrip?: () => void;
  onTripClosed?: () => void;
  onTripUpdated?: () => void;
}

function formatDateRangeAndDuration(startDate?: string, endDate?: string): {
  label: string;
  progressPct: number | null;
  progressText: string | null;
} {
  if (!startDate && !endDate) {
    return { label: 'Dates not set', progressPct: null, progressText: null };
  }
  const s = startDate ? new Date(startDate) : null;
  const e = endDate ? new Date(endDate) : null;
  const sValid = s && !Number.isNaN(s.getTime());
  const eValid = e && !Number.isNaN(e.getTime());

  const fmt = (d: Date) =>
    d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  if (sValid && eValid) {
    const msPerDay = 86400000;
    const totalDays = Math.max(1, Math.round((e.getTime() - s.getTime()) / msPerDay) + 1);
    const now = Date.now();
    let progressPct: number | null = null;
    let progressText: string | null = null;
    if (now < s.getTime()) {
      const daysUntil = Math.ceil((s.getTime() - now) / msPerDay);
      progressPct = 0;
      progressText = `Starts in ${daysUntil} day${daysUntil === 1 ? '' : 's'}`;
    } else if (now > e.getTime()) {
      progressPct = 100;
      progressText = `Completed (${totalDays} day${totalDays === 1 ? '' : 's'})`;
    } else {
      const elapsedDays = Math.min(totalDays, Math.max(1, Math.floor((now - s.getTime()) / msPerDay) + 1));
      progressPct = Math.round((elapsedDays / totalDays) * 100);
      progressText = `Day ${elapsedDays} of ${totalDays}`;
    }
    return {
      label: `${fmt(s)} – ${fmt(e)} (${totalDays} day${totalDays === 1 ? '' : 's'})`,
      progressPct,
      progressText,
    };
  }
  if (sValid) return { label: `From ${fmt(s)}`, progressPct: null, progressText: null };
  if (eValid) return { label: `Until ${fmt(e)}`, progressPct: null, progressText: null };
  return { label: 'Dates not set', progressPct: null, progressText: null };
}

export function TripMainScreen({
  trip,
  personalLabel,
  leftAt = null,
  isExiting,
  onBack,
  onOpenSubRoute,
  onRejoinTrip,
  onTripClosed,
  onTripUpdated,
}: TripMainScreenProps) {
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [closeError, setCloseError] = useState('');
  const [dateModalOpen, setDateModalOpen] = useState(false);
  const [startDateDraft, setStartDateDraft] = useState(trip?.startDate ?? '');
  const [endDateDraft, setEndDateDraft] = useState(trip?.endDate ?? '');
  const [dateError, setDateError] = useState('');
  const [savingDates, setSavingDates] = useState(false);
  const [restartBusy, setRestartBusy] = useState(false);

  const viewerId = tripRepository.getCurrentViewerId();
  const isAdmin = tripRepository.isViewerAdmin(trip, viewerId);

  if (!trip) {
    return (
      <section
        className={`screen-panel ${isExiting ? 'screen-panel--exit' : 'screen-panel--enter'}`}
        aria-label="Trip not found"
      >
        <div className="subscreen-topbar">
          <button type="button" className="back-btn" onClick={onBack}>
            <ArrowLeft size={16} />
            <span>Back to My Trips</span>
          </button>
        </div>

        <div className="form-card" style={{ textAlign: 'center', padding: '28px 20px' }}>
          <h1
            style={{
              fontFamily: 'var(--font-serif)',
              fontWeight: 700,
              fontSize: '30px',
              lineHeight: '36px',
              margin: '0 0 8px',
            }}
          >
            Trip not found
          </h1>
          <p style={{ margin: '0 0 18px', fontSize: '14px', color: 'var(--ink-muted)' }}>
            We couldn’t find a saved trip with that ID on this device.
          </p>
          <button type="button" className="primary-btn" onClick={onBack}>
            Back to My Trips
          </button>
        </div>
      </section>
    );
  }

  const displayName = personalLabel?.trim() || trip.name;
  const crew = tripRepository.getCrew(trip.id);
  const notices = tripRepository.getNotices(trip.id);
  const latestNotice = notices.length > 0 ? notices[notices.length - 1] : null;
  const restartState = tripRepository.getRestartState(trip.id);
  const viewerNeedsConsent = Boolean(
    restartState &&
      restartState.pendingUserIds.some((uid) => uid.toLowerCase() === viewerId.toLowerCase())
  );
  const { label: dateLabel, progressPct, progressText } = formatDateRangeAndDuration(
    trip.startDate,
    trip.endDate
  );

  function openDateEditor() {
    if (!trip || !isAdmin || trip.status !== 'active') return;
    setStartDateDraft(trip.startDate ?? '');
    setEndDateDraft(trip.endDate ?? '');
    setDateError('');
    setDateModalOpen(true);
  }

  async function handleSaveDates(e: FormEvent) {
    e.preventDefault();
    if (!trip) return;
    setSavingDates(true);
    setDateError('');
    const res = await tripRepository.updateTripDates(
      trip.id,
      startDateDraft,
      endDateDraft,
      viewerId
    );
    setSavingDates(false);
    if (res.error) {
      setDateError(res.error);
      return;
    }
    setDateModalOpen(false);
    onTripUpdated?.();
  }

  // Determine Next stop dynamically (first intermediate stop, or final destination)
  const firstStop = trip.stops && trip.stops.length > 0 ? trip.stops[0] : null;
  const nextStopName = firstStop ? firstStop.name : trip.endLocation;
  const nextStopSub = firstStop
    ? firstStop.arrivalTime || firstStop.note || `Stop 1 of ${(trip.stops?.length ?? 0) + 1}`
    : `Final destination · ${trip.endLocation}`;

  return (
    <section
      className={`main-trip-screen ${isExiting ? 'screen-panel--exit' : 'screen-panel--enter'}`}
      aria-label={displayName}
    >
      {/* Top Bar: Back arrow + Centered TripSplit Logo */}
      <header className="home-topbar">
        <button
          type="button"
          className="icon-back-btn"
          onClick={onBack}
          aria-label="Back to My Trips"
          title="Back to My Trips"
        >
          <ArrowLeft size={20} />
        </button>

        <div className="home-brand-center">
          <MapPin size={18} color="var(--accent)" />
          <span>TripSplit</span>
        </div>

        <span style={{ width: '40px' }} aria-hidden="true" />
      </header>

      {/* Hero: Trip Title + Crew (N) Button + Dates + Progress */}
      <div className="home-hero-block">
        <div className="home-title-row">
          <h1 className="home-trip-title">{displayName}</h1>
          <button
            type="button"
            className="crew-pill-btn"
            data-sound-event="nav_crew"
            onClick={() => onOpenSubRoute('crew')}
            aria-label={`Crew (${crew.length})`}
          >
            <Users size={16} />
            <span>Crew ({crew.length})</span>
          </button>
        </div>

        {isAdmin && trip.status === 'active' ? (
          <button
            type="button"
            className="home-dates-line home-dates-line--editable"
            onClick={openDateEditor}
            aria-label="Edit trip start and end dates"
            title="Edit trip start and end dates (Admin only)"
          >
            <CalendarIcon3D size={16} />
            <span>{dateLabel}</span>
            <Pencil size={12} style={{ opacity: 0.75 }} />
          </button>
        ) : (
          <div className="home-dates-line">
            <CalendarIcon3D size={16} />
            <span>{dateLabel}</span>
            {trip.status === 'completed' && (
              <span className="status-pill status-pill--completed" style={{ fontSize: '11px', marginLeft: '4px' }}>
                <Lock size={10} />
                Trip Ended
              </span>
            )}
          </div>
        )}

        {trip.status === 'completed' && (
          <div
            style={{
              marginTop: '10px',
              padding: '10px 12px',
              borderRadius: '14px',
              backgroundColor: 'var(--bg-card)',
              border: '1.5px solid var(--border-warm)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '13px' }}>
              <Lock size={14} color="var(--accent)" />
              <span>This trip has ended</span>
            </div>
            <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
              Expenses and Journey are locked. You can still settle balances, write Private Notes, and use To-do.
            </div>
            {restartState && (
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: '10px',
                  backgroundColor: 'var(--bg-parchment)',
                  border: '1px solid var(--border-warm)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <div style={{ fontSize: '12px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <RotateCcw size={13} color="var(--accent)" />
                  <span>
                    Restart requested by Admin ({restartState.consentedUserIds.length}/{restartState.requiredUserIds.length} active members consented)
                  </span>
                </div>
                {viewerNeedsConsent && (
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      className="back-btn"
                      disabled={restartBusy}
                      style={{
                        minHeight: '30px',
                        padding: '3px 10px',
                        fontSize: '12px',
                        fontWeight: 700,
                        background: 'var(--accent)',
                        color: 'var(--accent-contrast)',
                        borderColor: 'var(--accent)',
                      }}
                      onClick={() => {
                        void (async () => {
                          setRestartBusy(true);
                          await tripRepository.consentRestartTrip(trip.id, viewerId);
                          setRestartBusy(false);
                          onTripUpdated?.();
                        })();
                      }}
                    >
                      Approve Restart
                    </button>
                    <button
                      type="button"
                      className="back-btn"
                      disabled={restartBusy}
                      style={{ minHeight: '30px', padding: '3px 10px', fontSize: '12px' }}
                      onClick={() => {
                        void (async () => {
                          setRestartBusy(true);
                          await tripRepository.cancelRestartTrip(trip.id, viewerId);
                          setRestartBusy(false);
                          onTripUpdated?.();
                        })();
                      }}
                    >
                      Decline
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {progressPct !== null && progressText && (
          <div className="home-progress-wrap">
            <div className="home-progress-meta">
              <span>Trip progress</span>
              <span>{progressText}</span>
            </div>
            <div className="home-progress-track" role="progressbar" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100}>
              <div className="home-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
          </div>
        )}

        {trip.joinCode && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '6px',
              flexWrap: 'wrap',
              marginTop: '10px',
              padding: '6px 10px',
              borderRadius: '12px',
              backgroundColor: 'color-mix(in srgb, var(--bg-card) 92%, transparent)',
              border: '1px solid var(--border-warm)',
            }}
          >
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ink-muted)' }}>
              Code: <strong style={{ color: 'var(--ink)' }}>{trip.joinCode}</strong>
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="back-btn"
                data-sound="none"
                style={{ minHeight: '28px', padding: '2px 8px', fontSize: '11.5px' }}
                onClick={() => {
                  void navigator.clipboard?.writeText(trip.joinCode ?? '').then(() => {
                    playSoundEvent('copy_confirmed');
                  });
                  setCopiedType('code');
                  window.setTimeout(() => setCopiedType(null), 1600);
                }}
              >
                {copiedType === 'code' ? <Check size={12} /> : <Copy size={12} />}
                <span>{copiedType === 'code' ? 'Copied' : 'Copy code'}</span>
              </button>
              <button
                type="button"
                className="back-btn"
                data-sound="none"
                style={{ minHeight: '28px', padding: '2px 8px', fontSize: '11.5px' }}
                onClick={() => {
                  const inviteUrl = `${window.location.origin}/join/${encodeURIComponent(trip.joinCode ?? '')}`;
                  void navigator.clipboard?.writeText(inviteUrl).then(() => {
                    playSoundEvent('copy_confirmed');
                  });
                  setCopiedType('link');
                  window.setTimeout(() => setCopiedType(null), 1600);
                }}
              >
                {copiedType === 'link' ? <Check size={12} /> : <Link2 size={12} />}
                <span>{copiedType === 'link' ? 'Link copied' : 'Invite link'}</span>
              </button>
              {isAdmin && trip.status === 'active' && (
                <button
                  type="button"
                  className="back-btn"
                  style={{ minHeight: '28px', padding: '2px 8px', fontSize: '11.5px', fontWeight: 700 }}
                  onClick={() => setCloseConfirmOpen(true)}
                >
                  Close Trip
                </button>
              )}
            </div>
          </div>
        )}

        {leftAt && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              flexWrap: 'wrap',
              padding: '8px 12px',
              marginTop: '8px',
              borderRadius: '12px',
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-warm)',
              fontSize: '12.5px',
            }}
          >
            <span style={{ color: 'var(--ink-muted)' }}>
              Left on <strong>{formatJoinedDateTime(leftAt)}</strong> · Showing activity up to when you left.
            </span>
            {onRejoinTrip && (
              <button
                type="button"
                className="back-btn"
                style={{ minHeight: '28px', padding: '3px 10px', fontSize: '12px', fontWeight: 700 }}
                onClick={onRejoinTrip}
              >
                Rejoin
              </button>
            )}
          </div>
        )}
      </div>

      {/* Illustrated Interactive Route Map */}
      <InteractiveRouteMap
        trip={trip}
        onOpenJourney={() => onOpenSubRoute('journey')}
        onOpenSpending={() => onOpenSubRoute('spending')}
      />

      {/* Next Stop Card */}
      <button
        type="button"
        className="home-next-stop-card"
        onClick={() => onOpenSubRoute('journey')}
        aria-label={`Next stop: ${nextStopName}`}
      >
        <div className="home-next-stop-thumb" aria-hidden="true">
          <img
            src="/icons/journey.png"
            alt=""
            width={54}
            height={54}
            style={{ objectFit: 'contain' }}
          />
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="home-next-stop-label">Next stop</div>
          <div className="home-next-stop-title">{nextStopName}</div>
          <div className="home-next-stop-sub">
            <CalendarIcon3D size={14} />
            <span>{nextStopSub}</span>
          </div>
        </div>
      </button>

      {/* Notices / Bulletin Card on Home */}
      <div className="home-notices-card" aria-label="Trip notices">
        <div className="home-notices-header">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '14px' }}>
            <Megaphone size={15} color="var(--accent)" />
            <span>Notices ({notices.length})</span>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <button
              type="button"
              className="back-btn"
              style={{ minHeight: '30px', padding: '2px 9px', fontSize: '12px' }}
              onClick={() => onOpenSubRoute('bulletin')}
            >
              See all
            </button>
            {!leftAt && trip.status === 'active' && (
              <button
                type="button"
                className="back-btn"
                style={{
                  minHeight: '30px',
                  padding: '2px 10px',
                  fontSize: '12px',
                  fontWeight: 700,
                  background: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                  borderColor: 'var(--accent)',
                }}
                onClick={() => onOpenSubRoute('notice')}
              >
                <Plus size={13} />
                <span>Add notice</span>
              </button>
            )}
          </div>
        </div>
        {latestNotice ? (
          <div className="home-notices-preview" onClick={() => onOpenSubRoute('bulletin')}>
            <strong style={{ color: 'var(--ink)' }}>
              @{tripRepository.resolveMemberDisplayName(trip.id, latestNotice.authorId)}:
            </strong>{' '}
            <span>{latestNotice.body}</span>
          </div>
        ) : (
          <div className="home-notices-empty">
            No notices posted yet. Tap Add notice to share an update with the crew.
          </div>
        )}
      </div>

      {dateModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Edit trip dates"
          onClick={() => setDateModalOpen(false)}
        >
          <form
            className="modal-sheet"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveDates}
          >
            <h2 style={{ margin: '0 0 8px', fontFamily: 'var(--font-serif)', fontSize: '20px', fontWeight: 700 }}>
              Edit Trip Dates
            </h2>
            <p style={{ margin: '0 0 12px', fontSize: '13px', color: 'var(--ink-muted)' }}>
              Only the Trip Admin can update the start and end dates.
            </p>
            <div className="field-row-2">
              <div className="field-group">
                <label className="field-label" htmlFor="edit-trip-start">
                  Start date
                </label>
                <input
                  id="edit-trip-start"
                  type="date"
                  className="field-input"
                  value={startDateDraft}
                  onChange={(e) => setStartDateDraft(e.target.value)}
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="edit-trip-end">
                  End date
                </label>
                <input
                  id="edit-trip-end"
                  type="date"
                  className="field-input"
                  value={endDateDraft}
                  onChange={(e) => setEndDateDraft(e.target.value)}
                />
              </div>
            </div>
            {dateError && (
              <div className="field-error" role="alert" style={{ marginBottom: '10px' }}>
                {dateError}
              </div>
            )}
            <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
              <button
                type="button"
                className="secondary-btn"
                disabled={savingDates}
                onClick={() => setDateModalOpen(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="primary-btn"
                style={{ marginTop: 0 }}
                disabled={savingDates}
              >
                {savingDates ? 'Saving…' : 'Save Dates'}
              </button>
            </div>
          </form>
        </div>
      )}

      {closeConfirmOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Close trip"
          onClick={() => setCloseConfirmOpen(false)}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ margin: '0 0 8px', fontSize: '18px', fontWeight: 700 }}>
              Close “{trip.name}”?
            </h2>
            <p style={{ margin: '0 0 14px', fontSize: '14px', color: 'var(--ink-muted)' }}>
              Closing the trip locks new joins and new group expenses, and opens the End-of-Trip Analysis and minimised settlement plan.
            </p>
            {closeError && (
              <div className="field-error" role="alert" style={{ marginBottom: '10px' }}>
                {closeError}
              </div>
            )}
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                className="secondary-btn"
                disabled={isClosing}
                onClick={() => {
                  setCloseConfirmOpen(false);
                  setCloseError('');
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="primary-btn"
                style={{ marginTop: 0 }}
                disabled={isClosing}
                onClick={() => {
                  void (async () => {
                    setIsClosing(true);
                    setCloseError('');
                    const res = await tripRepository.closeTrip(trip.id, viewerId);
                    setIsClosing(false);
                    if (res.error) {
                      setCloseError(res.error);
                      return;
                    }
                    setCloseConfirmOpen(false);
                    onTripClosed?.();
                  })();
                }}
              >
                {isClosing ? 'Closing…' : 'Close Trip'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
