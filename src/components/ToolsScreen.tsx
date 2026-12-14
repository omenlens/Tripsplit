import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  Film,
  Link2,
  ListChecks,
  Lock,
  Megaphone,
  NotebookPen,
  RotateCcw,
  Settings,
  SunMoon,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { tripRepository } from '../services/tripRepository';
import type { ThemeMode, Trip } from '../types/trip';
import { getSoundVolume, playSoundEvent, setSoundVolume } from '../utils/soundEffects';
import {
  BG_VIDEO_CHANGE_EVENT,
  getBackgroundVideoEnabled,
  setBackgroundVideoEnabled,
} from '../utils/backgroundPref';
import { THEME_OPTIONS } from './ThemePickerButton';
import type { TripSubRouteKey } from './TripMainScreen';

export type ToolRegistryId =
  | 'notepad'
  | 'todo'
  | 'bulletin'
  | 'settings'
  | 'sound-theme';

interface ToolItemConfig {
  id: ToolRegistryId;
  title: string;
  subtitle: string;
  Icon: typeof NotebookPen;
}

/**
 * Extensible tool registry — future tools (Packing List, Currency Converter, PDF Export)
 * can be added here and routed cleanly.
 */
const TOOL_ITEMS: ToolItemConfig[] = [
  {
    id: 'notepad',
    title: 'Private Notes',
    subtitle: 'Visible only to you for this trip',
    Icon: NotebookPen,
  },
  {
    id: 'todo',
    title: 'To-do',
    subtitle: 'Personal & shared crew checklist',
    Icon: ListChecks,
  },
  {
    id: 'bulletin',
    title: 'Bulletin',
    subtitle: 'Crew notices & announcements',
    Icon: Megaphone,
  },
  {
    id: 'settings',
    title: 'Trip settings',
    subtitle: 'Crew, invite link, code & trip status',
    Icon: Settings,
  },
  {
    id: 'sound-theme',
    title: 'Sound & theme',
    subtitle: 'Sound effects, light/dark & color palettes',
    Icon: SunMoon,
  },
];

interface ToolsOverlayProps {
  trip: Trip;
  theme: ThemeMode;
  soundEnabled: boolean;
  onSelectTheme: (theme: ThemeMode) => void;
  onToggleSound: () => void;
  onClose: () => void;
  onOpenSubRoute: (subRoute: TripSubRouteKey) => void;
  onTripClosed?: () => void;
  onTripUpdated?: () => void;
}

