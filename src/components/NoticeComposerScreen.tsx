import { useState, type FormEvent } from 'react';
import { ArrowLeft, Megaphone } from 'lucide-react';
import { tripRepository } from '../services/tripRepository';
import { playSoundEvent } from '../utils/soundEffects';
import type { Trip } from '../types/trip';

interface NoticeComposerScreenProps {
  trip: Trip;
  isExiting: boolean;
  onBack: () => void;
  onPublished: () => void;
}

export function NoticeComposerScreen({
  trip,
  isExiting,
  onBack,
  onPublished,
}: NoticeComposerScreenProps) {
  const [body, setBody] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);

  async function publishNow() {
    if (!body.trim() || isSaving) return;
    setIsSaving(true);
    setSaveError(false);
    try {
      await tripRepository.publishNotice(trip.id, body);
      setIsSaving(false);
      playSoundEvent('bulletin_published');
      onPublished();
    } catch {
      setIsSaving(false);
      setSaveError(true);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void publishNow();
  }

  return (
    <section
      className={`screen-panel ${isExiting ? 'screen-panel--exit' : 'screen-panel--enter'}`}
      aria-label="Publish notice"
    >
      <div className="subscreen-topbar">
        <button type="button" className="back-btn" onClick={onBack}>
          <ArrowLeft size={16} />
          <span>Back</span>
        </button>
        <span className="preview-badge">{trip.name}</span>
      </div>

      <h1 className="page-title-serif" style={{ margin: '0 0 12px' }}>
        New Notice
      </h1>

      <form className="form-card" onSubmit={handleSubmit}>
        <div className="field-group">
          <label className="field-label" htmlFor="notice-body">
            Announcement for the crew
          </label>
          <textarea
            id="notice-body"
            className="field-input notice-textarea"
            rows={5}
            placeholder="Share meeting times, hotel check-in details, or route updates…"
            value={body}
            onChange={(e) => {
              setBody(e.target.value);
              if (saveError) setSaveError(false);
            }}
            disabled={isSaving}
            autoFocus
          />
        </div>

        {saveError && (
          <div className="field-error" role="alert" style={{ marginBottom: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>Couldn’t save</span>
            <button
              type="button"
              className="back-btn"
              style={{ minHeight: '26px', padding: '2px 8px', fontSize: '12px' }}
              onClick={() => void publishNow()}
            >
              Retry
            </button>
          </div>
        )}

        <button type="submit" className="primary-btn" data-sound="none" disabled={!body.trim() || isSaving}>
          <Megaphone size={17} />
          <span>{isSaving ? 'Saving…' : 'Publish notice'}</span>
        </button>
      </form>
    </section>
  );
}
