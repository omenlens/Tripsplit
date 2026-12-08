import { useState, type FormEvent } from 'react';
import { ArrowLeft, Calendar, CheckCircle2, Coins, ShieldCheck, Users } from 'lucide-react';
import { CURRENT_USER } from '../data/mockTrips';
import type { Trip, UpdateTripSummaryInput } from '../types/trip';
import { RouteThumbnail } from './RouteThumbnail';

interface TripSummaryScreenProps {
  trip: Trip;
  personalLabel?: string;
  isExiting: boolean;
  isPresetReadonly: boolean;
  onBack: () => void;
  onUpdateTrip: (tripId: string, updates: UpdateTripSummaryInput) => void;
}

export function TripSummaryScreen({
  trip,
  personalLabel,
  isExiting,
  isPresetReadonly,
  onBack,
  onUpdateTrip,
}: TripSummaryScreenProps) {
  const isAdmin = trip.adminUsername === CURRENT_USER.username;

  const [startLocation, setStartLocation] = useState(trip.startLocation);
  const [endLocation, setEndLocation] = useState(trip.endLocation);
  const [maxTravellers, setMaxTravellers] = useState(String(trip.maxTravellers));
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  function handleSave(e: FormEvent) {
    e.preventDefault();
    const maxNum = Number(maxTravellers);
    if (!startLocation.trim() || !endLocation.trim()) {
      setError('Starting and ending locations are required.');
      return;
    }
    if (!Number.isInteger(maxNum) || maxNum < trip.currentTravellers || maxNum > 50) {
      setError(`Traveller limit must be between ${trip.currentTravellers} and 50.`);
      return;
    }

    setError('');
    onUpdateTrip(trip.id, {
      startLocation,
      endLocation,
      maxTravellers: maxNum,
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2200);
  }

  return (
    <section
      className={`screen-panel ${isExiting ? 'screen-panel--exit' : 'screen-panel--enter'}`}
      aria-label="Local trip summary"
    >
      <div className="subscreen-topbar">
        <button type="button" className="back-btn" onClick={onBack}>
          <ArrowLeft size={16} />
          <span>My Trips</span>
        </button>
        <span className="preview-badge">Local Summary</span>
      </div>

      <div className="form-card" style={{ marginBottom: '14px' }}>
        <RouteThumbnail
          startLocation={trip.startLocation}
          endLocation={trip.endLocation}
          theme={trip.theme}
        />

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
          <h1
            style={{
              fontFamily: 'var(--font-serif)',
              fontWeight: 400,
              fontSize: '26px',
              margin: '2px 0 4px',
            }}
          >
            {personalLabel || trip.name}
          </h1>
          <span
            className={`status-pill ${
              trip.status === 'active' ? 'status-pill--active' : 'status-pill--completed'
            }`}
          >
            {trip.status === 'completed' && <CheckCircle2 size={12} />}
            {trip.status === 'active' ? 'Active' : 'Completed'}
          </span>
        </div>

        {personalLabel && (
          <div style={{ fontSize: '12px', color: 'var(--olive)', marginBottom: '8px' }}>
            Shared trip name: {trip.name}
          </div>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: '10px',
            marginTop: '10px',
            fontSize: '13px',
            color: 'var(--ink-muted)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Users size={14} color="#536345" />
            <span>
              {trip.currentTravellers} / {trip.maxTravellers} travellers
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Coins size={14} color="#A3462E" />
            <span>Base: {trip.baseCurrency}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <ShieldCheck size={14} color="#536345" />
            <span>Admin: @{trip.adminUsername}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Calendar size={14} color="#6C5D53" />
            <span>
              {trip.startDate || 'Flexible'}
              {trip.endDate ? ` → ${trip.endDate}` : ''}
            </span>
          </div>
        </div>

        <div
          style={{
            marginTop: '12px',
            paddingTop: '10px',
            borderTop: '1px solid var(--border-warm)',
            fontSize: '12px',
            color: 'var(--ink-muted)',
          }}
        >
          Trip ID: <code>{trip.id}</code>
        </div>
      </div>

      {isAdmin && (
        <form className="form-card" onSubmit={handleSave} noValidate>
          <div className="form-section-title" style={{ marginTop: 0 }}>
            Admin settings
          </div>

          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label" htmlFor="summary-start">
                Starting location
              </label>
              <input
                id="summary-start"
                type="text"
                className="field-input"
                value={startLocation}
                onChange={(e) => setStartLocation(e.target.value)}
                disabled={isPresetReadonly}
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="summary-end">
                Ending location
              </label>
              <input
                id="summary-end"
                type="text"
                className="field-input"
                value={endLocation}
                onChange={(e) => setEndLocation(e.target.value)}
                disabled={isPresetReadonly}
              />
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="summary-max">
              Traveller limit
            </label>
            <input
              id="summary-max"
              type="number"
              min={trip.currentTravellers}
              max={50}
              className="field-input"
              value={maxTravellers}
              onChange={(e) => setMaxTravellers(e.target.value)}
              disabled={isPresetReadonly}
            />
          </div>

          {error && <div className="field-error">{error}</div>}
          {isPresetReadonly && (
            <div className="field-hint">
              Preset preview trips are read-only. Create a trip to test editing and persistence.
            </div>
          )}
          {savedNotice && (
            <div style={{ fontSize: '12.5px', color: 'var(--olive)', fontWeight: 600, marginBottom: '6px' }}>
              Saved changes locally.
            </div>
          )}

          {!isPresetReadonly && (
            <button type="submit" className="primary-btn">
              Save Admin Changes
            </button>
          )}
        </form>
      )}
    </section>
  );
}
