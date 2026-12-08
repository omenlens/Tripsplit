import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Lock } from 'lucide-react';
import { tripRepository } from '../services/tripRepository';
import type { Trip } from '../types/trip';

interface NotepadScreenProps {
  trip: Trip;
  isExiting: boolean;
  onBackToTrip: () => void;
}

export function NotepadScreen({ trip, isExiting, onBackToTrip }: NotepadScreenProps) {
  const viewerId = tripRepository.getCurrentViewerId();
  const [text, setText] = useState(() => tripRepository.getPrivateNote(trip.id, viewerId));
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const debounceRef = useRef<number | null>(null);
  const latestTextRef = useRef(text);

  useEffect(() => {
    const initial = tripRepository.getPrivateNote(trip.id, viewerId);
    setText(initial);
    latestTextRef.current = initial;
    setSaveState('idle');
    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
      }
    };
  }, [trip.id, viewerId]);

  async function persistNote(value: string): Promise<boolean> {
    setSaveState('saving');
    try {
      await tripRepository.savePrivateNote(trip.id, value, viewerId);
      setSaveState('saved');
      return true;
    } catch {
      setSaveState('error');
      return false;
    }
  }

  function handleChange(nextValue: string) {
    setText(nextValue);
    latestTextRef.current = nextValue;
    setSaveState('saving');
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
    }
    debounceRef.current = window.setTimeout(() => {
      debounceRef.current = null;
      void persistNote(latestTextRef.current);
    }, 500);
  }

  async function handleBack() {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
      const ok = await persistNote(latestTextRef.current);
      if (!ok) return;
    }
    onBackToTrip();
  }

  return (
    <section
      className={`screen-panel ${isExiting ? 'screen-panel--exit' : 'screen-panel--enter'}`}
      aria-label="My Notes"
    >
      <div className="subscreen-topbar">
        <button type="button" className="back-btn" onClick={() => void handleBack()}>
          <ArrowLeft size={16} />
          <span>Back</span>
        </button>

        <span className="lock-pill" aria-label="Private to only you">
          <Lock size={12} />
          <span>Only you</span>
        </span>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: '12px',
          marginBottom: '10px',
        }}
      >
        <h1 className="page-title-serif" style={{ margin: 0 }}>
          My Notes
        </h1>
        {saveState === 'saving' && (
          <span className="saved-status" role="status" style={{ opacity: 0.75 }}>
            <span>Saving…</span>
          </span>
        )}
        {saveState === 'saved' && (
          <span className="saved-status" role="status">
            <Check size={13} />
            <span>Saved</span>
          </span>
        )}
        {saveState === 'error' && (
          <button
            type="button"
            className="saved-status"
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--accent)',
              cursor: 'pointer',
              fontWeight: 600,
            }}
            onClick={() => void persistNote(latestTextRef.current)}
          >
            Couldn’t save · Retry
          </button>
        )}
      </div>

      <div className="notepad-sheet">
        <div className="mini-notepad-binding" aria-hidden="true">
          <span className="mini-notepad-ring" />
          <span className="mini-notepad-ring" />
          <span className="mini-notepad-ring" />
          <span className="mini-notepad-ring" />
          <span className="mini-notepad-ring" />
          <span className="mini-notepad-ring" />
        </div>
        <textarea
          className="notepad-textarea"
          placeholder="Drop your thoughts here…"
          value={text}
          onChange={(e) => handleChange(e.target.value)}
          aria-label="Personal trip notes"
        />
      </div>
    </section>
  );
}
