import { useId } from 'react';
import { Bike, Bus, Car, Footprints, Plane, TrainFront } from 'lucide-react';
import type { TravelLegMode } from '../types/trip';

interface MapMarkers3DDefsProps {
  idPrefix?: string;
}

/**
 * Shared SVG gradients and filters for 2.5D/3D map pins and flags.
 */
export function MapMarkers3DDefs({ idPrefix = 'm3d' }: MapMarkers3DDefsProps) {
  return (
    <defs>
      {/* 3D Pin Body Gradients (top-left light source, deep bottom-right shading) */}
      <radialGradient id={`${idPrefix}-pin-start`} cx="35%" cy="28%" r="72%">
        <stop offset="0%" stopColor="#60A5FA" />
        <stop offset="48%" stopColor="#2563EB" />
        <stop offset="100%" stopColor="#1E3A8A" />
      </radialGradient>

      <radialGradient id={`${idPrefix}-pin-stop`} cx="35%" cy="28%" r="72%">
        <stop offset="0%" stopColor="#FBBF24" />
        <stop offset="50%" stopColor="#D97706" />
        <stop offset="100%" stopColor="#92400E" />
      </radialGradient>

      <radialGradient id={`${idPrefix}-pin-finish`} cx="35%" cy="28%" r="72%">
        <stop offset="0%" stopColor="#34D399" />
        <stop offset="50%" stopColor="#0D9488" />
        <stop offset="100%" stopColor="#115E59" />
      </radialGradient>

      {/* Metallic Brass Pole */}
      <linearGradient id={`${idPrefix}-pole-gold`} x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#92611A" />
        <stop offset="38%" stopColor="#FDE68A" />
        <stop offset="70%" stopColor="#D97706" />
        <stop offset="100%" stopColor="#78350F" />
      </linearGradient>

      {/* 3D Waving Start Flag (warm crimson/coral) */}
      <linearGradient id={`${idPrefix}-flag-start`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#FB7185" />
        <stop offset="45%" stopColor="#E11D48" />
        <stop offset="75%" stopColor="#9F1239" />
        <stop offset="100%" stopColor="#BE123C" />
      </linearGradient>

      {/* 3D Waving Finish Flag (emerald/teal) */}
      <linearGradient id={`${idPrefix}-flag-finish`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#5EEAD4" />
        <stop offset="45%" stopColor="#0D9488" />
        <stop offset="75%" stopColor="#115E59" />
        <stop offset="100%" stopColor="#14B8A6" />
      </linearGradient>

      {/* Soft 3D drop shadow */}
      <filter id={`${idPrefix}-shadow`} x="-40%" y="-40%" width="180%" height="180%">
        <feDropShadow dx="0" dy="3" stdDeviation="2.2" floodColor="#1C140E" floodOpacity="0.34" />
      </filter>

      {/* Golden 3D route glow */}
      <filter id={`${idPrefix}-route-glow`} x="-25%" y="-25%" width="150%" height="150%">
        <feGaussianBlur stdDeviation="2.8" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>

      {/* 3D Golden Route Gradient */}
      <linearGradient id={`${idPrefix}-route-gold`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#FFF0B3" />
        <stop offset="45%" stopColor="#F5B841" />
        <stop offset="100%" stopColor="#D97706" />
      </linearGradient>

      {/* 3D Transport Medallion Gradient */}
      <radialGradient id={`${idPrefix}-transport-bg`} cx="32%" cy="28%" r="72%">
        <stop offset="0%" stopColor="#FFFBEB" />
        <stop offset="55%" stopColor="#FDE68A" />
        <stop offset="100%" stopColor="#D97706" />
      </radialGradient>
    </defs>
  );
}

/**
 * Subtle 3D compass-rose medallion beneath a map waypoint, inspired by gilded relief maps.
 */
export function CompassHalo3D({
  x = 0,
  y = 0,
  scale = 1,
}: {
  x?: number;
  y?: number;
  scale?: number;
}) {
  return (
    <g transform={`translate(${x}, ${y}) scale(${scale})`} opacity="0.82" pointerEvents="none">
      <circle cx="0" cy="0" r="17" fill="rgba(245, 184, 65, 0.14)" />
      <circle
        cx="0"
        cy="0"
        r="14.5"
        fill="none"
        stroke="rgba(245, 184, 65, 0.65)"
        strokeWidth="1"
        strokeDasharray="2 3"
      />
      {/* 4 cardinal compass points */}
      <path
        d="M0 -18 L2.2 -4 L18 0 L2.2 4 L0 18 L-2.2 4 L-18 0 L-2.2 -4 Z"
        fill="rgba(253, 230, 138, 0.55)"
        stroke="rgba(146, 64, 14, 0.55)"
        strokeWidth="0.7"
      />
    </g>
  );
}

/**
 * 3D animated transport medallion placed at the midpoint of a route leg.
 * Only rendered when a TravelLegMode is explicitly set on the leg.
 */
export function TransportBadge3D({
  mode,
  x,
  y,
  idPrefix = 'm3d',
  scale = 1,
  onClick,
  ariaLabel,
}: {
  mode: TravelLegMode;
  x: number;
  y: number;
  idPrefix?: string;
  scale?: number;
  onClick?: () => void;
  ariaLabel?: string;
}) {
  const iconProps = {
    x: -7.5,
    y: -7.5,
    width: 15,
    height: 15,
    stroke: '#291C0E',
    strokeWidth: 2.2,
  };

  return (
    <g
      transform={`translate(${x}, ${y}) scale(${scale})`}
      pointerEvents={onClick ? 'auto' : 'none'}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={ariaLabel}
      style={onClick ? { cursor: 'pointer' } : undefined}
      onClick={
        onClick
          ? (e) => {
              e.stopPropagation();
              onClick();
            }
          : undefined
      }
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                onClick();
              }
            }
          : undefined
      }
    >
      <g className="transport-badge-3d">
        <ellipse cx="0" cy="13" rx="9" ry="3" fill="rgba(24, 14, 6, 0.34)" />
        <g filter={`url(#${idPrefix}-shadow)`}>
          <circle
            cx="0"
            cy="0"
            r="13.5"
            fill={`url(#${idPrefix}-transport-bg)`}
            stroke="#FFFFFF"
            strokeWidth="1.6"
          />
          <circle
            cx="0"
            cy="0"
            r="12"
            fill="none"
            stroke="rgba(146, 64, 14, 0.32)"
            strokeWidth="0.8"
          />
          <ellipse
            cx="-4"
            cy="-5.5"
            rx="4.2"
            ry="2.2"
            transform="rotate(-25 -4 -5.5)"
            fill="rgba(255, 255, 255, 0.55)"
          />
        </g>
        {mode === 'car' && <Car {...iconProps} />}
        {mode === 'bus' && <Bus {...iconProps} />}
        {mode === 'train' && <TrainFront {...iconProps} />}
        {mode === 'plane' && <Plane {...iconProps} />}
        {mode === 'two-wheeler' && <Bike {...iconProps} />}
        {mode === 'walking' && <Footprints {...iconProps} />}
      </g>
    </g>
  );
}

