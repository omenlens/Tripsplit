import { useState } from 'react';
import { ArrowLeft, Play, Volume2, VolumeX } from 'lucide-react';
import {
  getSoundEffectsEnabled,
  getSoundVolume,
  playAuditionClip,
  setSoundEffectsEnabled,
  setSoundVolume,
} from '../utils/soundEffects';

interface AuditionOption {
  label: string;
  description: string;
  url: string;
  gain: number;
  selected?: boolean;
}

interface ComparisonGroup {
  title: string;
  context: string;
  options: AuditionOption[];
}

const AB_GROUPS: ComparisonGroup[] = [
  {
    title: '1. Expense Saved',
    context: 'Plays after a Group or Personal expense is confirmed saved.',
    options: [
      {
        label: 'Option A · Soft Coin Clink (Active)',
        description: 'Warm metallic two-partial brass coin clink (170 ms)',
        url: '/sounds/expense-saved.wav',
        gain: 0.95,
        selected: true,
      },
      {
        label: 'Option B · Receipt on Table',
        description: 'Crisp paper receipt placed onto a wooden desk (150 ms)',
        url: '/sounds/expense-saved-b.wav',
        gain: 0.9,
      },
    ],
  },
  {
    title: '2. Settlement Completed',
    context: 'Plays when both sides confirm and a settlement is completed.',
    options: [
      {
        label: 'Option A · Two-Note Coin Chime (Active)',
        description: 'Fuller two-note warm brass chime (250 ms)',
        url: '/sounds/settlement-completed.wav',
        gain: 1.0,
        selected: true,
      },
      {
        label: 'Option B · Stamp + Warm Chime',
        description: 'Ledger stamp followed by a single resonant chime (240 ms)',
        url: '/sounds/settlement-completed-b.wav',
        gain: 1.0,
      },
    ],
  },
  {
    title: '3. Destination Added',
    context: 'Plays when a stop is saved without a specific transport mode.',
    options: [
      {
        label: 'Option A · Wooden Map-Pin Tap (Active)',
        description: 'Crisp wooden map-pin knock + tiny tack click (105 ms)',
        url: '/sounds/dest-pin.wav',
        gain: 0.9,
        selected: true,
      },
      {
        label: 'Option B · Felt-Board Pin',
        description: 'Softer cushioned felt-board pin press (105 ms)',
        url: '/sounds/dest-pin-b.wav',
        gain: 0.85,
      },
    ],
  },
  {
    title: '4. Tab Navigation',
    context: 'Main bottom bar tabs (Home, Journey, Spending) and Tools.',
    options: [
      {
        label: 'Option A · Crisp Page-Tab Flip (Active)',
        description: 'Warm tonal tab step with subtle parchment rustle (75 ms)',
        url: '/sounds/nav-home.wav',
        gain: 0.85,
        selected: true,
      },
      {
        label: 'Option B · Journal Index Tap',
        description: 'Softer wooden index-tab tap (70 ms)',
        url: '/sounds/tab-nav-b.wav',
        gain: 0.82,
      },
    ],
  },
];

const ALL_APP_CUES: Array<{ family: string; items: AuditionOption[] }> = [
  {
    family: 'Navigation & Pages',
    items: [
      { label: 'Home tab', description: 'nav_home', url: '/sounds/nav-home.wav', gain: 0.85 },
      { label: 'Journey tab', description: 'nav_journey', url: '/sounds/nav-journey.wav', gain: 0.85 },
      { label: 'Spending tab', description: 'nav_spending', url: '/sounds/nav-spending.wav', gain: 0.85 },
      { label: 'Tools trigger', description: 'nav_tools', url: '/sounds/nav-tools.wav', gain: 0.85 },
      { label: 'Sheet open/close', description: 'sheet_open / sheet_close', url: '/sounds/sheet-slide.wav', gain: 0.72 },
      { label: 'Bulletin / Notes page', description: 'page_open', url: '/sounds/page-open.wav', gain: 0.78 },
    ],
  },
  {
    family: 'Transport Variations (Destination Saved)',
    items: [
      { label: 'Car / Road', description: 'destination_car', url: '/sounds/transport-car.wav', gain: 0.88 },
      { label: 'Train', description: 'destination_train', url: '/sounds/transport-train.wav', gain: 0.9 },
      { label: 'Flight', description: 'destination_flight', url: '/sounds/transport-flight.wav', gain: 0.88 },
      { label: 'Walk', description: 'destination_walk', url: '/sounds/transport-walk.wav', gain: 0.88 },
    ],
  },
  {
    family: 'Journal, Tools & Controls',
    items: [
      { label: 'Ordinary button', description: 'tap_primary', url: '/sounds/tap-paper.wav', gain: 0.72 },
      { label: 'Secondary / cancel', description: 'tap_soft', url: '/sounds/tap-soft.wav', gain: 0.6 },
      { label: 'Settlement recorded', description: 'settlement_recorded (stamp)', url: '/sounds/settlement-recorded.wav', gain: 0.9 },
      { label: 'Bulletin published', description: 'bulletin_published (tack)', url: '/sounds/bulletin-pin.wav', gain: 0.92 },
      { label: 'Theme swatch', description: 'theme_changed', url: '/sounds/theme-swatch.wav', gain: 0.85 },
      { label: 'To-do checked', description: 'todo_completed (pencil)', url: '/sounds/todo-check.wav', gain: 0.88 },
      { label: 'To-do added', description: 'todo_added', url: '/sounds/todo-add.wav', gain: 0.8 },
      { label: 'Code / link copied', description: 'copy_confirmed', url: '/sounds/copy-confirm.wav', gain: 0.82 },
    ],
  },
];

