import { useState, type FormEvent } from 'react';
import { ArrowLeft, Megaphone } from 'lucide-react';
import { tripRepository } from '../services/tripRepository';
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

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    tripRepository.publishNotice(trip.id, body);
    onPublished();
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
            onChange={(e) => setBody(e.target.value)}
            autoFocus
          />
        </div>

        <button type="submit" className="primary-btn" disabled={!body.trim()}>
          <Megaphone size={17} />
          <span>Publish notice</span>
        </button>
      </form>
    </section>
  );
}
