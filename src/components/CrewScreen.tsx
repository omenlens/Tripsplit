import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Trash2, Users } from 'lucide-react';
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