export function ToolsOverlay({
  trip,
  theme,
  soundEnabled,
  onSelectTheme,
  onToggleSound,
  onClose,
  onOpenSubRoute,
  onTripClosed,
  onTripUpdated,
}: ToolsOverlayProps) {
  const [subView, setSubView] = useState<'list' | 'settings' | 'sound-theme'>('list');
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [closingTrip, setClosingTrip] = useState(false);
  const [endConfirmOpen, setEndConfirmOpen] = useState(false);
  const [restartBusy, setRestartBusy] = useState(false);
  const [volume, setVolume] = useState(() => Math.round(getSoundVolume() * 100));
  const [bgVideoEnabled, setBgVideoEnabled] = useState(() => getBackgroundVideoEnabled());

  useEffect(() => {
    const onBgChange = () => setBgVideoEnabled(getBackgroundVideoEnabled());
    window.addEventListener(BG_VIDEO_CHANGE_EVENT, onBgChange);
    return () => window.removeEventListener(BG_VIDEO_CHANGE_EVENT, onBgChange);
  }, []);
  const [closeError, setCloseError] = useState('');

  const viewerId = tripRepository.getCurrentViewerId();
  const isAdmin = tripRepository.isViewerAdmin(trip, viewerId);
  const crew = tripRepository.getCrew(trip.id);
  const restartState = tripRepository.getRestartState(trip.id);
  const viewerNeedsConsent = Boolean(
    restartState &&
      restartState.pendingUserIds.some((uid) => uid.toLowerCase() === viewerId.toLowerCase())
  );

  function handleToolClick(id: ToolRegistryId) {
    if (id === 'notepad' || id === 'todo' || id === 'bulletin') {
      onClose();
      onOpenSubRoute(id);
      return;
    }
    if (id === 'settings' || id === 'sound-theme') {
      setSubView(id);
    }
  }

  return (
    <div
      className="tools-overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Tools menu"
      onClick={onClose}
    >
      <div className="tools-overlay-panel" onClick={(e) => e.stopPropagation()}>
        <div className="tools-overlay-header">
          {subView === 'list' ? (
            <h2 className="tools-overlay-title">Tools</h2>
          ) : (
            <button
              type="button"
              className="back-btn"
              style={{ minHeight: '32px', padding: '4px 10px', fontSize: '12.5px' }}
              onClick={() => setSubView('list')}
            >
              <ArrowLeft size={14} />
              <span>Tools</span>
            </button>
          )}
          <button
            type="button"
            className="icon-back-btn"
            data-sound-event="sheet_close"
            onClick={onClose}
            aria-label="Close tools"
            style={{ width: '34px', height: '34px' }}
          >
            <X size={18} />
          </button>
        </div>

        {subView === 'list' && (
          <div className="tools-list">
            {TOOL_ITEMS.map(({ id, title, subtitle, Icon }) => (
              <button
                key={id}
                type="button"
                className="tools-card tools-card--translucent"
                data-sound-event={
                  id === 'notepad' || id === 'bulletin'
                    ? 'page_open'
                    : id === 'todo'
                      ? 'nav_tools'
                      : 'sheet_open'
                }
                onClick={() => handleToolClick(id)}
              >
                <div className="tools-card-left">
                  <span className="tools-card-icon" aria-hidden="true">
                    <Icon size={19} strokeWidth={2} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div className="tools-card-title">{title}</div>
                    <div className="tools-card-sub">{subtitle}</div>
                  </div>
                </div>
                <ChevronRight size={17} color="var(--ink-muted)" />
              </button>
            ))}

            {/* End Trip (Admin Only) or Restart Trip (Admin + Active Members Consent) at the end of Tools */}
            {isAdmin && trip.status === 'active' && (
              <div style={{ marginTop: '4px' }}>
                {endConfirmOpen ? (
                  <div className="form-card" style={{ padding: '10px 12px' }}>
                    <div style={{ fontWeight: 700, fontSize: '13.5px', marginBottom: '4px' }}>
                      End “{trip.name}”?
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--ink-muted)', marginBottom: '8px' }}>
                      Locks adding expenses and editing the journey. Settlements, notes, and to-dos remain open.
                    </div>
                    {closeError && (
                      <div className="field-error" role="alert" style={{ marginBottom: '6px' }}>
                        {closeError}
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        type="button"
                        className="secondary-btn"
                        style={{ minHeight: '36px', fontSize: '13px' }}
                        disabled={closingTrip}
                        onClick={() => setEndConfirmOpen(false)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="primary-btn"
                        style={{ marginTop: 0, minHeight: '36px', fontSize: '13px' }}
                        disabled={closingTrip}
                        onClick={() => {
                          void (async () => {
                            setClosingTrip(true);
                            setCloseError('');
                            const res = await tripRepository.closeTrip(trip.id, viewerId);
                            setClosingTrip(false);
                            if (res.error) {
                              setCloseError(res.error);
                              return;
                            }
                            setEndConfirmOpen(false);
                            onClose();
                            onTripClosed?.();
                          })();
                        }}
                      >
                        {closingTrip ? 'Ending…' : 'Confirm End Trip'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="tools-card tools-card--translucent"
                    style={{ borderColor: 'var(--accent)' }}
                    onClick={() => setEndConfirmOpen(true)}
                  >
                    <div className="tools-card-left">
                      <span className="tools-card-icon" aria-hidden="true">
                        <Lock size={19} strokeWidth={2} />
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div className="tools-card-title" style={{ color: 'var(--accent)' }}>
                          End Trip
                        </div>
                        <div className="tools-card-sub">Admin only · lock expenses &amp; journey</div>
                      </div>
                    </div>
                    <ChevronRight size={17} color="var(--accent)" />
                  </button>
                )}
              </div>
            )}

            {trip.status === 'completed' && (
              <div className="form-card" style={{ padding: '10px 12px', marginTop: '4px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '13.5px', marginBottom: '4px' }}>
                  <Lock size={14} color="var(--accent)" />
                  <span>Trip Ended</span>
                </div>
                {restartState ? (
                  <>
                    <div style={{ fontSize: '12px', color: 'var(--ink-muted)', marginBottom: '8px' }}>
                      Restart requested by Admin ({restartState.consentedUserIds.length}/{restartState.requiredUserIds.length} active members consented).
                    </div>
                    {viewerNeedsConsent && (
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          className="primary-btn"
                          style={{ marginTop: 0, minHeight: '34px', fontSize: '12.5px' }}
                          disabled={restartBusy}
                          onClick={() => {
                            void (async () => {
                              setRestartBusy(true);
                              await tripRepository.consentRestartTrip(trip.id, viewerId);
                              setRestartBusy(false);
                              onTripUpdated?.();
                            })();
                          }}
                        >
                          Approve Restart
                        </button>
                        <button
                          type="button"
                          className="secondary-btn"
                          style={{ minHeight: '34px', fontSize: '12.5px' }}
                          disabled={restartBusy}
                          onClick={() => {
                            void (async () => {
                              setRestartBusy(true);
                              await tripRepository.cancelRestartTrip(trip.id, viewerId);
                              setRestartBusy(false);
                              onTripUpdated?.();
                            })();
                          }}
                        >
                          Decline
                        </button>
                      </div>
                    )}
                    {isAdmin && (
                      <button
                        type="button"
                        className="secondary-btn"
                        style={{ minHeight: '34px', fontSize: '12.5px', marginTop: '6px' }}
                        disabled={restartBusy}
                        onClick={() => {
                          void (async () => {
                            setRestartBusy(true);
                            await tripRepository.cancelRestartTrip(trip.id, viewerId);
                            setRestartBusy(false);
                            onTripUpdated?.();
                          })();
                        }}
                      >
                        Cancel Restart Request
                      </button>
                    )}
                  </>
                ) : isAdmin ? (
                  <>
                    <div style={{ fontSize: '12px', color: 'var(--ink-muted)', marginBottom: '8px' }}>
                      Restarting requires consent from all other active crew members.
                    </div>
                    <button
                      type="button"
                      className="primary-btn"
                      style={{ marginTop: 0, minHeight: '36px', fontSize: '13px' }}
                      disabled={restartBusy}
                      onClick={() => {
                        void (async () => {
                          setRestartBusy(true);
                          await tripRepository.requestRestartTrip(trip.id, viewerId);
                          setRestartBusy(false);
                          onTripUpdated?.();
                        })();
                      }}
                    >
                      <RotateCcw size={14} />
                      <span>{restartBusy ? 'Requesting…' : 'Restart Trip'}</span>
                    </button>
                  </>
                ) : (
                  <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                    Only the Trip Admin can request to restart this trip.
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {subView === 'sound-theme' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', overflowY: 'auto' }}>
            <div className="form-card" style={{ padding: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '14.5px' }}>Sound effects</div>
                  <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                    Button pop &amp; saved expense chime
                  </div>
                </div>
                <button
                  type="button"
                  className="back-btn"
                  onClick={onToggleSound}
                  aria-pressed={soundEnabled}
                  style={
                    soundEnabled
                      ? { background: 'var(--accent)', color: 'var(--accent-contrast)', borderColor: 'var(--accent)' }
                      : undefined
                  }
                >
                  {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
                  <span>{soundEnabled ? 'On' : 'Off'}</span>
                </button>
              </div>

              <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--border-warm)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px' }}>
                  <span style={{ fontWeight: 600 }}>Sound volume</span>
                  <span style={{ color: 'var(--ink-muted)' }}>{volume}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={volume}
                  disabled={!soundEnabled}
                  aria-label="Sound volume"
                  style={{ width: '100%', accentColor: 'var(--accent)' }}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setVolume(next);
                    setSoundVolume(next / 100);
                  }}
                  onMouseUp={() => playSoundEvent('tap_primary')}
                  onTouchEnd={() => playSoundEvent('tap_primary')}
                />
                <div style={{ marginTop: '8px', display: 'flex', justifyContent: 'flex-end' }}>
                  <a
                    href="/sound-audition"
                    className="back-btn"
                    style={{ minHeight: '28px', padding: '2px 10px', fontSize: '11.5px', textDecoration: 'none' }}
                  >
                    Open Sound Audition
                  </a>
                </div>
              </div>
            </div>

            <div className="form-card" style={{ padding: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '14.5px' }}>Background video</div>
                  <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                    {bgVideoEnabled
                      ? 'Animated travel paper video running'
                      : 'Plain color-graded background'}
                  </div>
                </div>
                <button
                  type="button"
                  className="back-btn"
                  aria-pressed={bgVideoEnabled}
                  onClick={() => {
                    const next = !bgVideoEnabled;
                    setBgVideoEnabled(next);
                    setBackgroundVideoEnabled(next);
                  }}
                  style={
                    bgVideoEnabled
                      ? { background: 'var(--accent)', color: 'var(--accent-contrast)', borderColor: 'var(--accent)' }
                      : undefined
                  }
                >
                  <Film size={15} />
                  <span>{bgVideoEnabled ? 'On' : 'Off'}</span>
                </button>
              </div>
            </div>

            <div className="form-card" style={{ padding: '12px' }}>
              <h3 className="settle-section-heading" style={{ marginTop: 0, fontSize: '14px' }}>
                Color Theme
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {THEME_OPTIONS.map((opt) => {
                  const active = opt.id === theme;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-sound="none"
                      className={`theme-picker-item ${active ? 'theme-picker-item--active' : ''}`}
                      onClick={() => onSelectTheme(opt.id)}
                      aria-pressed={active}
                    >
                      <span className="theme-swatch-row" aria-hidden="true">
                        {opt.swatches.map((hex) => (
                          <span
                            key={hex}
                            className="theme-swatch-dot"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </span>
                      <span className="theme-picker-name">{opt.name}</span>
                      {active && <Check size={15} color="var(--accent)" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {subView === 'settings' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', overflowY: 'auto' }}>
            <div className="form-card" style={{ padding: '12px' }}>
              <div style={{ fontWeight: 700, fontSize: '15.5px', marginBottom: '4px' }}>{trip.name}</div>
              <div style={{ fontSize: '12.5px', color: 'var(--ink-muted)', marginBottom: '10px' }}>
                {trip.startLocation} → {trip.endLocation} · Admin: @{tripRepository.resolveMemberDisplayName(trip.id, trip.adminUsername)}
              </div>

              {trip.joinCode && (
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '10px' }}>
                  <button
                    type="button"
                    className="back-btn"
                    style={{ minHeight: '34px', fontSize: '12.5px' }}
                    onClick={() => {
                      void navigator.clipboard?.writeText(trip.joinCode ?? '');
                      setCopiedType('code');
                      window.setTimeout(() => setCopiedType(null), 1600);
                    }}
                  >
                    {copiedType === 'code' ? <Check size={13} /> : <Copy size={13} />}
                    <span>{copiedType === 'code' ? 'Copied' : `Copy ${trip.joinCode}`}</span>
                  </button>
                  <button
                    type="button"
                    className="back-btn"
                    style={{ minHeight: '34px', fontSize: '12.5px' }}
                    onClick={() => {
                      const inviteUrl = `${window.location.origin}/join/${encodeURIComponent(trip.joinCode ?? '')}`;
                      void navigator.clipboard?.writeText(inviteUrl);
                      setCopiedType('link');
                      window.setTimeout(() => setCopiedType(null), 1600);
                    }}
                  >
                    {copiedType === 'link' ? <Check size={13} /> : <Link2 size={13} />}
                    <span>{copiedType === 'link' ? 'Link copied' : 'Invite link'}</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                className="secondary-btn"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                onClick={() => {
                  onClose();
                  onOpenSubRoute('crew');
                }}
              >
                <Users size={15} />
                <span>Manage Crew ({crew.length})</span>
              </button>
            </div>

            {isAdmin && trip.status === 'active' && (
              <div className="form-card" style={{ padding: '12px' }}>
                <div style={{ fontWeight: 700, fontSize: '14.5px', marginBottom: '4px' }}>
                  Close Trip
                </div>
                <p style={{ margin: '0 0 8px', fontSize: '12.5px', color: 'var(--ink-muted)' }}>
                  Lock new joins and group expenses and open the final settlement plan.
                </p>
                {closeError && (
                  <div className="field-error" role="alert" style={{ marginBottom: '8px' }}>
                    {closeError}
                  </div>
                )}
                <button
                  type="button"
                  className="primary-btn"
                  style={{ marginTop: 0 }}
                  disabled={closingTrip}
                  onClick={() => {
                    void (async () => {
                      setClosingTrip(true);
                      setCloseError('');
                      const res = await tripRepository.closeTrip(trip.id, viewerId);
                      setClosingTrip(false);
                      if (res.error) {
                        setCloseError(res.error);
                        return;
                      }
                      onClose();
                      onTripClosed?.();
                    })();
                  }}
                >
                  <Lock size={14} />
                  <span>{closingTrip ? 'Closing…' : 'Close Trip'}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// Keep ToolsScreen export for direct /tools URL compatibility if navigated directly
export function ToolsScreen(props: {
  trip: Trip;
  theme: ThemeMode;
  soundEnabled: boolean;
  initialSubView?: 'list' | 'settings' | 'sound-theme';
  isExiting: boolean;
  onSelectTheme: (theme: ThemeMode) => void;
  onToggleSound: () => void;
  onBackToTrip: () => void;
  onOpenSubRoute: (subRoute: TripSubRouteKey) => void;
  onTripClosed?: () => void;
}) {
  return (
    <ToolsOverlay
      trip={props.trip}
      theme={props.theme}
      soundEnabled={props.soundEnabled}
      onSelectTheme={props.onSelectTheme}
      onToggleSound={props.onToggleSound}
      onClose={props.onBackToTrip}
      onOpenSubRoute={props.onOpenSubRoute}
      onTripClosed={props.onTripClosed}
    />
  );
}
