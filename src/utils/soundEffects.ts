const SOUND_STORAGE_KEY = 'tripsplit.v1.sound_effects';
const SOUND_VOLUME_KEY = 'tripsplit.v1.sound_volume';

export type SoundEvent =
  | 'tap_primary'
  | 'tap_soft'
  | 'nav_home'
  | 'nav_journey'
  | 'nav_spending'
  | 'nav_tools'
  | 'nav_crew'
  | 'sheet_open'
  | 'sheet_close'
  | 'page_open'
  | 'expense_saved'
  | 'settlement_recorded'
  | 'settlement_completed'
  | 'destination_added'
  | 'destination_car'
  | 'destination_train'
  | 'destination_flight'
  | 'destination_walk'
  | 'bulletin_published'
  | 'theme_changed'
  | 'todo_completed'
  | 'todo_added'
  | 'copy_confirmed';

interface SoundSpec {
  url: string;
  gain: number;
  cooldownMs: number;
}

export const SOUND_EVENT_MAP: Record<SoundEvent, SoundSpec> = {
  tap_primary: { url: '/sounds/tap-paper.wav', gain: 0.72, cooldownMs: 45 },
  tap_soft: { url: '/sounds/tap-soft.wav', gain: 0.60, cooldownMs: 45 },
  nav_home: { url: '/sounds/nav-home.wav', gain: 0.85, cooldownMs: 80 },
  nav_journey: { url: '/sounds/nav-journey.wav', gain: 0.85, cooldownMs: 80 },
  nav_spending: { url: '/sounds/nav-spending.wav', gain: 0.85, cooldownMs: 80 },
  nav_tools: { url: '/sounds/nav-tools.wav', gain: 0.85, cooldownMs: 80 },
  nav_crew: { url: '/sounds/nav-home.wav', gain: 0.82, cooldownMs: 80 },
  sheet_open: { url: '/sounds/sheet-slide.wav', gain: 0.72, cooldownMs: 110 },
  sheet_close: { url: '/sounds/sheet-slide.wav', gain: 0.62, cooldownMs: 110 },
  page_open: { url: '/sounds/page-open.wav', gain: 0.78, cooldownMs: 110 },
  expense_saved: { url: '/sounds/expense-saved.wav', gain: 0.95, cooldownMs: 140 },
  settlement_recorded: { url: '/sounds/settlement-recorded.wav', gain: 0.90, cooldownMs: 140 },
  settlement_completed: { url: '/sounds/settlement-completed.wav', gain: 1.0, cooldownMs: 160 },
  destination_added: { url: '/sounds/dest-pin.wav', gain: 0.90, cooldownMs: 140 },
  destination_car: { url: '/sounds/transport-car.wav', gain: 0.88, cooldownMs: 140 },
  destination_train: { url: '/sounds/transport-train.wav', gain: 0.90, cooldownMs: 140 },
  destination_flight: { url: '/sounds/transport-flight.wav', gain: 0.88, cooldownMs: 140 },
  destination_walk: { url: '/sounds/transport-walk.wav', gain: 0.88, cooldownMs: 140 },
  bulletin_published: { url: '/sounds/bulletin-pin.wav', gain: 0.92, cooldownMs: 140 },
  theme_changed: { url: '/sounds/theme-swatch.wav', gain: 0.85, cooldownMs: 110 },
  todo_completed: { url: '/sounds/todo-check.wav', gain: 0.88, cooldownMs: 90 },
  todo_added: { url: '/sounds/todo-add.wav', gain: 0.80, cooldownMs: 90 },
  copy_confirmed: { url: '/sounds/copy-confirm.wav', gain: 0.82, cooldownMs: 120 },
};

let sharedAudioCtx: AudioContext | null = null;
const bufferCache = new Map<string, AudioBuffer>();
const pendingLoads = new Map<string, Promise<AudioBuffer | null>>();
const lastEventAt = new Map<string, number>();
let lastAnySoundAt = 0;
let suppressClickUntil = 0;
let activeOneShotCount = 0;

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

export function getSoundVolume(): number {
  try {
    const raw = window.localStorage.getItem(SOUND_VOLUME_KEY);
    if (raw === null) return 0.78;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return 0.78;
    return Math.max(0, Math.min(1, parsed));
  } catch {
    return 0.78;
  }
}

