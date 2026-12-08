import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, History, Trash2, Users, X } from 'lucide-react';
import { tripRepository } from '../services/tripRepository';
import { removeOnlineCrewMemberRpc } from '../services/onlineSync';
import type { Trip, TripCrewMember } from '../types/trip';
import { formatJoinedDateTime } from '../utils/dateTime';

interface CrewScreenProps {
  trip: Trip;
  isExiting: boolean;
  onBackToTrip: () => void;
  onTripUpdated: () => void;
}

function StickFigureAvatar() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="8.5" r="3.2" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="10.8" cy="8" r="0.65" fill="currentColor" />
      <circle cx="13.2" cy="8" r="0.65" fill="currentColor" />
      <path d="M10.7 9.7 Q12 10.7 13.3 9.7" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M6.5 19.5 C6.5 16 9 14 12 14 C15 14 17.5 16 17.5 19.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function CrewScreen({
  trip,
  isExiting,
  onBackToTrip,
  onTripUpdated,
}: CrewScreenProps) {
  const viewerId = tripRepository.getCurrentViewerId();
  const isAdmin = trip.adminUsername.toLowerCase() === viewerId.toLowerCase();

  const [members, setMembers] = useState<TripCrewMember[]>(() =>
    tripRepository.getActiveCrew(trip.id)
  );
  const [maxTravellers, setMaxTravellers] = useState<number>(trip.maxTravellers);
  const [removeTarget, setRemoveTarget] = useState<TripCrewMember | null>(null);
  const [error, setError] = useState('');

  // Capacity editor modal state
  const [capacityOpen, setCapacityOpen] = useState(false);
  const [newMaxDraft, setNewMaxDraft] = useState(String(trip.maxTravellers));
  const [capacityError, setCapacityError] = useState('');

  // Crew History modal state
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyView, setHistoryView] = useState<'time' | 'member'>('time');

  useEffect(() => {
    setMembers(tripRepository.getActiveCrew(trip.id));
    setMaxTravellers(trip.maxTravellers);
    setNewMaxDraft(String(trip.maxTravellers));
    setRemoveTarget(null);
    setError('');
  }, [trip.id, trip.maxTravellers]);

  async function handleConfirmRemove() {
    if (!removeTarget) return;
    const onlineSb = tripRepository.getOnlineSupabase();
    if (tripRepository.isOnlineMode() && onlineSb) {
      const rpcRes = await removeOnlineCrewMemberRpc(onlineSb, trip.id, removeTarget.id);
      if (!rpcRes.ok) {
        setError(rpcRes.error ?? 'Could not remove crew member.');
        setRemoveTarget(null);
        return;
      }
      setRemoveTarget(null);
      setError('');
      onTripUpdated();
      return;
    }

    const result = tripRepository.removeCrewMember(trip.id, removeTarget.id, viewerId);
    if (result.error) {
      setError(result.error);
      setRemoveTarget(null);
      return;
    }
    setMembers(result.members);
    setRemoveTarget(null);
    setError('');
    onTripUpdated();
  }

  function handleSaveCapacity(e: FormEvent) {
    e.preventDefault();
    const parsed = Number(newMaxDraft);
    const result = tripRepository.updateMaxTravellers(trip.id, parsed);
    if (result.error) {
      setCapacityError(result.error);
      return;
    }
    if (result.trip) {
      setMaxTravellers(result.trip.maxTravellers);
      onTripUpdated();
    }
    setCapacityError('');
    setCapacityOpen(false);
  }

  return (
    <section
      className={`screen-panel ${isExiting ? 'screen-panel--exit' : 'screen-panel--enter'}`}
      aria-label="Crew"
    >
      <div className="subscreen-topbar">
        <button type="button" className="back-btn" onClick={onBackToTrip}>
          <ArrowLeft size={16} />
          <span>Back</span>
        </button>

        <span className="preview-badge">
          <Users size={13} />
          <span>
            {members.length} / {maxTravellers} travellers
          </span>
        </span>
      </div>

      <h1 className="page-title-serif" style={{ margin: '0 0 14px' }}>
        Crew
      </h1>

      {error && (
        <div className="field-error" role="alert" style={{ marginBottom: '10px' }}>
          {error}
        </div>
      )}

      <div style={{ flex: 1 }}>
        <ul className="crew-list" aria-label="Trip members">
          {members.map((member) => {
            const colorSlot = member.colorIndex % 5;
            const joinedLabel = formatJoinedDateTime(member.joinedAt ?? member.createdAt);
            return (
              <li
                key={member.id}
                className={`crew-bar crew-bar--color-${colorSlot}`}
              >
                <div className="crew-bar-inner">
                  <span className="crew-avatar" aria-hidden="true">
                    <StickFigureAvatar />
                  </span>
                  <div className="crew-member-info">
                    <span className="crew-name">{member.name}</span>
                    {joinedLabel && (
                      <span className="crew-joined-at">Joined {joinedLabel}</span>
                    )}
                  </div>
                  {member.isAdmin ? (
                    <span className="crew-admin-tag">Admin</span>
                  ) : isAdmin ? (
                    <button
                      type="button"
                      className="crew-remove-btn"
                      onClick={() => setRemoveTarget(member)}
                      aria-label={`Remove ${member.name}`}
                      title={`Remove ${member.name}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>

        <button
          type="button"
          className="crew-bar crew-history-bar"
          onClick={() => setHistoryOpen(true)}
          aria-label="Open Crew History"
        >
          <div className="crew-bar-inner">
            <span className="crew-avatar" aria-hidden="true">
              <History size={17} />
            </span>
            <div className="crew-member-info">
              <span className="crew-name">Crew History</span>
              <span className="crew-joined-at">
                See everyone who joined or left &amp; when
              </span>
            </div>
          </div>
        </button>
      </div>

      {/* Bottom-right Capacity Box (Admin only) */}
      {isAdmin && (
        <div className="crew-capacity-footer">
          <button
            type="button"
            className="crew-capacity-box"
            onClick={() => {
              setNewMaxDraft(String(maxTravellers));
              setCapacityError('');
              setCapacityOpen(true);
            }}
            aria-label={`Edit trip capacity, currently ${maxTravellers} crewmates`}
          >
            <span>Capacity: {maxTravellers}</span>
          </button>
        </div>
      )}

      {/* Crew History Modal */}
      {historyOpen && (() => {
        const { members: allMembers, events } = tripRepository.getCrewHistory(trip.id);

        // Compute join occurrence number per member so rejoins show e.g. "Joined (1st)", "Rejoined (2nd)"
        const joinCounts: Record<string, number> = {};
        const labeledEvents = events.map((ev) => {
          let label: string = ev.action;
          if (ev.action === 'joined' || ev.action === 'rejoined') {
            joinCounts[ev.memberId] = (joinCounts[ev.memberId] ?? 0) + 1;
            const n = joinCounts[ev.memberId];
            label = n === 1 ? 'Joined (1st)' : `Rejoined (#${n})`;
          } else if (ev.action === 'left') {
            label = 'Left trip';
          } else if (ev.action === 'removed') {
            label = 'Removed by Admin';
          }
          return { ...ev, label };
        });

        return (
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Crew History"
            onClick={() => setHistoryOpen(false)}
          >
            <div
              className="modal-sheet"
              style={{ maxWidth: '375px', maxHeight: '82vh', overflowY: 'auto' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '12px',
                }}
              >
                <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>
                  Crew History
                </h2>
                <button
                  type="button"
                  className="back-btn"
                  style={{ minHeight: '30px', padding: '4px 8px' }}
                  onClick={() => setHistoryOpen(false)}
                  aria-label="Close Crew History"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="spending-tabs" role="tablist" aria-label="Crew history view" style={{ marginBottom: '14px' }}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={historyView === 'time'}
                  className={`spending-tab-btn ${historyView === 'time' ? 'spending-tab-btn--active' : ''}`}
                  onClick={() => setHistoryView('time')}
                >
                  By Time
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={historyView === 'member'}
                  className={`spending-tab-btn ${historyView === 'member' ? 'spending-tab-btn--active' : ''}`}
                  onClick={() => setHistoryView('member')}
                >
                  By Member
                </button>
              </div>

              {historyView === 'time' ? (
                labeledEvents.length === 0 ? (
                  <p style={{ margin: 0, fontSize: '13.5px', color: 'var(--ink-muted)' }}>
                    No crew events recorded yet.
                  </p>
                ) : (
                  <ol
                    style={{
                      margin: 0,
                      paddingLeft: 0,
                      listStyle: 'none',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}
                  >
                    {labeledEvents.map((ev, idx) => {
                      const slot = ev.colorIndex % 5;
                      return (
                        <li
                          key={ev.id}
                          className={`crew-bar crew-bar--color-${slot}`}
                          style={{ padding: '9px 14px' }}
                        >
                          <div className="crew-bar-inner">
                            <span
                              style={{
                                fontSize: '12px',
                                fontWeight: 700,
                                minWidth: '20px',
                                color: 'var(--ink-muted)',
                              }}
                            >
                              #{idx + 1}
                            </span>
                            <div className="crew-member-info">
                              <span className="crew-name" style={{ fontSize: '14.5px' }}>
                                {ev.name}
                              </span>
                              <span className="crew-joined-at">
                                {ev.label} · {formatJoinedDateTime(ev.timestamp)}
                              </span>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {allMembers.map((m) => {
                    const slot = m.colorIndex % 5;
                    const memberEvents = labeledEvents.filter((ev) => ev.memberId === m.id);
                    const isLeft = Boolean(m.leftAt);
                    return (
                      <div key={`hist-mem-${m.id}`}>
                        <div
                          className={`crew-bar crew-bar--color-${slot}`}
                          style={{ padding: '9px 14px', opacity: isLeft ? 0.85 : 1 }}
                        >
                          <div className="crew-bar-inner">
                            <span
                              className="crew-avatar"
                              style={{ width: '28px', height: '28px' }}
                              aria-hidden="true"
                            >
                              <StickFigureAvatar />
                            </span>
                            <div className="crew-member-info">
                              <span className="crew-name" style={{ fontSize: '14.5px' }}>
                                {m.name}
                              </span>
                              <span className="crew-joined-at">
                                {memberEvents.length}{' '}
                                {memberEvents.length === 1 ? 'record' : 'records'}
                              </span>
                            </div>
                            <span className="crew-admin-tag">
                              {m.isAdmin ? 'Admin' : isLeft ? 'Left' : 'Active'}
                            </span>
                          </div>
                        </div>
                        {memberEvents.length > 0 && (
                          <ol
                            style={{
                              margin: '6px 0 0',
                              paddingLeft: '26px',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '4px',
                              fontSize: '12.5px',
                              color: 'var(--ink-muted)',
                            }}
                          >
                            {memberEvents.map((ev) => (
                              <li key={ev.id}>
                                <strong style={{ color: 'var(--ink)' }}>{ev.label}</strong> ·{' '}
                                {formatJoinedDateTime(ev.timestamp)}
                              </li>
                            ))}
                          </ol>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Remove Member Confirmation Dialog */}
      {removeTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Remove crew member"
          onClick={() => setRemoveTarget(null)}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ margin: '0 0 8px', fontSize: '18px', fontWeight: 700 }}>
              Remove {removeTarget.name}?
            </h2>
            <p style={{ margin: '0 0 14px', fontSize: '14px', lineHeight: '20px', color: 'var(--ink-muted)' }}>
              They will be removed from the active Crew list and lose live access to this trip.
              Past expense shares and settlement records will be preserved.
            </p>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setRemoveTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="primary-btn"
                style={{ marginTop: 0 }}
                onClick={handleConfirmRemove}
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Capacity Modal */}
      {capacityOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Update trip capacity"
          onClick={() => setCapacityOpen(false)}
        >
          <form
            className="modal-sheet"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveCapacity}
          >
            <h2 style={{ margin: '0 0 12px', fontSize: '18px', fontWeight: 700 }}>
              Crew Capacity
            </h2>

            <div className="capacity-line">
              <span>Earlier maximum number of crewmates - </span>
              <strong>{maxTravellers}</strong>
            </div>

            <div className="capacity-line" style={{ marginBottom: '12px' }}>
              <label htmlFor="new-max-crew" style={{ display: 'block', marginBottom: '6px' }}>
                New maximum number of crewmates -
              </label>
              <input
                id="new-max-crew"
                type="number"
                min={members.length}
                max={50}
                className="field-input"
                value={newMaxDraft}
                onChange={(e) => {
                  setNewMaxDraft(e.target.value);
                  if (capacityError) setCapacityError('');
                }}
                autoFocus
              />
              {capacityError && <div className="field-error">{capacityError}</div>}
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setCapacityOpen(false)}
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
    </section>
  );
}
