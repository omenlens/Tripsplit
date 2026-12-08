import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSignIn, useSignUp } from '@clerk/react';
import { ArrowLeft, Eye, EyeOff, Wand2 } from 'lucide-react';

function generateSuggestedPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*';
  const all = upper + lower + digits + symbols;
  const pick = (pool: string) => pool[Math.floor(Math.random() * pool.length)];
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < 16) {
    chars.push(pick(all));
  }
  return chars.sort(() => Math.random() - 0.5).join('');
}

type AuthMode = 'choice' | 'signup' | 'login';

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
  return first?.longMessage || first?.message || fallback;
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

        setError('Could not complete login. Please check your username and password.');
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
          {mode === 'signup' ? 'Create account' : 'Log in'}
        </h2>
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
            Password <span style={{ fontWeight: 400, color: 'var(--ink-muted)' }}>(minimum 15 characters)</span>
          </label>
          {mode === 'signup' && (
            <button
              type="button"
              className="welcome-back-btn"
              style={{ fontSize: '12px', color: 'var(--route)', padding: '2px 4px' }}
              disabled={submitting}
              onClick={() => {
                setPassword(generateSuggestedPassword());
                setShowPassword(true);
                if (error) setError('');
              }}
            >
              <Wand2 size={12} />
              <span>Suggest password</span>
            </button>
          )}
        </div>
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
          <input
            id="auth-password"
            type={showPassword ? 'text' : 'password'}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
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
        {submitting
          ? mode === 'signup'
            ? 'Creating account…'
            : 'Logging in…'
          : mode === 'signup'
            ? 'Sign up'
            : 'Log in'}
      </button>
    </form>
  );
}

interface WelcomeAuthScreenProps {
  clerkConfigured: boolean;
}

export function WelcomeAuthScreen({ clerkConfigured }: WelcomeAuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('choice');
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
    if (useStillFrame || !videoRef.current) return;
    const playPromise = videoRef.current.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        setUseStillFrame(true);
      });
    }
  }, [useStillFrame]);

  return (
    <div className="welcome-screen">
      {useStillFrame ? (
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
          src="/video/Tripsplit_Background_Loop.mp4"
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
                  Sign up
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
