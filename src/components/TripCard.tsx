import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, MoreHorizontal, Pencil, Trash2, Users } from 'lucide-react';
import type { Trip } from '../types/trip';
import { RouteThumbnail } from './RouteThumbnail';

interface TripCardProps {
  trip: Trip;
  personalLabel?: string;
  onSelect: (trip: Trip) => void;
  onRequestRename: (trip: Trip) => void;
  onRemove: (trip: Trip) => void;
}

export function TripCard({
  trip,
  personalLabel,
  onSelect,
  onRequestRename,
  onRemove,
}: TripCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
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

      <div
        role="button"
        tabIndex={-1}
        onClick={() => onSelect(trip)}
        style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column' }}
      >
        <div className="trip-card-meta">
          <Users size={13} />
          <span>
            {trip.currentTravellers}{' '}
            {trip.currentTravellers === 1 ? 'traveller' : 'travellers'}
          </span>
        </div>

        <span
          className={`status-pill ${
            trip.status === 'active' ? 'status-pill--active' : 'status-pill--completed'
          }`}
        >
          {trip.status === 'completed' && <CheckCircle2 size={12} />}
          {trip.status === 'active' ? 'Active' : 'Completed'}
        </span>
      </div>
    </article>
  );
}
