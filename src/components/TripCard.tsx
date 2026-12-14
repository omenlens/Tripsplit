import { useEffect, useRef, useState } from 'react';
import { Check, CheckCircle2, Copy, LogOut, MoreHorizontal, Pencil, Trash2, Users } from 'lucide-react';
import type { Trip } from '../types/trip';
import { formatJoinedDateTime } from '../utils/dateTime';
import { RouteThumbnail } from './RouteThumbnail';

interface TripCardProps {
  trip: Trip;
  personalLabel?: string;
  leftAt?: string | null;
  onSelect: (trip: Trip) => void;
  onRequestRename: (trip: Trip) => void;
  onLeaveTrip?: (trip: Trip) => void;
  onRemove: (trip: Trip) => void;
}

export function TripCard({
  trip,
  personalLabel,
  leftAt = null,
  onSelect,
  onRequestRename,
  onLeaveTrip,
  onRemove,
}: TripCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function handleOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  const displayName = personalLabel?.trim() || trip.name;

  return (
    <article className="trip-card">
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(trip)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(trip);
          }
        }}
        style={{ cursor: 'pointer' }}
        aria-label={`Open ${displayName} summary`}
      >
        <RouteThumbnail
          startLocation={trip.startLocation}
          endLocation={trip.endLocation}
          theme={trip.theme}
        />
      </div>

      <div className="trip-card-header-row">
        <div
          role="button"
          tabIndex={0}
          onClick={() => onSelect(trip)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelect(trip);
            }
          }}
          style={{ flex: 1, minWidth: 0, cursor: 'pointer' }}
        >
          <p className="trip-card-route-text">
            {trip.startLocation} → {trip.endLocation}
          </p>
          <h3 className="trip-card-title">{displayName}</h3>
          {personalLabel && (
            <div className="trip-card-personal-tag">Shared: {trip.name}</div>
          )}
        </div>

        <div ref={menuRef} style={{ position: 'relative' }}>
          <button
            type="button"
            className="card-menu-btn"
            aria-label={`More options for ${displayName}`}
            aria-expanded={menuOpen}
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((o) => !o);
            }}
          >
            <MoreHorizontal size={17} />
          </button>

          {menuOpen && (
            <div className="card-menu-dropdown" role="menu">
              <button
                type="button"
                role="menuitem"
                className="card-menu-item"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(false);
                  onRequestRename(trip);
                }}
              >
                <Pencil size={14} />
                <span>Rename for me</span>
              </button>
              {!leftAt && onLeaveTrip && (
                <button
                  type="button"
                  role="menuitem"
                  className="card-menu-item"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(false);
                    onLeaveTrip(trip);
                  }}
                >
                  <LogOut size={14} />
                  <span>Leave trip</span>
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="card-menu-item card-menu-item--danger"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(false);
                  onRemove(trip);
                }}
              >
                <Trash2 size={14} />
                <span>Remove from My Trips</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: 'auto', paddingTop: '8px' }}>
        <div
          role="button"
          tabIndex={0}
          onClick={() => onSelect(trip)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelect(trip);
            }
          }}
          className="trip-card-meta"
          style={{ cursor: 'pointer' }}
        >
          <Users size={13} />
          <span>
            {trip.currentTravellers}{' '}
            {trip.currentTravellers === 1 ? 'traveller' : 'travellers'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' }}>
          <span
            className={`status-pill ${
              leftAt
                ? 'status-pill--completed'
                : trip.status === 'active'
                  ? 'status-pill--active'
                  : 'status-pill--completed'
            }`}
          >
            {trip.status === 'completed' && !leftAt && <CheckCircle2 size={12} />}
            {leftAt
              ? `Left · ${formatJoinedDateTime(leftAt)}`
              : trip.status === 'active'
                ? 'Active'
                : 'Completed'}
          </span>

          <button
            type="button"
            className="back-btn"
            style={{
              minHeight: '26px',
              padding: '3px 8px',
              fontSize: '11.5px',
              fontWeight: 700,
              letterSpacing: '0.03em',
            }}
            onClick={(e) => {
              e.stopPropagation();
              const code = trip.joinCode || trip.id;
              void navigator.clipboard?.writeText(code);
              setCopiedCode(true);
              window.setTimeout(() => setCopiedCode(false), 1600);
            }}
            aria-label={`Copy trip code ${trip.joinCode || trip.id}`}
            title="Copy trip code"
          >
            {copiedCode ? <Check size={11} /> : <Copy size={11} />}
            <span>{copiedCode ? 'Copied!' : trip.joinCode || trip.id}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
