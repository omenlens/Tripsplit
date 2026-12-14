import { useState, type FormEvent } from 'react';
import { ArrowLeft, Calendar, Compass, Link2, LogIn, Sparkles } from 'lucide-react';
import {
  APPROVED_JOIN_CODE,
  CURRENT_USER,
  PENDING_JOIN_CODE,
} from '../data/mockTrips';
import { tripRepository } from '../services/tripRepository';
import { createOnlineTripRpc, joinOnlineTripRpc } from '../services/onlineSync';
import type { CreateTripInput, CurrencyCode, Trip } from '../types/trip';
import { formatJoinedDateTime } from '../utils/dateTime';

type AddTab = 'create' | 'join' | 'login';

interface AddActionScreenProps {
  isExiting: boolean;
  onBack: () => void;
  onTripCreated: (trip: Trip) => void;
  onJoinedTrip: (trip: Trip) => void;
  onRefreshOnline?: () => Promise<void>;
  initialTab?: AddTab;
  initialJoinCode?: string;
}

const CURRENCIES: CurrencyCode[] = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'JPY', 'SGD'];

export function AddActionScreen({
  isExiting,
  onBack,
  onTripCreated,
  onJoinedTrip,
  onRefreshOnline,
  initialTab,
  initialJoinCode,
}: AddActionScreenProps) {
  const viewerId = tripRepository.getCurrentViewerId();
  const displayHandle = tripRepository.getCurrentUsername();
  const isOnline = tripRepository.isOnlineMode();
  const [activeTab, setActiveTab] = useState<AddTab>(initialTab ?? (initialJoinCode ? 'join' : 'create'));

  // Create Trip state
  const [name, setName] = useState('');
  const [maxTravellers, setMaxTravellers] = useState('4');
  const [startLocation, setStartLocation] = useState('');
  const [endLocation, setEndLocation] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>('INR');
  const [createErrors, setCreateErrors] = useState<Record<string, string>>({});
  const [createServerError, setCreateServerError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Join Trip via Code state
  const [joinCodeInput, setJoinCodeInput] = useState(initialJoinCode ?? '');
  const [joinDisplayName, setJoinDisplayName] = useState(`@${displayHandle}`);
  const [joinError, setJoinError] = useState('');
  const [isJoining, setIsJoining] = useState(false);

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    const errors: Record<string, string> = {};

    if (!name.trim()) {
      errors.name = 'Enter a trip name.';
    }
    const maxNum = Number(maxTravellers);
    if (!Number.isInteger(maxNum) || maxNum < 1 || maxNum > 50) {
      errors.maxTravellers = 'Enter between 1 and 50 travellers.';
    }
    if (!startLocation.trim()) {
      errors.startLocation = 'Enter a starting location.';
    }
    if (!endLocation.trim()) {
      errors.endLocation = 'Enter an ending location.';
    }
    if (startDate && endDate && endDate < startDate) {
      errors.endDate = 'End date must be on or after start date.';
    }

    setCreateErrors(errors);
    setCreateServerError('');
    if (Object.keys(errors).length > 0) return;

    setIsSaving(true);
    const payload: CreateTripInput = {
      name,
      maxTravellers: maxNum,
      startLocation,
      endLocation,
      startDate,
      endDate,
      baseCurrency,
    };

    const onlineSb = tripRepository.getOnlineSupabase();
    if (isOnline && onlineSb) {
      const res = await createOnlineTripRpc(onlineSb, payload, displayHandle);
      if (res.error || !res.trip) {
        setIsSaving(false);
        const rawErr = res.error ?? 'Could not create trip.';
        setCreateServerError(
          rawErr.toLowerCase().includes('no suitable key') || rawErr.toLowerCase().includes('wrong key type')
            ? 'Supabase could not verify your Clerk login token ("No suitable key or wrong key type"). In Supabase Dashboard, add Clerk under Authentication → Sign In / Up → Third-Party Auth.'
            : rawErr
        );
        return;
      }
      if (onRefreshOnline) await onRefreshOnline();
      setIsSaving(false);
      onTripCreated(res.trip);
      return;
    }

    const created = tripRepository.createTrip(payload);
    setIsSaving(false);
    onTripCreated(created);
  }

  async function handleJoinSubmit(e: FormEvent) {
    e.preventDefault();
    if (!joinCodeInput.trim()) {
      setJoinError('Enter a join code or trip link.');
      return;
    }

    setIsJoining(true);
    const onlineSb = tripRepository.getOnlineSupabase();
    if (isOnline && onlineSb) {
      const rpcRes = await joinOnlineTripRpc(
        onlineSb,
        joinCodeInput,
        joinDisplayName,
        displayHandle
      );
      if (!rpcRes.ok) {
        setIsJoining(false);
        setJoinError(rpcRes.error);
        return;
      }
      if (onRefreshOnline) await onRefreshOnline();
      const joinedTrip = tripRepository.getTripById(rpcRes.tripId);
      setIsJoining(false);
      if (!joinedTrip) {
        setJoinError('Joined trip, but could not load it yet. Please refresh.');
        return;
      }
      setJoinError('');
      onJoinedTrip(joinedTrip);
      return;
    }

    const result = tripRepository.joinTripImmediately(
      joinCodeInput,
      joinDisplayName,
      viewerId
    );
    setIsJoining(false);

    if (!result.ok) {
      setJoinError(result.error);
      return;
    }

    setJoinError('');
    onJoinedTrip(result.trip);
  }

  return (
    <section
      className={`screen-panel ${isExiting ? 'screen-panel--exit' : 'screen-panel--enter'}`}
      aria-label="Trip actions"
    >
      <div className="subscreen-topbar">
        <button type="button" className="back-btn" onClick={onBack}>
          <ArrowLeft size={16} />
          <span>Back</span>
        </button>
      </div>

      <h1 className="page-title-serif" style={{ margin: '0 0 14px' }}>
        Start or Join
      </h1>

      <div className="action-tabs" role="tablist" aria-label="Trip options">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'create'}
          className={`action-tab-btn ${activeTab === 'create' ? 'action-tab-btn--active' : ''}`}
          onClick={() => setActiveTab('create')}
        >
          <Compass size={18} />
          <span>Create Trip</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'join'}
          className={`action-tab-btn ${activeTab === 'join' ? 'action-tab-btn--active' : ''}`}
          onClick={() => setActiveTab('join')}
        >
          <Link2 size={18} />
          <span>Join Trip</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'login'}
          className={`action-tab-btn ${activeTab === 'login' ? 'action-tab-btn--active' : ''}`}
          onClick={() => setActiveTab('login')}
        >
          <LogIn size={18} />
          <span>Log In</span>
        </button>
      </div>

      {activeTab === 'create' && (
        <form
          key="create"
          className="form-card form-fade"
          onSubmit={handleCreateSubmit}
          noValidate
        >
          <div className="field-group">
            <label className="field-label" htmlFor="trip-name">
              Trip name
            </label>
            <input
              id="trip-name"
              type="text"
              className="field-input"
              placeholder="e.g. Ladakh Road Trip"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            {createErrors.name && <div className="field-error">{createErrors.name}</div>}
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="max-travellers">
              Maximum travellers (including you)
            </label>
            <input
              id="max-travellers"
              type="number"
              min={1}
              max={50}
              className="field-input"
              value={maxTravellers}
              onChange={(e) => setMaxTravellers(e.target.value)}
            />
            {createErrors.maxTravellers && (
              <div className="field-error">{createErrors.maxTravellers}</div>
            )}
          </div>

          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label" htmlFor="start-location">
                Starting location
              </label>
              <input
                id="start-location"
                type="text"
                className="field-input"
                placeholder="Delhi"
                value={startLocation}
                onChange={(e) => setStartLocation(e.target.value)}
              />
              {createErrors.startLocation && (
                <div className="field-error">{createErrors.startLocation}</div>
              )}
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="end-location">
                Ending location
              </label>
              <input
                id="end-location"
                type="text"
                className="field-input"
                placeholder="Leh"
                value={endLocation}
                onChange={(e) => setEndLocation(e.target.value)}
              />
              {createErrors.endLocation && (
                <div className="field-error">{createErrors.endLocation}</div>
              )}
            </div>
          </div>

          <div className="form-section-title">Trip details</div>

          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label" htmlFor="start-date">
                Start date
              </label>
              <input
                id="start-date"
                type="date"
                className="field-input"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="end-date">
                End date
              </label>
              <input
                id="end-date"
                type="date"
                className="field-input"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
              {createErrors.endDate && <div className="field-error">{createErrors.endDate}</div>}
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="base-currency">
              Base currency
            </label>
            <select
              id="base-currency"
              className="field-select"
              value={baseCurrency}
              onChange={(e) => setBaseCurrency(e.target.value as CurrencyCode)}
            >
              {CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </div>

          {createServerError && (
            <div className="field-error" role="alert" style={{ marginBottom: '10px' }}>
              {createServerError}
            </div>
          )}

          <button type="submit" className="primary-btn" disabled={isSaving}>
            {isSaving ? 'Saving…' : 'Create Trip'}
          </button>
        </form>
      )}

      {activeTab === 'join' && (
        <form
          key="join"
          className="form-card form-fade"
          style={{ borderRadius: '20px' }}
          onSubmit={handleJoinSubmit}
          noValidate
        >
          <h2 style={{ margin: '0 0 12px', fontSize: '18px', fontWeight: 700 }}>
            Join Trip via Code
          </h2>

          {/* Join Code */}
          <div className="field-group">
            <label className="field-label" htmlFor="join-code">
              Join Code
            </label>
            <input
              id="join-code"
              type="text"
              className="field-input"
              placeholder={`e.g. ${PENDING_JOIN_CODE} or ${APPROVED_JOIN_CODE}`}
              value={joinCodeInput}
              onChange={(e) => {
                setJoinCodeInput(e.target.value);
                if (joinError) setJoinError('');
              }}
            />
            {joinError && (
              <div className="field-error" role="alert">
                {joinError}
              </div>
            )}
          </div>

          {/* Trip Username */}
          <div className="field-group">
            <label className="field-label" htmlFor="join-display-name">
              Trip Username
            </label>
            <input
              id="join-display-name"
              type="text"
              className="field-input"
              value={joinDisplayName}
              onChange={(e) => setJoinDisplayName(e.target.value)}
            />
          </div>

          {/* Read-only Joining date & time */}
          <div className="field-group">
            <label className="field-label" htmlFor="join-datetime">
              Joining date &amp; time
            </label>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <input
                id="join-datetime"
                type="text"
                className="field-input"
                value={formatJoinedDateTime()}
                readOnly
                aria-readonly="true"
                style={{ opacity: 0.85, backgroundColor: 'var(--bg-page)', paddingRight: '38px' }}
              />
              <Calendar
                size={16}
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  right: '12px',
                  color: 'var(--ink-muted)',
                  pointerEvents: 'none',
                }}
              />
            </div>
            <div className="field-hint">
              Expenses dated before you joined are excluded from your balance by default.
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
            <button type="button" className="secondary-btn" onClick={onBack}>
              Cancel
            </button>
            <button
              type="submit"
              className="primary-btn"
              style={{ marginTop: 0 }}
              disabled={isJoining}
            >
              {isJoining ? 'Joining…' : 'Join Trip'}
            </button>
          </div>
        </form>
      )}

      {activeTab === 'login' && (
        <div key="login" className="form-card form-fade">
          <div style={{ marginBottom: '12px' }}>
            <span className="preview-badge">
              <Sparkles size={12} />
              Local Preview
            </span>
          </div>
          <h2 style={{ margin: '0 0 6px', fontSize: '18px', fontWeight: 700 }}>
            Sign in to Tripsplit
          </h2>
          <p
            style={{
              margin: '0 0 16px',
              fontSize: '13.5px',
              lineHeight: 1.5,
              color: 'var(--ink-muted)',
            }}
          >
            You are currently browsing as <strong>@{viewerId}</strong> in local mode.
          </p>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '12px',
              borderRadius: '12px',
              backgroundColor: 'var(--bg-page)',
              border: '1px solid var(--border-warm)',
              marginBottom: '14px',
            }}
          >
            <span
              className="user-avatar"
              style={{ width: '36px', height: '36px', fontSize: '15px' }}
            >
              {CURRENT_USER.initial}
            </span>
            <div>
              <div style={{ fontWeight: 600, fontSize: '14px' }}>@{viewerId}</div>
              <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                Local profile · Synced to this device
              </div>
            </div>
          </div>

          <button type="button" className="secondary-btn" onClick={onBack}>
            Continue as @{viewerId}
          </button>
        </div>
      )}
    </section>
  );
}
