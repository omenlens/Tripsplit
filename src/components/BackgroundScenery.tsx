import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { BG_VIDEO_CHANGE_EVENT, getBackgroundVideoEnabled } from '../utils/backgroundPref';

interface BackgroundSceneryProps {
  variant: 'empty' | 'header' | 'full';
  showPauseControl?: boolean;
}

export function BackgroundScenery({
  variant,
  showPauseControl = true,
}: BackgroundSceneryProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [bgVideoEnabled, setBgVideoEnabled] = useState(() => getBackgroundVideoEnabled());
  const [isPaused, setIsPaused] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const onBgChange = () => setBgVideoEnabled(getBackgroundVideoEnabled());
    window.addEventListener(BG_VIDEO_CHANGE_EVENT, onBgChange);
    return () => window.removeEventListener(BG_VIDEO_CHANGE_EVENT, onBgChange);
  }, []);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (!bgVideoEnabled || isPaused || prefersReducedMotion) {
      vid.pause();
    } else {
      vid.play().catch(() => {
        // Autoplay might be restricted; fallback poster remains visible
      });
    }
  }, [bgVideoEnabled, isPaused, prefersReducedMotion]);

  if (!bgVideoEnabled) {
    return <div className="scenery-layer scenery-layer--plain" aria-hidden="true" />;
  }

  const layerClass =
    variant === 'empty'
      ? 'scenery-layer scenery-layer--empty'
      : variant === 'full'
        ? 'scenery-layer scenery-layer--full'
        : 'scenery-layer scenery-layer--header';

  return (
    <>
      <div className={layerClass} aria-hidden="true">
        {!videoFailed && !prefersReducedMotion ? (
          <video
            ref={videoRef}
            className="scenery-video scenery-video--active"
            src="/scenes/paper-journeys-calm.mp4"
            poster="/scenes/taj-mahal.svg"
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            onError={() => setVideoFailed(true)}
          />
        ) : (
          <div
            className="scenery-slide scenery-slide--active"
            style={{ backgroundImage: 'url("/scenes/taj-mahal.svg")' }}
          />
        )}
      </div>

      {showPauseControl && !prefersReducedMotion && (
        <button
          type="button"
          className={`scenery-pause-btn ${
            variant === 'empty' ? 'scenery-pause-btn--empty' : 'scenery-pause-btn--header'
          }`}
          onClick={() => setIsPaused((p) => !p)}
          aria-label={isPaused ? 'Play background video' : 'Pause background video'}
          title={isPaused ? 'Play background' : 'Pause background'}
        >
          {isPaused ? <Play size={14} fill="currentColor" /> : <Pause size={14} fill="currentColor" />}
        </button>
      )}
    </>
  );
}
