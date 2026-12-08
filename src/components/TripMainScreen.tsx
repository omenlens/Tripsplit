import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Copy, Link2, MapPin, Megaphone, Moon, Plus, Sun, Wallet } from 'lucide-react';
import { tripRepository } from '../services/tripRepository';
import type { ThemeMode, Trip } from '../types/trip';
import { InteractiveRouteMap } from './InteractiveRouteMap';
import { MiniNotepadIcon } from './OrbitIcons';
import { OrbitWheel, type TripFeatureKey } from './OrbitWheel';

export type TripSubRouteKey = TripFeatureKey | 'notepad' | 'notice' | 'destination';

interface TripMainScreenProps {
  trip: Trip | null;
  personalLabel?: string;
  theme: ThemeMode;
  isExiting: boolean;
  onToggleTheme: () => void;
  onBack: () => void;
  onOpenSubRoute: (subRoute: TripSubRouteKey) => void;
  onOpenAddExpense: () => void;
}

export function TripMainScreen({
  trip,
  personalLabel,
  theme,
  isExiting,
  onToggleTheme,
  onBack,
  onOpenSubRoute,
  onOpenAddExpense,
}: TripMainScreenProps) {
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const addMenuAreaRef = useRef<HTMLDivElement>(null);
  const currentUsername = tripRepository.getCurrentUsername();

  useEffect(() => {
    if (!addMenuOpen) return;

    function handlePointerDown(e: MouseEvent | TouchEvent) {
      if (addMenuAreaRef.current && !addMenuAreaRef.current.contains(e.target as Node)) {
        setAddMenuOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setAddMenuOpen(false);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [addMenuOpen]);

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
              fontWeight: 400,
              fontSize: '36px',
              lineHeight: '40px',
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

  return (
    <section
      className={`main-trip-screen ${isExiting ? 'screen-panel--exit' : 'screen-panel--enter'}`}
      aria-label={displayName}
    >
      {/* Header: Back + Trip Name + Theme Toggle + @omenlens */}
      <header className="main-trip-header">
        <div className="main-trip-header-left">
          <button
            type="button"
            className="icon-back-btn"
            onClick={onBack}
            aria-label="Back to My Trips"
          >
            <ArrowLeft size={22} />
          </button>
          <h1 className="main-trip-title">{displayName}</h1>
        </div>

        <div className="header-right-group">
          <button
            type="button"
            className="theme-toggle-btn"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <span className="user-pill">@{currentUsername}</span>
        </div>
      </header>

      {trip.joinCode && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            flexWrap: 'wrap',
            padding: '7px 12px',
            marginBottom: '8px',
            borderRadius: '12px',
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-warm)',
            fontSize: '12.5px',
          }}
        >
          <span style={{ fontWeight: 700, letterSpacing: '0.04em' }}>
            Code: {trip.joinCode}
          </span>
          <div style={{ display: 'flex', gap: '6px' }}>
            <button
              type="button"
              className="back-btn"
              style={{ minHeight: '28px', padding: '3px 9px', fontSize: '12px' }}
              onClick={() => {
                void navigator.clipboard?.writeText(trip.joinCode ?? '');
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
              style={{ minHeight: '28px', padding: '3px 9px', fontSize: '12px' }}
              onClick={() => {
                const inviteUrl = `${window.location.origin}/join/${encodeURIComponent(trip.joinCode ?? '')}`;
                void navigator.clipboard?.writeText(inviteUrl);
                setCopiedType('link');
                window.setTimeout(() => setCopiedType(null), 1600);
              }}
            >
              {copiedType === 'link' ? <Check size={12} /> : <Link2 size={12} />}
              <span>{copiedType === 'link' ? 'Link copied' : 'Invite link'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Interactive Route Map */}
      <InteractiveRouteMap trip={trip} />

      {/* Six-Button Orbit */}
      <OrbitWheel onSelectFeature={(feature) => onOpenSubRoute(feature)} />

      {/* Bottom Controls: Mini Notepad + Edge + Menu Strip */}
      <div className="main-trip-bottom">
        <button
          type="button"
          className="mini-notepad-btn"
          onClick={() => onOpenSubRoute('notepad')}
          aria-label="Open My Notes"
        >
          <div className="mini-notepad-binding" aria-hidden="true">
            <span className="mini-notepad-ring" />
            <span className="mini-notepad-ring" />
            <span className="mini-notepad-ring" />
            <span className="mini-notepad-ring" />
            <span className="mini-notepad-ring" />
          </div>
          <div className="mini-notepad-body">
            <MiniNotepadIcon />
            <span className="mini-notepad-text">Drop your thoughts here…</span>
          </div>
        </button>

        <div ref={addMenuAreaRef} className="edge-add-anchor">
          {addMenuOpen && (
            <div className="edge-add-menu" role="menu" aria-label="Quick add options">
              <button
                type="button"
                role="menuitem"
                className="edge-add-menu-item"
                onClick={() => {
                  setAddMenuOpen(false);
                  onOpenAddExpense();
                }}
              >
                <Wallet size={17} />
                <span>Expense</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="edge-add-menu-item"
                onClick={() => {
                  setAddMenuOpen(false);
                  onOpenSubRoute('destination');
                }}
              >
                <MapPin size={17} />
                <span>Destination</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="edge-add-menu-item"
                onClick={() => {
                  setAddMenuOpen(false);
                  onOpenSubRoute('notice');
                }}
              >
                <Megaphone size={17} />
                <span>Notice</span>
              </button>
            </div>
          )}

          <button
            type="button"
            className="edge-plus-strip"
            onClick={() => setAddMenuOpen((open) => !open)}
            aria-label={addMenuOpen ? 'Close add menu' : 'Open add menu'}
            aria-expanded={addMenuOpen}
          >
            <span>Add</span>
            <Plus
              size={22}
              strokeWidth={2.4}
              className={`edge-plus-icon ${addMenuOpen ? 'edge-plus-icon--open' : ''}`}
            />
          </button>
        </div>
      </div>
    </section>
  );
}
