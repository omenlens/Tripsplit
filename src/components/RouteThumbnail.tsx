import type { RouteIllustrationTheme } from '../types/trip';

interface RouteThumbnailProps {
  startLocation: string;
  endLocation: string;
  theme: RouteIllustrationTheme;
}

function ThemeBackdrop({ theme }: { theme: RouteIllustrationTheme }) {
  switch (theme) {
    case 'palace':
      return (
        <g opacity="0.72">
          <path
            d="M42 36 Q68 20 112 24 Q146 28 164 52 Q156 80 120 88 Q74 92 48 68 Z"
            fill="#E7D8C5"
          />
          {/* Minimalist palace silhouette */}
          <rect x="64" y="66" width="38" height="16" fill="#CBB59D" />
          <path d="M73 66 Q83 52 93 66 Z" fill="#CBB59D" />
          <rect x="68" y="58" width="4" height="8" fill="#CBB59D" />
          <rect x="94" y="58" width="4" height="8" fill="#CBB59D" />
        </g>
      );
    case 'coast':
      return (
        <g opacity="0.75">
          <path
            d="M48 24 Q96 18 148 34 Q166 56 152 84 Q108 94 64 76 Z"
            fill="#E2E5D6"
          />
          {/* Palm & waves */}
          <path d="M40 82 Q58 76 76 82" stroke="#99A88C" strokeWidth="1.5" fill="none" />
          <path d="M52 76 L56 54" stroke="#6E7C5E" strokeWidth="2" strokeLinecap="round" />
          <path d="M56 54 Q46 50 42 56 M56 54 Q66 50 70 56 M56 54 Q52 45 60 44" stroke="#536345" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </g>
      );
    case 'backwaters':
      return (
        <g opacity="0.75">
          <path
            d="M52 22 Q112 20 156 42 Q158 78 122 92 Q78 88 58 64 Z"
            fill="#E4E7D8"
          />
          <path d="M40 72 L44 52" stroke="#6E7C5E" strokeWidth="2" strokeLinecap="round" />
          <path d="M44 52 Q35 49 32 54 M44 52 Q53 49 56 54" stroke="#536345" strokeWidth="1.6" fill="none" strokeLinecap="round" />
          <path d="M120 78 Q138 72 156 78" stroke="#99A88C" strokeWidth="1.4" fill="none" />
        </g>
      );
    case 'mountains':
      return (
        <g opacity="0.78">
          <path
            d="M36 46 Q80 22 142 30 Q168 54 148 84 Q88 90 42 74 Z"
            fill="#E3E6D8"
          />
          <path d="M98 56 L116 32 L134 56 Z" fill="#B5BDA8" />
          <path d="M114 56 L130 36 L146 56 Z" fill="#9DA78E" />
          <path d="M68 78 L73 66 L78 78 Z" fill="#536345" />
          <path d="M78 78 L83 66 L88 78 Z" fill="#536345" />
        </g>
      );
    case 'lighthouse':
      return (
        <g opacity="0.78">
          <path
            d="M52 24 Q108 18 148 44 Q152 78 114 90 Q66 86 52 56 Z"
            fill="#E4E7D8"
          />
          <rect x="64" y="56" width="6" height="22" fill="#98A58B" />
          <polygon points="62,56 72,56 67,48" fill="#A3462E" />
          <path d="M46 80 Q68 74 90 80" stroke="#98A58B" strokeWidth="1.4" fill="none" />
        </g>
      );
    case 'desert':
      return (
        <g opacity="0.78">
          <path
            d="M40 34 Q96 18 156 38 Q166 72 126 88 Q74 92 42 66 Z"
            fill="#EFE0CB"
          />
          <path d="M44 78 Q86 64 134 78" stroke="#C59C74" strokeWidth="1.6" fill="none" />
          <circle cx="88" cy="64" r="3" fill="#B38258" />
          <rect x="84" y="66" width="8" height="6" rx="2" fill="#B38258" />
        </g>
      );
    default:
      return (
        <g opacity="0.72">
          <path
            d="M44 30 Q98 16 154 38 Q164 74 120 88 Q68 90 44 62 Z"
            fill="#E5E4D6"
          />
          <path d="M98 54 L114 34 L130 54 Z" fill="#BFC4B0" />
        </g>
      );
  }
}

export function RouteThumbnail({ startLocation, endLocation, theme }: RouteThumbnailProps) {
  return (
    <div className="trip-card-thumb" aria-hidden="true">
      <svg
        viewBox="0 0 200 116"
        width="100%"
        height="100%"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMidYMid slice"
      >
        <rect width="200" height="116" fill="var(--bg-parchment)" />
        <ThemeBackdrop theme={theme} />

        {/* Curved route path */}
        <path
          d="M52 34 C82 34, 88 78, 146 78"
          stroke="var(--route)"
          strokeWidth="2.2"
          strokeLinecap="round"
          fill="none"
        />

        {/* Start Pin */}
        <g transform="translate(52, 34)">
          <path
            d="M0 -14 C-4.4 -14 -8 -10.4 -8 -6 C-8 0 0 8 0 8 C0 8 8 0 8 -6 C8 -10.4 4.4 -14 0 -14 Z"
            fill="var(--route)"
          />
          <circle cx="0" cy="-6" r="2.6" fill="var(--bg-card)" />
        </g>

        {/* End Pin */}
        <g transform="translate(146, 78)">
          <path
            d="M0 -14 C-4.4 -14 -8 -10.4 -8 -6 C-8 0 0 8 0 8 C0 8 8 0 8 -6 C8 -10.4 4.4 -14 0 -14 Z"
            fill="var(--route)"
          />
          <circle cx="0" cy="-6" r="2.6" fill="var(--bg-card)" />
        </g>

        {/* Start Label */}
        <text
          x="14"
          y="22"
          fill="var(--ink)"
          fontSize="11.5"
          fontWeight="600"
          fontFamily="Inter, sans-serif"
        >
          {startLocation.length > 13 ? `${startLocation.slice(0, 12)}…` : startLocation}
        </text>

        {/* End Label */}
        <text
          x="186"
          y="96"
          textAnchor="end"
          fill="var(--ink)"
          fontSize="11.5"
          fontWeight="600"
          fontFamily="Inter, sans-serif"
        >
          {endLocation.length > 13 ? `${endLocation.slice(0, 12)}…` : endLocation}
        </text>
      </svg>
    </div>
  );
}
