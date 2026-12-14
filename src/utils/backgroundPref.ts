const BG_VIDEO_STORAGE_KEY = 'tripsplit.v1.background_video';
export const BG_VIDEO_CHANGE_EVENT = 'tripsplit:background-video-change';

export function getBackgroundVideoEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(BG_VIDEO_STORAGE_KEY);
    if (raw === null) return true;
    return raw === '1' || raw === 'true';
  } catch {
    return true;
  }
}

export function setBackgroundVideoEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(BG_VIDEO_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
  try {
    window.dispatchEvent(new CustomEvent(BG_VIDEO_CHANGE_EVENT, { detail: enabled }));
  } catch {
    // Ignore event dispatch errors
  }
}
