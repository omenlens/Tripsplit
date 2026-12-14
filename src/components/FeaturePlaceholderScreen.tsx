import { ArrowLeft } from 'lucide-react';
import type { Trip } from '../types/trip';
import type { TripSubRouteKey } from './TripMainScreen';

const FEATURE_META: Record<TripSubRouteKey, { title: string; subtitle: string }> = {
  spending: {
    title: 'Spending',
    subtitle: 'Track shared trip expenses and receipts here in the next step.',
  },
  journey: {
    title: 'Journey',
    subtitle: 'Manage stops, travel legs, and itinerary timings here next.',
  },
  memories: {
    title: 'Memories',
    subtitle: 'Share photos and videos organized by destination.',
  },
  settlement: {
    title: 'Settlement',
    subtitle: 'View who owes whom and settle balances here next.',
  },
  crew: {
    title: 'Crew',
    subtitle: 'See trip members, roles, and pending approvals here next.',
  },
  todo: {
    title: 'To-do',
    subtitle: 'Coordinate packing lists and shared pre-trip tasks here next.',
  },
  tools: {
    title: 'Tools',
    subtitle: 'Access trip utilities and settings.',
  },
  settings: {
    title: 'Trip Settings',
    subtitle: 'Manage trip details, invite link, and status.',
  },
  'sound-theme': {
    title: 'Sound & Theme',
    subtitle: 'Customize sound effects and color themes.',
  },
  bulletin: {
    title: 'Bulletin',
    subtitle: 'Post trip announcements and important updates here next.',
  },
  notepad: {
    title: 'Notepad',
    subtitle: 'Jot down quick trip notes, links, and ideas here next.',
  },
  notice: {
    title: 'New Notice',
    subtitle: 'Publish an announcement to the trip Bulletin.',
  },
  destination: {
    title: 'Add Destination',
    subtitle: 'Insert a new stop along your trip route.',
  },
};

interface FeaturePlaceholderScreenProps {
  trip: Trip | null;
  feature: TripSubRouteKey;
  isExiting: boolean;
  onBackToTrip: () => void;
  onBackToMyTrips: () => void;
}

export function FeaturePlaceholderScreen({
  trip,
  feature,
  isExiting,
  onBackToTrip,
  onBackToMyTrips,
}: FeaturePlaceholderScreenProps) {
  const meta = FEATURE_META[feature];

  if (!trip) {
    return (
      <section
        className={`screen-panel ${isExiting ? 'screen-panel--exit' : 'screen-panel--enter'}`}
      >
        <div className="subscreen-topbar">
          <button type="button" className="back-btn" onClick={onBackToMyTrips}>
            <ArrowLeft size={16} />
            <span>Back to My Trips</span>
          </button>
        </div>
        <div className="form-card">
          <h1 style={{ fontFamily: 'var(--font-serif)', fontWeight: 400, margin: '0 0 8px' }}>
            Trip not found
          </h1>
          <button type="button" className="primary-btn" onClick={onBackToMyTrips}>
            Back to My Trips
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      className={`screen-panel ${isExiting ? 'screen-panel--exit' : 'screen-panel--enter'}`}
      aria-label={meta.title}
    >
      <div className="subscreen-topbar">
        <button type="button" className="back-btn" onClick={onBackToTrip}>
          <ArrowLeft size={16} />
          <span>Back to Trip</span>
        </button>
        <span className="preview-badge">{trip.id}</span>
      </div>

      <div className="form-card">
        <div className="form-section-title" style={{ marginTop: 0 }}>
          {trip.name}
        </div>
        <h1
          style={{
            fontFamily: 'var(--font-serif)',
            fontWeight: 400,
            fontSize: '36px',
            lineHeight: '40px',
            margin: '0 0 10px',
            color: 'var(--ink)',
          }}
        >
          {meta.title}
        </h1>
        <p style={{ margin: '0 0 16px', fontSize: '14px', lineHeight: '20px', color: 'var(--ink-muted)' }}>
          {meta.subtitle}
        </p>
        <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
          Route: <code>/trips/{trip.id}/{feature}</code>
        </div>
      </div>
    </section>
  );
}