export function setSoundVolume(volume: number): void {
  try {
    const clamped = Math.max(0, Math.min(1, volume));
    window.localStorage.setItem(SOUND_VOLUME_KEY, String(clamped));
  } catch {
    // Ignore storage errors
  }
}

export function suppressNextClickSound(durationMs = 120): void {
  suppressClickUntil = Math.max(suppressClickUntil, Date.now() + durationMs);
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

async function loadSoundBuffer(url: string): Promise<AudioBuffer | null> {
  const cached = bufferCache.get(url);
  if (cached) return cached;

  const existing = pendingLoads.get(url);
  if (existing) return existing;

  const task = (async () => {
    try {
      const ctx = getAudioContext();
      if (!ctx) return null;
      const res = await fetch(url);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr);
      bufferCache.set(url, decoded);
      return decoded;
    } catch {
      return null;
    } finally {
      pendingLoads.delete(url);
    }
  })();

  pendingLoads.set(url, task);
  return task;
}

export function preloadSoundAssets(): void {
  const uniqueUrls = new Set(Object.values(SOUND_EVENT_MAP).map((s) => s.url));
  for (const url of uniqueUrls) {
    void loadSoundBuffer(url);
  }
}

function playFallbackSynth(event: SoundEvent, volume: number): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const isNav = event.startsWith('nav_') || event === 'page_open';
    const isMoney = event === 'expense_saved' || event === 'settlement_completed';

    osc.type = isNav ? 'triangle' : 'sine';
    const startFreq = isMoney ? 988 : isNav ? 360 : 380;
    const endFreq = isMoney ? 1318 : isNav ? 480 : 170;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.055);

    const g = Math.max(0.005, 0.055 * volume);
    gain.gain.setValueAtTime(g, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.065);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  } catch {
    // Never block UI
  }
}

function playDecodedBuffer(buffer: AudioBuffer, gainLevel: number): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (activeOneShotCount >= 3) return;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.001, Math.min(1, gainLevel)), ctx.currentTime);

    src.connect(gain);
    gain.connect(ctx.destination);
    activeOneShotCount += 1;
    src.onended = () => {
      activeOneShotCount = Math.max(0, activeOneShotCount - 1);
    };
    src.start(ctx.currentTime);
  } catch {
    // Never block UI
  }
}

/**
 * Plays a named app sound cue, respecting mute state, master volume,
 * per-event cooldowns, and polyphony limits.
 */
export function playSoundEvent(event: SoundEvent): void {
  if (!getSoundEffectsEnabled()) return;
  const vol = getSoundVolume();
  if (vol <= 0.005) return;

  const spec = SOUND_EVENT_MAP[event];
  const nowMs = Date.now();
  const lastForEvent = lastEventAt.get(event) ?? 0;
  if (nowMs - lastForEvent < spec.cooldownMs) return;
  if (nowMs - lastAnySoundAt < 35) return;

  lastEventAt.set(event, nowMs);
  lastAnySoundAt = nowMs;

  const cached = bufferCache.get(spec.url);
  if (cached) {
    playDecodedBuffer(cached, spec.gain * vol);
    return;
  }

  playFallbackSynth(event, vol);
  void loadSoundBuffer(spec.url);
}

/**
 * Plays a specific clip URL for the local Sound Audition page at app volume.
 */
export async function playAuditionClip(url: string, gainMultiplier = 0.9): Promise<void> {
  const vol = Math.max(0.1, getSoundVolume());
  const buffer = bufferCache.get(url) ?? (await loadSoundBuffer(url));
  if (buffer) {
    playDecodedBuffer(buffer, gainMultiplier * vol);
  }
}

/**
 * Helper to map travel mode strings to their destination sound event.
 */
export function playDestinationSavedSound(mode?: string): void {
  switch (mode) {
    case 'car':
      playSoundEvent('destination_car');
      break;
    case 'train':
      playSoundEvent('destination_train');
      break;
    case 'flight':
      playSoundEvent('destination_flight');
      break;
    case 'walk':
      playSoundEvent('destination_walk');
      break;
    default:
      playSoundEvent('destination_added');
      break;
  }
}

// Backwards-compatible convenience wrappers
export function playPopSound(): void {
  playSoundEvent('tap_primary');
}

