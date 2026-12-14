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
    id: 'jaipur',
    name: 'Jaipur',
    swatches: ['#F7EBD7', '#FFFAEF', '#AC431F', '#522F23'],
  },
  {
    id: 'espresso',
    name: 'Espresso',
    swatches: ['#231C1A', '#392C27', '#E9AD74', '#2C1C16'],
  },
  {
    id: 'kashmir',
    name: 'Kashmir',
    swatches: ['#E9F0F4', '#F8FBFD', '#214C87', '#162F50'],
  },
  {
    id: 'banaras',
    name: 'Banaras',
    swatches: ['#301820', '#45242E', '#E7A089', '#35121E'],
  },
  {
    id: 'coorg',
    name: 'Coorg',
    swatches: ['#142820', '#254034', '#D8B477', '#10251C'],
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
                data-sound="none"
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
