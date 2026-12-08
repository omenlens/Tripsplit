import type { ThemeMode } from '../types/trip';

const LIGHT_CREW_BG = ['#F2C6B4', '#DDE6CE', '#F3D89C', '#DED4ED', '#CEE3E8'];
const LIGHT_CREW_ACCENT = ['#C95B3C', '#536345', '#C48B1C', '#7B59B6', '#3A8CA3'];

const DARK_CREW_BG = ['#482033', '#263A32', '#46331D', '#362642', '#203742'];
const DARK_CREW_ACCENT = ['#E06B92', '#68B894', '#E0A858', '#B58BE0', '#64B2D1'];

export function getCrewIdentityColor(colorIndex: number, theme: ThemeMode): string {
  const slot = ((colorIndex % 5) + 5) % 5;
  return theme === 'dark' ? DARK_CREW_ACCENT[slot] : LIGHT_CREW_ACCENT[slot];
}

export function getCrewBarBg(colorIndex: number, theme: ThemeMode): string {
  const slot = ((colorIndex % 5) + 5) % 5;
  return theme === 'dark' ? DARK_CREW_BG[slot] : LIGHT_CREW_BG[slot];
}
