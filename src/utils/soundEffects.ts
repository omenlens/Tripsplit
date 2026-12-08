const SOUND_STORAGE_KEY = 'tripsplit.v1.sound_effects';

let sharedAudioCtx: AudioContext | null = null;
let lastPopAt = 0;

export function getSoundEffectsEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(SOUND_STORAGE_KEY);
    if (raw === null) return true;
    return raw === '1' || raw === 'true';
  } catch {
    return true;
  }
}

export function setSoundEffectsEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

export function playPopSound(): void {
  if (!getSoundEffectsEnabled()) return;

  const nowMs = Date.now();
  if (nowMs - lastPopAt < 45) return;
  lastPopAt = nowMs;

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }

    const now = sharedAudioCtx.currentTime;
    const osc = sharedAudioCtx.createOscillator();
    const gain = sharedAudioCtx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(170, now + 0.045);

    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(sharedAudioCtx.destination);

    osc.start(now);
    osc.stop(now + 0.055);
  } catch {
    // Never block or throw from audio synthesis
  }
}

/**
 * Installs a single delegated listener so every enabled button activation
 * (pointer tap or keyboard Enter/Space) plays one subtle pop sound without
 * delaying the button's action.
 */
export function installButtonPopListener(): () => void {
  function handleClick(e: MouseEvent) {
    if (!e.isTrusted) return;
    const target = e.target as Element | null;
    const btn = target?.closest('button, [role="button"]');
    if (!btn) return;
    if ((btn as HTMLButtonElement).disabled) return;
    if (btn.getAttribute('aria-disabled') === 'true') return;
    playPopSound();
  }

  document.addEventListener('click', handleClick, true);
  return () => {
    document.removeEventListener('click', handleClick, true);
  };
}
