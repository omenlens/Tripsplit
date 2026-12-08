const SOUND_STORAGE_KEY = 'tripsplit.v1.sound_effects';

let sharedAudioCtx: AudioContext | null = null;
let lastSoundAt = 0;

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

function getAudioContext(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function canPlaySound(): boolean {
  if (!getSoundEffectsEnabled()) return false;
  const nowMs = Date.now();
  if (nowMs - lastSoundAt < 45) return false;
  lastSoundAt = nowMs;
  return true;
}

/**
 * Regular button pop (~20% louder than initial subtle click, still soft on mobile).
 */
export function playPopSound(): void {
  if (!canPlaySound()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(175, now + 0.048);

    gain.gain.setValueAtTime(0.068, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.052);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.055);
  } catch {
    // Never block or throw
  }
}

/**
 * Fuller, warmer navigation pop for the 6 main trip buttons
 * (Bulletin, To-do, Crew, Spending, Journey, Settlement).
 */
export function playNavPopSound(): void {
  if (!canPlaySound()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(320, now);
    osc1.frequency.exponentialRampToValueAtTime(460, now + 0.065);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(240, now);
    osc2.frequency.exponentialRampToValueAtTime(340, now + 0.065);

    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(ctx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.08);
    osc2.stop(now + 0.08);
  } catch {
    // Never block or throw
  }
}

/**
 * Short coin-drop / cash-register chime played after a money save succeeds
 * (expense added/edited, settlement payment recorded or confirmed).
 */
export function playMoneySound(): void {
  if (!canPlaySound()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [
      { freq: 987.77, start: 0, dur: 0.065 },
      { freq: 1318.51, start: 0.055, dur: 0.11 },
    ];

    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.start);

      gain.gain.setValueAtTime(0.001, now + n.start);
      gain.gain.linearRampToValueAtTime(0.065, now + n.start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.start + n.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.dur + 0.01);
    }
  } catch {
    // Never block or throw
  }
}

/**
 * Installs a single delegated listener so every enabled button activation
 * (pointer tap or keyboard Enter/Space) plays one sound without delaying actions.
 */
export function installButtonPopListener(): () => void {
  function handleClick(e: MouseEvent) {
    if (!e.isTrusted) return;
    const target = e.target as Element | null;
    const btn = target?.closest('button, [role="button"]');
    if (!btn) return;
    if ((btn as HTMLButtonElement).disabled) return;
    if (btn.getAttribute('aria-disabled') === 'true') return;

    const mode = btn.getAttribute('data-sound');
    if (mode === 'none') return;
    if (mode === 'nav') {
      playNavPopSound();
      return;
    }
    playPopSound();
  }

  document.addEventListener('click', handleClick, true);
  return () => {
    document.removeEventListener('click', handleClick, true);
  };
}
