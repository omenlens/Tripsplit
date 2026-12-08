import { useState, type ReactNode } from 'react';
import {
  BulletinMegaphoneIcon,
  CrewTravellersIcon,
  JourneyMapIcon,
  SettlementCoinsIcon,
  SpendingWalletIcon,
  TodoChecklistIcon,
} from './OrbitIcons';

export type TripFeatureKey =
  | 'spending'
  | 'journey'
  | 'settlement'
  | 'crew'
  | 'todo'
  | 'bulletin';

interface OrbitItem {
  key: TripFeatureKey;
  label: string;
  angleDeg: number;
  icon: ReactNode;
}

const OUTER_ITEMS: OrbitItem[] = [
  { key: 'spending', label: 'Spending', angleDeg: 0, icon: <SpendingWalletIcon /> },
  { key: 'journey', label: 'Journey', angleDeg: 72, icon: <JourneyMapIcon /> },
  { key: 'settlement', label: 'Settlement', angleDeg: 144, icon: <SettlementCoinsIcon /> },
  { key: 'crew', label: 'Crew', angleDeg: 216, icon: <CrewTravellersIcon /> },
  { key: 'todo', label: 'To-do', angleDeg: 288, icon: <TodoChecklistIcon /> },
];

const ORBIT_RADIUS = 122;

interface OrbitWheelProps {
  onSelectFeature: (feature: TripFeatureKey) => void;
}

export function OrbitWheel({ onSelectFeature }: OrbitWheelProps) {
  const [isPaused, setIsPaused] = useState(false);

  return (
    <div className="orbit-section">
      <div
        className={`orbit-stage ${isPaused ? 'orbit-stage--paused' : ''}`}
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        onFocus={() => setIsPaused(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
            setIsPaused(false);
          }
        }}
        onTouchStart={() => setIsPaused(true)}
        onTouchEnd={() => setIsPaused(false)}
      >
        {/* Dotted circular track */}
        <div className="orbit-track" aria-hidden="true" />

        {/* Orbiting outer 5 buttons */}
        <div className="orbit-ring">
          {OUTER_ITEMS.map((item) => {
            const rad = ((item.angleDeg - 90) * Math.PI) / 180;
            const dx = Math.cos(rad) * ORBIT_RADIUS;
            const dy = Math.sin(rad) * ORBIT_RADIUS;

            return (
              <div
                key={item.key}
                className="orbit-node-anchor"
                style={{
                  transform: `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px)`,
                }}
              >
                <div className="orbit-counter">
                  <button
                    type="button"
                    className="orbit-btn"
                    data-sound="nav"
                    onClick={() => onSelectFeature(item.key)}
                    aria-label={item.label}
                  >
                    <span className="orbit-rim" aria-hidden="true" />
                    {item.icon}
                    <span className="orbit-btn-label">{item.label}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Center Bulletin Button */}
        <button
          type="button"
          data-sound="nav"
          className="orbit-center-btn"
          onClick={() => onSelectFeature('bulletin')}
          aria-label="Bulletin"
        >
          <span className="orbit-rim" aria-hidden="true" />
          <BulletinMegaphoneIcon />
          <span className="orbit-btn-label">Bulletin</span>
        </button>
      </div>
    </div>
  );
}
