import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSignIn, useSignUp } from '@clerk/react';
import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { BG_VIDEO_CHANGE_EVENT, getBackgroundVideoEnabled } from '../utils/backgroundPref';

type AuthMode = 'choice' | 'signup' | 'login';

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45c-.28 1.48-1.12 2.74-2.38 3.58v2.98h3.85c2.25-2.07 3.57-5.13 3.57-8.59z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.85-2.98c-1.07.72-2.44 1.15-4.09 1.15-3.15 0-5.82-2.13-6.77-4.99H1.25v3.07C3.23 21.27 7.3 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.23 14.27A7.2 7.2 0 0 1 4.85 12c0-.79.14-1.56.38-2.27V6.66H1.25A11.98 11.98 0 0 0 0 12c0 1.93.46 3.76 1.25 5.34l3.98-3.07z"
      />
      <path
        fill="#EA4335"
        d="M12 4.74c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0 7.3 0 3.23 2.73 1.25 6.66l3.98 3.07c.95-2.86 3.62-4.99 6.77-4.99z"
      />
    </svg>
  );
}

interface ClerkAuthBoxProps {
  mode: AuthMode;
  onBack: () => void;
}

function formatClerkAuthError(err: unknown, fallback: string): string {
  const obj = err as {
    code?: string;
    longMessage?: string;
    message?: string;
    errors?: Array<{ code?: string; longMessage?: string; message?: string }>;
  } | null;

  const first = obj?.errors?.[0] ?? obj;
  if (first?.code === 'form_password_pwned') {
    return (
      first.longMessage ||
      first.message ||
      'Password has been found in an online data breach. Please choose a different password.'
    );
  }
  const rawMsg = first?.longMessage || first?.message || fallback;
  if (rawMsg.includes('oauth_google') && rawMsg.includes('strategy')) {
    return 'Google sign-in is not enabled in your Clerk Dashboard yet. Turn on Google under User & authentication → Social connections (SSO).';
  }
  return rawMsg;
}