interface Flag3DProps {
  variant: 'start' | 'finish';
  idPrefix?: string;
  x?: number;
  y?: number;
  scale?: number;
}

/**
 * 2.5D/3D Flag with metallic pole, specular finial, waving shaded cloth, and base shadow.
 * Anchored at pole base (0, 0) for crisp alignment with pins and route endpoints.
 */
export function Flag3D({
  variant,
  idPrefix = 'm3d',
  x = 0,
  y = 0,
  scale = 1,
}: Flag3DProps) {
  const uid = useId().replace(/:/g, '');
  const flagGrad = variant === 'start' ? `url(#${idPrefix}-flag-start)` : `url(#${idPrefix}-flag-finish)`;
  const poleGrad = `url(#${idPrefix}-pole-gold)`;

  return (
    <g transform={`translate(${x}, ${y}) scale(${scale})`} filter={`url(#${idPrefix}-shadow)`}>
      {/* Ground pedestal shadow */}
      <ellipse cx="0" cy="0" rx="5.5" ry="2.1" fill="rgba(28, 20, 14, 0.34)" />
      {/* 3D Pole */}
      <rect x="-1.4" y="-32" width="2.8" height="32" rx="1.4" fill={poleGrad} />
      {/* Pole base ring */}
      <ellipse cx="0" cy="-0.4" rx="2.8" ry="1.1" fill="#B45309" />
      {/* 3D Finial sphere */}
      <circle cx="0" cy="-33.5" r="3" fill="#F59E0B" stroke="#78350F" strokeWidth="0.6" />
      <circle cx="-0.9" cy="-34.4" r="1" fill="#FEF3C7" opacity="0.9" />

      {/* 3D Waving Cloth */}
      {variant === 'start' ? (
        <g>
          <path
            d="M 1.2 -31.5 C 8 -34, 15 -28.5, 23 -31 L 20.5 -24.5 L 23.5 -19 C 15 -16.5, 8 -22, 1.2 -19.5 Z"
            fill={flagGrad}
            stroke="rgba(255,255,255,0.65)"
            strokeWidth="0.7"
          />
          {/* Subtle 3D cloth fold highlight */}
          <path
            d="M 2.2 -30 C 7 -31.5, 11.5 -28.5, 16 -29.2 L 15 -20.5 C 11 -21.2, 6.5 -18.5, 2.2 -20 Z"
            fill="rgba(255, 255, 255, 0.16)"
          />
          {/* Play/Start triangle emblem */}
          <path d="M 8 -28 L 14 -25 L 8 -22 Z" fill="#FFFFFF" opacity="0.92" />
        </g>
      ) : (
        <g>
          <path
            d="M 1.2 -31.5 C 8 -34, 15 -28.5, 24 -31 C 22 -27, 22 -23, 24 -19 C 15 -16.5, 8 -22, 1.2 -19.5 Z"
            fill={flagGrad}
            stroke="rgba(255,255,255,0.7)"
            strokeWidth="0.7"
          />
          {/* 3D cloth fold shadow */}
          <path
            d="M 10 -31.2 C 13 -30, 15.5 -29.2, 18 -29.8 L 18 -18.2 C 15.5 -17.6, 13 -18.4, 10 -19.6 Z"
            fill="rgba(0, 0, 0, 0.16)"
          />
          {/* Checkered 2x2 finish accent */}
          <g transform={`translate(5, -28.5)`} opacity="0.92" clipPath={`url(#${uid}-chk)`}>
            <clipPath id={`${uid}-chk`}>
              <rect x="0" y="0" width="8" height="6" rx="1" />
            </clipPath>
            <rect x="0" y="0" width="4" height="3" fill="#FFFFFF" />
            <rect x="4" y="3" width="4" height="3" fill="#FFFFFF" />
            <rect x="4" y="0" width="4" height="3" fill="#0F172A" />
            <rect x="0" y="3" width="4" height="3" fill="#0F172A" />
          </g>
        </g>
      )}
    </g>
  );
}