export function SoundAuditionPage({ onBack }: { onBack: () => void }) {
  const [enabled, setEnabled] = useState(() => getSoundEffectsEnabled());
  const [volume, setVolume] = useState(() => Math.round(getSoundVolume() * 100));
  const [lastPlayed, setLastPlayed] = useState<string>('');

  function playClip(opt: AuditionOption) {
    setLastPlayed(opt.label);
    void playAuditionClip(opt.url, opt.gain);
  }

  return (
    <main className="app-shell" style={{ paddingBottom: '48px' }}>
      <div className="subscreen-topbar">
        <button type="button" className="back-btn" onClick={onBack}>
          <ArrowLeft size={16} />
          <span>Back to App</span>
        </button>
        <span className="preview-badge">CC0 · Local WAV</span>
      </div>

      <h1 className="page-title-serif" style={{ margin: '0 0 6px' }}>
        TripSplit Sound Audition
      </h1>
      <p style={{ margin: '0 0 14px', fontSize: '13.5px', color: 'var(--ink-muted)' }}>
        Compare Option A vs Option B for key cues and preview every sound at its exact app volume.
      </p>

      <div className="form-card" style={{ padding: '12px 14px', marginBottom: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: '14px' }}>App Sound Effects</div>
            <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
              {lastPlayed ? `Last played: ${lastPlayed}` : 'Tap any card below to audition'}
            </div>
          </div>
          <button
            type="button"
            className="back-btn"
            onClick={() => {
              const next = !enabled;
              setEnabled(next);
              setSoundEffectsEnabled(next);
            }}
            style={
              enabled
                ? { background: 'var(--accent)', color: 'var(--accent-contrast)', borderColor: 'var(--accent)' }
                : undefined
            }
          >
            {enabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
            <span>{enabled ? 'On' : 'Off'}</span>
          </button>
        </div>

        <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--border-warm)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px' }}>
            <span style={{ fontWeight: 600 }}>Master Volume</span>
            <span style={{ color: 'var(--ink-muted)' }}>{volume}%</span>
          </div>
          <input
            type="range"
            min={10}
            max={100}
            step={5}
            value={volume}
            aria-label="Master Volume"
            style={{ width: '100%', accentColor: 'var(--accent)' }}
            onChange={(e) => {
              const next = Number(e.target.value);
              setVolume(next);
              setSoundVolume(next / 100);
            }}
          />
        </div>
      </div>

      <h2 className="settle-section-heading" style={{ marginTop: 0 }}>
        A / B Comparisons (4 Key Cues)
      </h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '20px' }}>
        {AB_GROUPS.map((group) => (
          <div key={group.title} className="form-card" style={{ padding: '12px 14px' }}>
            <div style={{ fontWeight: 700, fontSize: '14.5px' }}>{group.title}</div>
            <div style={{ fontSize: '12px', color: 'var(--ink-muted)', marginBottom: '10px' }}>
              {group.context}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {group.options.map((opt) => (
                <button
                  key={opt.url}
                  type="button"
                  data-sound="none"
                  className="tools-card"
                  style={{
                    padding: '10px 12px',
                    border: opt.selected ? '1.5px solid var(--accent)' : undefined,
                  }}
                  onClick={() => playClip(opt)}
                >
                  <div style={{ textAlign: 'left', minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: '13.5px' }}>{opt.label}</div>
                    <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>{opt.description}</div>
                  </div>
                  <Play size={16} color="var(--accent)" />
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <h2 className="settle-section-heading">Complete Active Sound Palette</h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {ALL_APP_CUES.map((section) => (
          <div key={section.family} className="form-card" style={{ padding: '12px 14px' }}>
            <div style={{ fontWeight: 700, fontSize: '14px', marginBottom: '8px' }}>{section.family}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))', gap: '8px' }}>
              {section.items.map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  data-sound="none"
                  className="back-btn"
                  style={{
                    justifyContent: 'space-between',
                    width: '100%',
                    padding: '8px 10px',
                    textAlign: 'left',
                  }}
                  onClick={() => playClip(opt)}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '12.5px' }}>{opt.label}</div>
                    <div style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>{opt.description}</div>
                  </div>
                  <Play size={14} color="var(--accent)" />
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
