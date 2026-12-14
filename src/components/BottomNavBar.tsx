import type { ReactNode } from 'react';
import { MemoriesIcon3D } from './Icons3D';

export type BottomTabKey = 'home' | 'journey' | 'spending' | 'memories';

interface BottomNavBarProps {
  activeTab: BottomTabKey;
  onSelectTab: (tab: BottomTabKey) => void;
}

function Home3DIcon() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 32 32"
      fill="none"
      className="bottom-nav-icon-3d"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="bn-roof" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F97316" />
          <stop offset="55%" stopColor="#B94D23" />
          <stop offset="100%" stopColor="#7C2D12" />
        </linearGradient>
        <linearGradient id="bn-wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFDF8" />
          <stop offset="100%" stopColor="#E6D2B5" />
        </linearGradient>
        <linearGradient id="bn-door" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FBBF24" />
          <stop offset="100%" stopColor="#B45309" />
        </linearGradient>
      </defs>
      {/* Chimney */}
      <rect x="20" y="6" width="4" height="7" rx="1" fill="#9A3412" />
      {/* Cottage Body */}
      <path d="M6 14 L16 6 L26 14 V26 C26 27.1 25.1 28 24 28 H8 C6.9 28 6 27.1 6 26 Z" fill="url(#bn-wall)" stroke="#6C523B" strokeWidth="1" />
      {/* Roof */}
      <path d="M3 15 L16 4.5 L29 15 L27 17.2 L16 8.2 L5 17.2 Z" fill="url(#bn-roof)" stroke="#FFF7ED" strokeWidth="0.6" />
      {/* Door */}
      <rect x="13" y="18" width="6" height="10" rx="2" fill="url(#bn-door)" stroke="#78350F" strokeWidth="0.7" />
      <circle cx="17.3" cy="23" r="0.8" fill="#FEF3C7" />
      {/* Sunlit Window */}
      <rect x="8.5" y="16" width="3.5" height="3.5" rx="0.8" fill="#38BDF8" stroke="#0369A1" strokeWidth="0.6" />
    </svg>
  );
}

export function BottomNavBar({ activeTab, onSelectTab }: BottomNavBarProps) {
  const items: Array<{ key: BottomTabKey; label: string; icon: ReactNode }> = [
    { key: 'home', label: 'Home', icon: <Home3DIcon /> },
    {
      key: 'journey',
      label: 'Journey',
      icon: (
        <img
          src="/icons/journey.png"
          alt=""
          width={24}
          height={24}
          className="bottom-nav-icon-3d"
          aria-hidden="true"
        />
      ),
    },
    {
      key: 'spending',
      label: 'Spending',
      icon: (
        <img
          src="/icons/spending.png"
          alt=""
          width={24}
          height={24}
          className="bottom-nav-icon-3d"
          aria-hidden="true"
        />
      ),
    },
    {
      key: 'memories',
      label: 'Memories',
      icon: <MemoriesIcon3D size={24} />,
    },
  ];

  return (
    <nav className="bottom-nav" aria-label="Trip navigation">
      {items.map(({ key, label, icon }) => {
        const isActive = activeTab === key;
        return (
          <button
            key={key}
            type="button"
            data-sound-event={`nav_${key}`}
            className={`bottom-nav-item ${isActive ? 'bottom-nav-item--active' : ''}`}
            onClick={() => onSelectTab(key)}
            aria-current={isActive ? 'page' : undefined}
          >
            {icon}
            <span className="bottom-nav-label">{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