function ClerkAuthForms({ mode, onBack }: ClerkAuthBoxProps) {
  const { signIn, fetchStatus: signInFetchStatus } = useSignIn();
  const { signUp, fetchStatus: signUpFetchStatus } = useSignUp();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [localSubmitting, setLocalSubmitting] = useState(false);

  useEffect(() => {
    setError('');
    setShowPassword(false);
  }, [mode]);

  const submitting =
    localSubmitting ||
    signInFetchStatus === 'fetching' ||
    signUpFetchStatus === 'fetching';

  async function handleGoogleOAuth() {
    setError('');
    setLocalSubmitting(true);
    try {
      const origin = window.location.origin;
      if (mode === 'signup') {
        if (!signUp) {
          setError('Authentication is still loading. Please try again in a moment.');
          return;
        }
        const { error: ssoErr } = await signUp.sso({
          strategy: 'oauth_google',
          redirectUrl: `${origin}/`,
          redirectCallbackUrl: `${origin}/sso-callback`,
        });
        if (ssoErr) {
          setError(formatClerkAuthError(ssoErr, 'Could not start Google sign-up.'));
        }
        return;
      }

      if (!signIn) {
        setError('Authentication is still loading. Please try again in a moment.');
        return;
      }
      const { error: ssoErr } = await signIn.sso({
        strategy: 'oauth_google',
        redirectUrl: `${origin}/`,
        redirectCallbackUrl: `${origin}/sso-callback`,
      });
      if (ssoErr) {
        setError(formatClerkAuthError(ssoErr, 'Could not start Google sign-in.'));
      }
    } catch (err: unknown) {
      setError(formatClerkAuthError(err, 'Google sign-in failed. Please try again.'));
    } finally {
      setLocalSubmitting(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const cleanUser = username.trim().replace(/^@+/, '');
    if (!cleanUser) {
      setError('Enter a username.');
      return;
    }
    if (!password) {
      setError('Enter a password.');
      return;
    }

    setError('');
    setLocalSubmitting(true);

    try {
      if (mode === 'signup') {
        if (!signUp) {
          setError('Authentication is still loading. Please try again in a moment.');
          return;
        }
        const { error: signUpErr } = await signUp.password({
          username: cleanUser,
          password,
        });

        if (signUpErr) {
          setError(
            formatClerkAuthError(signUpErr, 'Could not create account. Please try again.')
          );
          return;
        }

        if (signUp.status === 'complete') {
          const { error: finErr } = await signUp.finalize();
          if (finErr) {
            setError(formatClerkAuthError(finErr, 'Could not activate session.'));
          }
          return;
        }

        setError(
          'Sign-up requires additional verification in Clerk. Disable email/phone requirements in Clerk Dashboard (Username + Password only).'
        );
      } else if (mode === 'login') {
        if (!signIn) {
          setError('Authentication is still loading. Please try again in a moment.');
          return;
        }
        const { error: signInErr } = await signIn.password({
          identifier: cleanUser,
          password,
        });

        if (signInErr) {
          setError(formatClerkAuthError(signInErr, 'Invalid username or password.'));
          return;
        }

        if (signIn.status === 'complete') {
          const { error: finErr } = await signIn.finalize();
          if (finErr) {
            setError(formatClerkAuthError(finErr, 'Could not activate session.'));
          }
          return;
        }

        if (signIn.status === 'needs_second_factor' || signIn.status === 'needs_client_trust') {
          setError(
            'Clerk requires device verification on this new device. Use "Continue with Google" above, or disable Client Trust in Clerk Dashboard.'
          );
          return;
        }

        setError(`Could not complete login (status: ${signIn.status ?? 'unknown'}). Try "Continue with Google" above.`);
      }
    } catch (err: unknown) {
      setError(formatClerkAuthError(err, 'Authentication failed. Please try again.'));
    } finally {
      setLocalSubmitting(false);
    }
  }

  return (
    <form key={mode} className="welcome-fade" onSubmit={handleSubmit} noValidate>
      <div className="welcome-form-header">
        <button
          type="button"
          className="welcome-back-btn"
          onClick={onBack}
          disabled={submitting}
        >
          <ArrowLeft size={16} />
          <span>Back</span>
        </button>
        <h2 className="welcome-form-title">
          {mode === 'signup' ? 'Sign up with Google' : 'Log in'}
        </h2>
      </div>

      <button
        type="button"
        className="secondary-btn"
        style={{
          width: '100%',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px',
          marginBottom: mode === 'signup' ? '10px' : '12px',
          background: '#ffffff',
          color: '#1f1f1f',
          border: '1.5px solid rgba(45, 36, 31, 0.22)',
          fontWeight: 700,
        }}
        disabled={submitting}
        onClick={() => void handleGoogleOAuth()}
      >
        <GoogleMark />
        <span>{submitting ? 'Connecting to Google…' : 'Continue with Google'}</span>
      </button>

      {mode === 'signup' ? (
        <>
          <p className="field-hint" style={{ margin: '0 0 8px', textAlign: 'center' }}>
            1 profile per Google account. After signing in, you’ll choose your @username handle (min 4 characters).
          </p>
          {error && (
            <div className="field-error" role="alert" style={{ marginBottom: '8px' }}>
              {error}
            </div>
          )}
        </>
      ) : (
        <>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              margin: '4px 0 12px',
              fontSize: '11.5px',
              color: 'var(--ink-muted)',
            }}
          >
            <span style={{ flex: 1, height: '1px', background: 'var(--border-warm)' }} />
            <span>or use username &amp; password</span>
            <span style={{ flex: 1, height: '1px', background: 'var(--border-warm)' }} />
          </div>

      <div className="field-group">
        <label className="field-label" htmlFor="auth-username">
          Username
        </label>
        <input
          id="auth-username"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          className="field-input"
          placeholder="e.g. rohan_travels"
          value={username}
          onChange={(e) => {
            setUsername(e.target.value);
            if (error) setError('');
          }}
          disabled={submitting}
          autoFocus
        />
      </div>

      <div className="field-group">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            marginBottom: '6px',
          }}
        >
          <label className="field-label" htmlFor="auth-password" style={{ marginBottom: 0 }}>
            Password
          </label>
        </div>
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
          <input
            id="auth-password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            className="field-input"
            placeholder="Enter your password"
            style={{ paddingRight: '40px' }}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (error) setError('');
            }}
            disabled={submitting}
          />
          <button
            type="button"
            onClick={() => setShowPassword((s) => !s)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            style={{
              position: 'absolute',
              right: '8px',
              border: 'none',
              background: 'transparent',
              color: 'var(--ink-muted)',
              padding: '4px',
              display: 'inline-flex',
              cursor: 'pointer',
            }}
          >
            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </div>

      {error && (
        <div className="field-error" role="alert" style={{ marginBottom: '10px' }}>
          {error}
        </div>
      )}

      <button type="submit" className="primary-btn" disabled={submitting}>
        {submitting ? 'Logging in…' : 'Log in'}
      </button>
        </>
      )}
    </form>
  );
}

