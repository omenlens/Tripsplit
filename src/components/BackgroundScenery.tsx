import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';

interface BackgroundSceneryProps {
  variant: 'empty' | 'header' | 'full';
  showPauseControl?: boolean;
}

// The 13 travel clips in paper-journeys-loop.mp4 sit at 3-second intervals.
// We play only the clean middle window (offset +0.35s to +2.05s at slow 0.45x rate ≈ 3.8s–4s)
// and smoothly cross-dissolve between two <video> layers so the harsh paper-tear wipes never appear.
const CLIP_COUNT = 13;
const CLIP_STRIDE_SEC = 3;
const CLIP_CLEAN_START_OFFSET = 0.35;
const CLIP_DURATION_MS = 4000;
const PLAYBACK_RATE = 0.45;

export function BackgroundScenery({
  variant,
  showPauseControl = true,
}: BackgroundSceneryProps) {
  const videoARef = useRef<HTMLVideoElement>(null);
  const videoBRef = useRef<HTMLVideoElement>(null);
  const [activeLayer, setActiveLayer] = useState<'a' | 'b'>('a');
  const activeLayerRef = useRef<'a' | 'b'>('a');
  const clipIndexRef = useRef(0);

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

  // Initialize first clip on Layer A and pre-cue second clip on Layer B
  useEffect(() => {
    if (videoFailed || prefersReducedMotion) return;
    const vidA = videoARef.current;
    const vidB = videoBRef.current;
    if (!vidA || !vidB) return;

    const initLayer = (vid: HTMLVideoElement, clipIdx: number, shouldPlay: boolean) => {
      vid.playbackRate = PLAYBACK_RATE;
      vid.currentTime = clipIdx * CLIP_STRIDE_SEC + CLIP_CLEAN_START_OFFSET;
      if (shouldPlay && !isPaused) {
        vid.play().catch(() => {});
      } else {
        vid.pause();
      }
    };

    if (vidA.readyState >= 1) {
      initLayer(vidA, 0, true);
    } else {
      const onLoadedA = () => initLayer(vidA, 0, true);
      vidA.addEventListener('loadedmetadata', onLoadedA, { once: true });
    }

    if (vidB.readyState >= 1) {
      initLayer(vidB, 1, false);
    } else {
      const onLoadedB = () => initLayer(vidB, 1, false);
      vidB.addEventListener('loadedmetadata', onLoadedB, { once: true });
    }
  }, [videoFailed, prefersReducedMotion]);

  // Pause / resume active layer
  useEffect(() => {
    const activeVid = activeLayer === 'a' ? videoARef.current : videoBRef.current;
    if (!activeVid) return;
    if (isPaused || prefersReducedMotion) {
      activeVid.pause();
    } else {
      activeVid.playbackRate = PLAYBACK_RATE;
      activeVid.play().catch(() => {});
    }
  }, [isPaused, prefersReducedMotion, activeLayer]);

  // Smooth 4-second cross-dissolve cycle between clips
  useEffect(() => {
    if (videoFailed || prefersReducedMotion || isPaused) return;

    const timer = window.setInterval(() => {
      const nextClipIdx = (clipIndexRef.current + 1) % CLIP_COUNT;
      clipIndexRef.current = nextClipIdx;

      const curLayer = activeLayerRef.current;
      const nextLayer: 'a' | 'b' = curLayer === 'a' ? 'b' : 'a';
      const incomingVid = nextLayer === 'a' ? videoARef.current : videoBRef.current;
      const outgoingVid = curLayer === 'a' ? videoARef.current : videoBRef.current;

      if (!incomingVid || !outgoingVid) return;

      const targetTime = nextClipIdx * CLIP_STRIDE_SEC + CLIP_CLEAN_START_OFFSET;
      const startCrossfade = () => {
        incomingVid.playbackRate = PLAYBACK_RATE;
        incomingVid.play().catch(() => {});
        activeLayerRef.current = nextLayer;
        setActiveLayer(nextLayer);
        // Pause outgoing layer after the 1.2s CSS opacity dissolve finishes
        window.setTimeout(() => {
          if (activeLayerRef.current !== curLayer) {
            outgoingVid.pause();
          }
        }, 1250);
      };

      if (Math.abs(incomingVid.currentTime - targetTime) < 0.15) {
        startCrossfade();
      } else {
        const onSeeked = () => startCrossfade();
        incomingVid.addEventListener('seeked', onSeeked, { once: true });
        incomingVid.currentTime = targetTime;
      }
    }, CLIP_DURATION_MS);

    return () => window.clearInterval(timer);
  }, [videoFailed, prefersReducedMotion, isPaused]);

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
          <>
            <video
              ref={videoARef}
              className={`scenery-video ${
                activeLayer === 'a' ? 'scenery-video--active' : 'scenery-video--inactive'
              } ${isPaused ? 'scenery-slide--paused' : ''}`}
              src="/scenes/paper-journeys-loop.mp4"
              poster="/scenes/taj-mahal.svg"
              muted
              playsInline
              preload="auto"
              onError={() => setVideoFailed(true)}
            />
            <video
              ref={videoBRef}
              className={`scenery-video ${
                activeLayer === 'b' ? 'scenery-video--active' : 'scenery-video--inactive'
              } ${isPaused ? 'scenery-slide--paused' : ''}`}
              src="/scenes/paper-journeys-loop.mp4"
              poster="/scenes/taj-mahal.svg"
              muted
              playsInline
              preload="auto"
              onError={() => setVideoFailed(true)}
            />
          </>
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
