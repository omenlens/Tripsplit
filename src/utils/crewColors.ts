import type { ThemeMode } from '../types/trip';

const LIGHT_CREW_ACCENT = ['#AC431F', '#4A6741', '#B7791F', '#6B46C1', '#214C87'];
const LIGHT_CREW_BG = ['#F2C6B4', '#DDE6CE', '#F3D89C', '#DED4ED', '#CEE3E8'];

const DARK_CREW_ACCENT = ['#E9AD74', '#86EFAC', '#FCD34D', '#D8B4FE', '#7DD3FC'];
const DARK_CREW_BG = ['#4A2E25', '#274234', '#4B3A21', '#3E294A', '#213B4B'];

function isDarkTheme(theme: ThemeMode): boolean {
  return theme === 'espresso' || theme === 'banaras' || theme === 'coorg';
}

export function getCrewIdentityColor(colorIndex: number, theme: ThemeMode): string {
  const slot = ((colorIndex % 5) + 5) % 5;
  return isDarkTheme(theme) ? DARK_CREW_ACCENT[slot] : LIGHT_CREW_ACCENT[slot];
}

export function getCrewBarBg(colorIndex: number, theme: ThemeMode): string {
  const slot = ((colorIndex % 5) + 5) % 5;
  return isDarkTheme(theme) ? DARK_CREW_BG[slot] : LIGHT_CREW_BG[slot];
}
