import { useEffect, useRef, useState } from 'react';
import { Check, Palette } from 'lucide-react';
import type { ThemeMode } from '../types/trip';

export interface ThemeOption {
  id: ThemeMode;
  name: string;
  swatches: [string, string, string, string];
}

export const THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'light',
    name: 'Classic Parchment',
    swatches: ['#f3eade', '#fffcf7', '#a3462e', '#536345'],
  },
  {
    id: 'espresso',
    name: 'Espresso Cream',
    swatches: ['#F4E6D2', '#E1D4C2', '#6E473B', '#291C0E'],
  },
  {
    id: 'crimson',
    name: 'Velvet Rose',
    swatches: ['#F8EAED', '#FF69B4', '#C24366', '#800021'],
  },
  {
    id: 'nordic',
    name: 'Nordic Fjord',
    swatches: ['#CCD0CF', '#9BA8AB', '#4A5C6A', '#06141B'],
  },
  {
    id: 'cinnamon',
    name: 'Cinnamon Clay',
    swatches: ['#E1D4C2', '#BEB5A9', '#A78D78', '#6E473B'],
  },
  {
    id: 'amethyst',
    name: 'Amethyst Dusk',
    swatches: ['#F2E9FF', '#D1B8FF', '#9D71E8', '#6A2FC8'],
  },
  {
    id: 'emerald',
    name: 'Emerald Sage',
    swatches: ['#DAF1DE', '#8EB69B', '#235347', '#051F20'],
  },
];

interface ThemePickerButtonProps {
  theme: ThemeMode;
  onSelectTheme: (theme: ThemeMode) => void;
}

export function ThemePickerButton({ theme, onSelectTheme }: ThemePickerButtonProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDocDown(e: MouseEvent | TouchEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('touchstart', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('touchstart', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const current = THEME_OPTIONS.find((t) => t.id === theme) ?? THEME_OPTIONS[0];

  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      <button
        type="button"
        className="theme-toggle-btn"
        onClick={() => setOpen((o) => !o)}
        aria-label={`Color theme: ${current.name}`}
        aria-expanded={open}
        title={`Theme: ${current.name}`}
      >
        <Palette size={16} />
      </button>

      {open && (
        <div className="theme-picker-dropdown" role="menu" aria-label="Choose color theme">
          <div className="theme-picker-heading">Color Theme</div>
          {THEME_OPTIONS.map((opt) => {
            const active = opt.id === theme;
            return (
              <button
                key={opt.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                className={`theme-picker-item ${active ? 'theme-picker-item--active' : ''}`}
                onClick={() => {
                  onSelectTheme(opt.id);
                  setOpen(false);
                }}
              >
                <span className="theme-swatch-row" aria-hidden="true">
                  {opt.swatches.map((hex, idx) => (
                    <span
                      key={`${opt.id}-${idx}`}
                      className="theme-swatch-dot"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </span>
                <span className="theme-picker-name">{opt.name}</span>
                {active && <Check size={14} color="var(--accent)" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
