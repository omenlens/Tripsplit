import { ArrowLeft, Clock, MapPin, ShieldCheck, Users } from 'lucide-react';
import type { JoinPreviewTrip } from '../types/trip';

interface JoinWaitingScreenProps {
  tripId: string;
  preview: JoinPreviewTrip | null;
  isExiting: boolean;
  onBack: () => void;
}

export function JoinWaitingScreen({
  tripId,
  preview,
  isExiting,
  onBack,
}: JoinWaitingScreenProps) {
  return (
    <section
      className={`screen-panel ${isExiting ? 'screen-panel--exit' : 'screen-panel--enter'}`}
      aria-label="Waiting for Admin approval preview"
    >
      <div className="subscreen-topbar">
        <button type="button" className="back-btn" onClick={onBack}>
          <ArrowLeft size={16} />
          <span>My Trips</span>
        </button>
        <span className="preview-badge">Preview</span>
      </div>

      <h1 className="page-title-serif" style={{ margin: '0 0 12px', fontSize: '30px' }}>
        Waiting for Admin approval
      </h1>

      <div className="form-card">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            padding: '12px',
            borderRadius: '12px',
            backgroundColor: 'var(--olive-soft)',
            color: 'var(--olive)',
            marginBottom: '16px',
            fontSize: '13.5px',
            fontWeight: 500,
          }}
        >
          <Clock size={18} style={{ flexShrink: 0 }} />
          <span>
            Your request to join <strong>{tripId}</strong> is queued for Admin approval in this
            local preview.
          </span>
        </div>

        {preview ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div>
              <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>Trip</div>
              <div style={{ fontSize: '18px', fontWeight: 700 }}>{preview.name}</div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13.5px' }}>
              <MapPin size={15} color="#A3462E" />
              <span>
                {preview.startLocation} → {preview.endLocation}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13.5px' }}>
              <Users size={15} color="#536345" />
              <span>
                {preview.currentTravellers} / {preview.maxTravellers} travellers
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13.5px' }}>
              <ShieldCheck size={15} color="#536345" />
              <span>Admin: @{preview.adminUsername}</span>
            </div>

            <div
              style={{
                marginTop: '6px',
                paddingTop: '10px',
                borderTop: '1px solid var(--border-warm)',
                fontSize: '12px',
                color: 'var(--ink-muted)',
              }}
            >
              Trip ID: <code>{preview.id}</code> · Base currency: {preview.baseCurrency}
            </div>
          </div>
        ) : (
          <p style={{ margin: 0, fontSize: '13.5px', color: 'var(--ink-muted)' }}>
            Trip ID <strong>{tripId}</strong> is ready in the URL so real invitations can connect
            here next.
          </p>
        )}
      </div>
    </section>
  );
}
