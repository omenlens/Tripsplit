import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSignIn, useSignUp } from '@clerk/react';
import { ArrowLeft } from 'lucide-react';

type AuthMode = 'choice' | 'signup' | 'login';

interface ClerkAuthBoxProps {
  mode: AuthMode;
  onBack: () => void;
}

function ClerkAuthForms({ mode, onBack }: ClerkAuthBoxProps) {
  const { signIn, fetchStatus: signInFetchStatus } = useSignIn();
  const { signUp, fetchStatus: signUpFetchStatus } = useSignUp();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [localSubmitting, setLocalSubmitting] = useState(false);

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
            signUpErr.longMessage ||
              signUpErr.message ||
              'Could not create account. Please try again.'
          );
          return;
        }

        if (signUp.status === 'complete') {
          const { error: finErr } = await signUp.finalize();
          if (finErr) {
            setError(finErr.longMessage || finErr.message || 'Could not activate session.');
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
          setError(
            signInErr.longMessage ||
              signInErr.message ||
              'Invalid username or password.'
          );
          return;
        }

        if (signIn.status === 'complete') {
          const { error: finErr } = await signIn.finalize();
          if (finErr) {
            setError(finErr.longMessage || finErr.message || 'Could not activate session.');
          }
          return;
        }

        setError('Could not complete login. Please check your username and password.');
      }
    } catch (err: unknown) {
      const clerkErr = err as {
        longMessage?: string;
        message?: string;
        errors?: Array<{ longMessage?: string; message?: string }>;
      };
      const msg =
        clerkErr?.errors?.[0]?.longMessage ||
        clerkErr?.errors?.[0]?.message ||
        clerkErr?.longMessage ||
        clerkErr?.message ||
        'Authentication failed. Please try again.';
      setError(msg);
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
        <label className="field-label" htmlFor="auth-password">
          Password
        </label>
        <input
          id="auth-password"
          type="password"
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
          className="field-input"
          placeholder="Enter your password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (error) setError('');
          }}
          disabled={submitting}
        />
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