interface WelcomeAuthScreenProps {
  clerkConfigured: boolean;
}

export function WelcomeAuthScreen({ clerkConfigured }: WelcomeAuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('choice');
  const [bgVideoEnabled, setBgVideoEnabled] = useState(() => getBackgroundVideoEnabled());
  const [useStillFrame, setUseStillFrame] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const onChange = () => setUseStillFrame(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    const onBgChange = () => setBgVideoEnabled(getBackgroundVideoEnabled());
    window.addEventListener(BG_VIDEO_CHANGE_EVENT, onBgChange);
    return () => window.removeEventListener(BG_VIDEO_CHANGE_EVENT, onBgChange);
  }, []);

  useEffect(() => {
    if (!bgVideoEnabled || useStillFrame || !videoRef.current) return;
    const playPromise = videoRef.current.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        setUseStillFrame(true);
      });
    }
  }, [bgVideoEnabled, useStillFrame]);

  return (
    <div className="welcome-screen">
      {!bgVideoEnabled ? (
        <div className="welcome-media welcome-media--plain" aria-hidden="true" />
      ) : useStillFrame ? (
        <img
          src="/scenes/map-parchment.jpg"
          alt=""
          className="welcome-media"
          aria-hidden="true"
        />
      ) : (
        <video
          ref={videoRef}
          className="welcome-media"
          src="/scenes/paper-journeys-calm.mp4"
          poster="/scenes/map-parchment.jpg"
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          aria-hidden="true"
          onError={() => setUseStillFrame(true)}
        />
      )}

      <div className="welcome-center-wrap">
        <div className="welcome-box" role="region" aria-label="Welcome to Tripsplit">
          {mode === 'choice' ? (
            <div key="choice" className="welcome-fade">
              <div className="welcome-brand">Tripsplit</div>
              <p className="welcome-tagline">Plan the route, split the trip.</p>
              <div className="welcome-actions">
                <button
                  type="button"
                  className="primary-btn"
                  style={{ marginTop: 0 }}
                  onClick={() => setMode('signup')}
                >
                  Sign up with Google
                </button>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => setMode('login')}
                >
                  Log in
                </button>
              </div>
            </div>
          ) : clerkConfigured ? (
            <ClerkAuthForms mode={mode} onBack={() => setMode('choice')} />
          ) : (
            <div key="unconfigured" className="welcome-fade">
              <div className="welcome-form-header">
                <button
                  type="button"
                  className="welcome-back-btn"
                  onClick={() => setMode('choice')}
                >
                  <ArrowLeft size={16} />
                  <span>Back</span>
                </button>
                <h2 className="welcome-form-title">
                  {mode === 'signup' ? 'Create account' : 'Log in'}
                </h2>
              </div>
              <p className="field-hint" style={{ margin: '8px 0 0' }}>
                Clerk is not configured yet. Add <code>VITE_CLERK_PUBLISHABLE_KEY</code> to{' '}
                <code>.env.local</code> (or Vercel Environment Variables) to enable live accounts.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