interface Pin3DProps {
  role: 'Start' | 'Stop' | 'Finish';
  stopNumber?: number;
  idPrefix?: string;
  isSelected?: boolean;
  isHighlighted?: boolean;
  scale?: number;
}

/**
 * 3D Teardrop Map Pin with specular gloss, rim lighting, recessed badge, and ground shadow.
 * Tip is anchored at (0, 4.5) so it aligns with route path coordinates.
 */
export function Pin3D({
  role,
  stopNumber,
  idPrefix = 'm3d',
  isSelected = false,
  isHighlighted = false,
  scale = 1,
}: Pin3DProps) {
  const fill =
    role === 'Start'
      ? `url(#${idPrefix}-pin-start)`
      : role === 'Finish'
        ? `url(#${idPrefix}-pin-finish)`
        : `url(#${idPrefix}-pin-stop)`;

  const glowColor =
    role === 'Start' ? '#2563EB' : role === 'Finish' ? '#0D9488' : '#D97706';

  return (
    <g transform={`scale(${scale})`}>
      {(isSelected || isHighlighted) && (
        <circle cx="0" cy="-10" r="18" fill={glowColor} opacity="0.26" />
      )}

      {/* Ground contact shadow */}
      <ellipse cx="0" cy="4.8" rx="7.5" ry="2.5" fill="rgba(24, 16, 10, 0.34)" />

      {/* 3D Pin Body */}
      <g filter={`url(#${idPrefix}-shadow)`}>
        <path
          d="M0 -24 C-7.2 -24 -12.8 -18.4 -12.8 -11.2 C-12.8 -2.6 0 4.5 0 4.5 C0 4.5 12.8 -2.6 12.8 -11.2 C12.8 -18.4 7.2 -24 0 -24 Z"
          fill={fill}
          stroke="rgba(255, 255, 255, 0.9)"
          strokeWidth="1.5"
        />
        {/* Glossy top-left specular arc */}
        <ellipse
          cx="-4.2"
          cy="-15.8"
          rx="3.4"
          ry="2"
          transform="rotate(-28 -4.2 -15.8)"
          fill="rgba(255, 255, 255, 0.45)"
        />
      </g>

      {/* Recessed center medallion / stop number */}
      {role === 'Stop' && stopNumber !== undefined ? (
        <>
          <circle cx="0" cy="-11.5" r="5.6" fill="rgba(255,255,255,0.22)" />
          <text
            x="0"
            y="-8"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="10.2"
            fontWeight="800"
            fontFamily="Inter, sans-serif"
          >
            {stopNumber}
          </text>
        </>
      ) : (
        <>
          <circle cx="0" cy="-11.5" r="4.6" fill="#FFFFFF" />
          <circle cx="0" cy="-11.5" r="2.1" fill={glowColor} opacity="0.85" />
        </>
      )}
    </g>
  );
}
