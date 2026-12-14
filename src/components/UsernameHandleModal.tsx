import { useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { AtSign, Eye, EyeOff, Lock, X } from 'lucide-react';
import { getBackgroundVideoEnabled } from '../utils/backgroundPref';

export const USERNAME_COOLDOWN_DAYS = 49; // 7 weeks
const USERNAME_UPDATED_KEY_PREFIX = 'tripsplit.v1.username_updated_at.';
const HANDLE_REGEX = /^[a-z0-9_]{4,20}$/;

export function readUsernameUpdatedAt(
  userId: string,
  unsafeMetadata?: Record<string, unknown> | null
): number | null {
  const metaVal = unsafeMetadata?.usernameSetAt;
  if (typeof metaVal === 'string') {
    const t = Date.parse(metaVal);
    if (!Number.isNaN(t)) return t;
  }
  try {
    const raw = window.localStorage.getItem(`${USERNAME_UPDATED_KEY_PREFIX}${userId}`);
    if (raw) {
      const t = Date.parse(raw);
      if (!Number.isNaN(t)) return t;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

export function saveUsernameUpdatedAt(userId: string, iso: string): void {
  try {
    window.localStorage.setItem(`${USERNAME_UPDATED_KEY_PREFIX}${userId}`, iso);
  } catch {
    // Ignore storage errors
  }
}

export function getUsernameCooldownInfo(
  userId: string,
  unsafeMetadata?: Record<string, unknown> | null
): { canChange: boolean; daysRemaining: number; nextAllowedLabel: string | null } {
  const lastAt = readUsernameUpdatedAt(userId, unsafeMetadata);
  if (!lastAt) {
    return { canChange: true, daysRemaining: 0, nextAllowedLabel: null };
  }
  const cooldownMs = USERNAME_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
  const nextAllowedMs = lastAt + cooldownMs;
  const diffMs = nextAllowedMs - Date.now();
  if (diffMs <= 0) {
    return { canChange: true, daysRemaining: 0, nextAllowedLabel: null };
  }
  const daysRemaining = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
  const nextAllowedLabel = new Date(nextAllowedMs).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  return { canChange: false, daysRemaining, nextAllowedLabel };
}

export function validateHandle(raw: string): { valid: boolean; clean: string; error?: string } {
  const clean = raw.trim().replace(/^@+/, '').toLowerCase();
  if (clean.length < 4) {
    return { valid: false, clean, error: 'Username handle must be at least 4 characters.' };
  }
  if (!HANDLE_REGEX.test(clean)) {
    return {
      valid: false,
      clean,
      error: 'Use 4–20 lowercase letters, numbers, or underscores only.',
    };
  }
  return { valid: true, clean };
}

interface UsernameSetupScreenProps {
  suggestedName?: string | null;
  onSaveHandle: (cleanHandle: string, password?: string) => Promise<{ ok: boolean; error?: string }>;
  onSignOut?: () => void;
}

export function UsernameSetupScreen({
  suggestedName,
  onSaveHandle,
  onSignOut,
}: UsernameSetupScreenProps) {
  const initialSuggestion = (suggestedName ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 20);
  const [handle, setHandle] = useState(initialSuggestion);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const bgVideoEnabled = getBackgroundVideoEnabled();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const check = validateHandle(handle);
    if (!check.valid) {
      setError(check.error ?? 'Invalid username.');
      return;
    }
    setSaving(true);
    setError('');
    const trimmedPassword = password.trim();
    const res = await onSaveHandle(check.clean, trimmedPassword || undefined);
    setSaving(false);
    if (!res.ok) {
      setError(res.error ?? 'Could not save username handle.');
    }
  }

  return (
    <div className="welcome-screen">
      {!bgVideoEnabled ? (
        <div className="welcome-media welcome-media--plain" aria-hidden="true" />
      ) : (
        <video
          className="welcome-media"
          src="/scenes/paper-journeys-calm.mp4"
          poster="/scenes/map-parchment.jpg"
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          aria-hidden="true"
        />
      )}

      <div className="welcome-center-wrap">
        <div className="welcome-box" role="region" aria-label="Choose your username handle">
          <div className="welcome-fade">
            <div className="welcome-brand" style={{ fontSize: '26px', marginBottom: '4px' }}>
              Choose your @username
            </div>
            <p className="welcome-tagline" style={{ marginBottom: '14px' }}>
              Pick a unique handle (at least 4 characters). You can only change your profile handle once every 7 weeks.
            </p>

            <form onSubmit={handleSubmit} noValidate>
              <div className="field-group">
                <label className="field-label" htmlFor="setup-handle">
                  Username handle
                </label>
                <div style={{ position: 'relative' }}>
                  <AtSign
                    size={15}
                    style={{
                      position: 'absolute',
                      left: '12px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--ink-muted)',
                    }}
                  />
                  <input
                    id="setup-handle"
                    type="text"
                    className="field-input"
                    style={{ paddingLeft: '32px' }}
                    placeholder="e.g. prateek_travels"
                    value={handle}
                    onChange={(e) => {
                      setHandle(e.target.value.toLowerCase());
                      if (error) setError('');
                    }}
                    disabled={saving}
                    autoFocus
                  />
                </div>
                <p className="field-hint">4–20 characters · lowercase letters, numbers, underscores.</p>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="setup-password">
                  Password <span style={{ fontWeight: 400, color: 'var(--ink-muted)' }}>(to also log in with @username)</span>
                </label>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <input
                    id="setup-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    className="field-input"
                    style={{ paddingRight: '40px' }}
                    placeholder="Add a password (optional)"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError('');
                    }}
                    disabled={saving}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    disabled={saving}
                    style={{
                      position: 'absolute',
                      right: '8px',
                      background: 'transparent',
                      border: 'none',
                      padding: '6px',
                      color: 'var(--ink-muted)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      cursor: 'pointer',
                    }}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <p className="field-hint">Set a password if you want to log in with @username + password later.</p>
              </div>

              {error && (
                <div className="field-error" role="alert" style={{ marginBottom: '10px' }}>
                  {error}
                </div>
              )}

              <button type="submit" className="primary-btn" disabled={saving}>
                {saving ? 'Saving handle…' : 'Continue to My Trips'}
              </button>

              {onSignOut && (
                <button
                  type="button"
                  className="secondary-btn"
                  style={{ marginTop: '8px', width: '100%' }}
                  disabled={saving}
                  onClick={onSignOut}
                >
                  Use another Google account
                </button>
              )}
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ProfileHandleModalProps {
  userId: string;
  currentUsername: string;
  unsafeMetadata?: Record<string, unknown> | null;
  onSaveHandle: (cleanHandle: string) => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
}

export function ProfileHandleModal({
  userId,
  currentUsername,
  unsafeMetadata,
  onSaveHandle,
  onClose,
}: ProfileHandleModalProps) {
  const cleanCurrent = currentUsername.replace(/^@+/, '');
  const [draft, setDraft] = useState(cleanCurrent);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const cooldown = getUsernameCooldownInfo(userId, unsafeMetadata);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!cooldown.canChange) return;
    const check = validateHandle(draft);
    if (!check.valid) {
      setError(check.error ?? 'Invalid username.');
      return;
    }
    if (check.clean === cleanCurrent.toLowerCase()) {
      onClose();
      return;
    }
    setSaving(true);
    setError('');
    const res = await onSaveHandle(check.clean);
    setSaving(false);
    if (!res.ok) {
      setError(res.error ?? 'Could not update profile handle.');
      return;
    }
    onClose();
  }

  return createPortal(
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Profile username handle" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
          <h2 className="modal-title" style={{ margin: 0 }}>
            Profile Handle
          </h2>
          <button type="button" className="icon-back-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <p style={{ margin: '0 0 12px', fontSize: '12.5px', color: 'var(--ink-muted)' }}>
          Changing your profile handle updates your profile only — your display name inside existing trips stays unchanged.
        </p>

        {!cooldown.canChange ? (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: '12px',
              background: 'var(--bg-parchment)',
              border: '1px solid var(--border-warm)',
              fontSize: '12.5px',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '8px',
            }}
          >
            <Lock size={15} style={{ marginTop: '2px', flexShrink: 0, color: 'var(--accent)' }} />
            <div>
              <div style={{ fontWeight: 700 }}>Current: @{cleanCurrent}</div>
              <div style={{ color: 'var(--ink-muted)', marginTop: '2px' }}>
                Profile handles can be changed once every 7 weeks. Next change available in{' '}
                <strong>{cooldown.daysRemaining} days</strong> ({cooldown.nextAllowedLabel}).
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            <div className="field-group">
              <label className="field-label" htmlFor="edit-profile-handle">
                New @username (min 4 chars)
              </label>
              <input
                id="edit-profile-handle"
                type="text"
                className="field-input"
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value.toLowerCase());
                  if (error) setError('');
                }}
                disabled={saving}
                autoFocus
              />
              <p className="field-hint">4–20 lowercase letters, numbers, or underscores.</p>
            </div>

            {error && (
              <div className="field-error" role="alert" style={{ marginBottom: '10px' }}>
                {error}
              </div>
            )}

            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="button" className="secondary-btn" style={{ flex: 1 }} onClick={onClose} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="primary-btn" style={{ flex: 1, marginTop: 0 }} disabled={saving}>
                {saving ? 'Saving…' : 'Save Handle'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
}
