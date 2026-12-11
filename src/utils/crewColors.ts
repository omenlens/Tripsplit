import type { ThemeMode } from '../types/trip';

// Richer contrast colors for Crew identities across light & aesthetic themes
const LIGHT_CREW_ACCENT = ['#b84a39', '#4a6741', '#b7791f', '#6b46c1', '#2b6cb0'];
const LIGHT_CREW_BG = ['#f2c6b4', '#dde6ce', '#f3d89c', '#ded4ed', '#cee3e8'];

export function getCrewIdentityColor(colorIndex: number, _theme: ThemeMode): string {
  const slot = ((colorIndex % 5) + 5) % 5;
  return LIGHT_CREW_ACCENT[slot];
}

export function getCrewBarBg(colorIndex: number, _theme: ThemeMode): string {
  const slot = ((colorIndex % 5) + 5) % 5;
  return LIGHT_CREW_BG[slot];
}
