import { useEffect, useState } from 'react';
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
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');

  useEffect(() => {
    setText(tripRepository.getPrivateNote(trip.id, viewerId));
    setSaveState('idle');
  }, [trip.id, viewerId]);

  function handleChange(nextValue: string) {
    setText(nextValue);
    setSaveState('saving');
    tripRepository.savePrivateNote(trip.id, nextValue, viewerId);
    setSaveState('saved');
  }

  function handleBack() {
    tripRepository.savePrivateNote(trip.id, text, viewerId);
    onBackToTrip();
  }

  return (
    <section
      className={`screen-panel ${isExiting ? 'screen-panel--exit' : 'screen-panel--enter'}`}
      aria-label="My Notes"
    >
      <div className="subscreen-topbar">
        <button type="button" className="back-btn" onClick={handleBack}>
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
        {saveState === 'saved' && (
          <span className="saved-status" role="status">
            <Check size={13} />
            <span>Saved</span>
          </span>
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