export function playNavPopSound(): void {
  playSoundEvent('nav_home');
}

export function playMoneySound(): void {
  playSoundEvent('expense_saved');
}

/**
 * Installs a single delegated listener so every enabled button activation
 * plays one intentional cue without delaying actions.
 */
export function installButtonPopListener(): () => void {
  let preloaded = false;

  function handleClick(e: MouseEvent) {
    if (!e.isTrusted) return;
    if (!preloaded) {
      preloaded = true;
      preloadSoundAssets();
    }
    if (Date.now() < suppressClickUntil) return;

    const target = e.target as Element | null;
    const btn = target?.closest('button, [role="button"]');
    if (!btn) return;
    if ((btn as HTMLButtonElement).disabled) return;
    if (btn.getAttribute('aria-disabled') === 'true') return;

    const mode = btn.getAttribute('data-sound');
    if (mode === 'none') return;

    const explicitEvent = btn.getAttribute('data-sound-event') as SoundEvent | null;
    if (explicitEvent && explicitEvent in SOUND_EVENT_MAP) {
      playSoundEvent(explicitEvent);
      return;
    }

    if (mode === 'nav') {
      playSoundEvent('nav_home');
      return;
    }
    if (mode === 'soft') {
      playSoundEvent('tap_soft');
      return;
    }

    playSoundEvent('tap_primary');
  }

  document.addEventListener('click', handleClick, true);
  return () => {
    document.removeEventListener('click', handleClick, true);
  };
}

let activeStretchNodes: {
  osc1: OscillatorNode;
  osc2: OscillatorNode;
  filter: BiquadFilterNode;
  gain: GainNode;
} | null = null;

/**
 * Starts a continuous elastic stretching sound while the user pulls a route path.
 */
export function startStretchSound(): void {
  if (!getSoundEffectsEnabled()) return;
  stopStretchSound();
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(145, now);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(218, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.036 * getSoundVolume(), now + 0.05);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc1.start(now);
    osc2.start(now);

    activeStretchNodes = { osc1, osc2, filter, gain };
  } catch {
    // Ignore audio failures
  }
}

export function updateStretchSound(stretchPx: number): void {
  if (!activeStretchNodes || !getSoundEffectsEnabled()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const norm = Math.max(0, Math.min(1, stretchPx / 260));
    const baseFreq = 145 + norm * 255;
    activeStretchNodes.osc1.frequency.setTargetAtTime(baseFreq, now, 0.03);
    activeStretchNodes.osc2.frequency.setTargetAtTime(baseFreq * 1.48, now, 0.03);
    activeStretchNodes.filter.frequency.setTargetAtTime(420 + norm * 900, now, 0.03);
    activeStretchNodes.gain.gain.setTargetAtTime((0.025 + norm * 0.032) * getSoundVolume(), now, 0.04);
  } catch {
    // Ignore
  }
}

export function stopStretchSound(): void {
  if (!activeStretchNodes) return;
  try {
    const ctx = getAudioContext();
    const nodes = activeStretchNodes;
    activeStretchNodes = null;
    if (ctx) {
      const now = ctx.currentTime;
      nodes.gain.gain.setTargetAtTime(0.0001, now, 0.02);
      nodes.osc1.stop(now + 0.08);
      nodes.osc2.stop(now + 0.08);
    } else {
      nodes.osc1.stop();
      nodes.osc2.stop();
    }
  } catch {
    activeStretchNodes = null;
  }
}

export function playReleaseRelaxSound(durationMs = 520, startStretchPx = 120): void {
  stopStretchSound();
  if (!getSoundEffectsEnabled()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const dur = Math.max(0.25, Math.min(1.1, durationMs / 1000));
    const norm = Math.max(0.15, Math.min(1, startStretchPx / 240));
    const startFreq = 180 + norm * 220;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(startFreq, now);
    osc1.frequency.exponentialRampToValueAtTime(110, now + dur);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(startFreq * 1.35, now);
    osc2.frequency.exponentialRampToValueAtTime(82, now + dur);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(980, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + dur);

    gain.gain.setValueAtTime(0.048 * getSoundVolume(), now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + dur + 0.02);
    osc2.stop(now + dur + 0.02);
  } catch {
    // Ignore
  }
}
