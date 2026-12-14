import { LogOut, Volume2, VolumeX } from 'lucide-react';
import { CURRENT_USER } from '../data/mockTrips';
import type { ThemeMode } from '../types/trip';
import { ThemePickerButton } from './ThemePickerButton';

interface AppHeaderProps {
  theme: ThemeMode;
  onSelectTheme: (theme: ThemeMode) => void;
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  username?: string;
  onEditUsername?: () => void;
  onSignOut?: () => void;
}

export function AppHeader({
  theme,
  onSelectTheme,
  soundEnabled = true,
  onToggleSound,
  username,
  onEditUsername,
  onSignOut,
}: AppHeaderProps) {
  const displayUsername = (username || CURRENT_USER.username).replace(/^@+/, '');
  const initial = displayUsername.charAt(0).toUpperCase() || CURRENT_USER.initial;
  return (
    <header className="app-header">
      <div className="brand-mark" aria-label="Tripsplit">
        <svg
          width="32"
          height="24"
          viewBox="0 0 36 26"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path
            d="M7 18C12 22 18 14 23 18C26.5 20.5 29 16 29 11"
            stroke="var(--route)"
            strokeWidth="1.5"
            strokeDasharray="2.5 2.5"
            strokeLinecap="round"
          />
          <path
            d="M7 6.5C4.51 6.5 2.5 8.51 2.5 11C2.5 14.37 7 19.5 7 19.5C7 19.5 11.5 14.37 11.5 11C11.5 8.51 9.49 6.5 7 6.5Z"
            fill="var(--route)"
          />
          <circle cx="7" cy="11" r="1.8" fill="var(--bg-page)" />
          <path
            d="M28.5 2.5C26.29 2.5 24.5 4.29 24.5 6.5C24.5 9.5 28.5 14 28.5 14C28.5 14 32.5 9.5 32.5 6.5C32.5 4.29 30.71 2.5 28.5 2.5Z"
            fill="var(--route)"
          />
          <circle cx="28.5" cy="6.5" r="1.6" fill="var(--bg-page)" />
        </svg>
        <span>Tripsplit</span>
      </div>

      <div className="header-right-group">
        {onToggleSound && (
          <button
            type="button"
            className="theme-toggle-btn"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
            aria-pressed={soundEnabled}
            title={soundEnabled ? 'Sound effects: On' : 'Sound effects: Off'}
          >
            {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
        )}

        <ThemePickerButton theme={theme} onSelectTheme={onSelectTheme} />

        {onEditUsername ? (
          <button
            type="button"
            className="user-pill"
            onClick={onEditUsername}
            aria-label={`Profile handle @${displayUsername} (click to view or change)`}
            title="Profile handle (can change once every 7 weeks)"
            style={{ cursor: 'pointer' }}
          >
            <span className="user-avatar" aria-hidden="true">
              {initial}
            </span>
            <span>@{displayUsername}</span>
          </button>
        ) : (
          <div className="user-pill" aria-label={`Signed in as @${displayUsername}`}>
            <span className="user-avatar" aria-hidden="true">
              {initial}
            </span>
            <span>@{displayUsername}</span>
          </div>
        )}

        {onSignOut && (
          <button
            type="button"
            className="theme-toggle-btn"
            onClick={onSignOut}
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut size={16} />
          </button>
        )}
      </div>
    </header>
  );
}
