import { useId } from 'react';
import type { RouteIllustrationTheme } from '../types/trip';
import { MapMarkers3DDefs, Pin3D } from './MapMarkers3D';

interface RouteThumbnailProps {
  startLocation: string;
  endLocation: string;
  theme: RouteIllustrationTheme;
}

export function RouteThumbnail({ startLocation, endLocation }: RouteThumbnailProps) {
  const uid = useId().replace(/:/g, '');
  const idPrefix = `thumb-${uid}`;
  const startText =
    startLocation.length > 13 ? `${startLocation.slice(0, 12)}…` : startLocation;
  const endText =
    endLocation.length > 13 ? `${endLocation.slice(0, 12)}…` : endLocation;

  return (
    <div
      className="trip-card-thumb"
      aria-hidden="true"
      style={{ position: 'relative', overflow: 'hidden' }}
    >
      <img
        src="/images/trip-card-parchment.jpg"
        alt=""
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          objectPosition: 'center',
          pointerEvents: 'none',
        }}
      />

      <svg
        viewBox="0 0 200 116"
        width="100%"
        height="100%"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMidYMid slice"
        style={{ position: 'relative', zIndex: 1, display: 'block' }}
      >
        <MapMarkers3DDefs idPrefix={idPrefix} />

        {/* 3D Straight Route Path: ground shadow + rim + golden body + top specular highlight */}
        <g>
          {/* Soft drop shadow on parchment */}
          <line
            x1="46"
            y1="67"
            x2="154"
            y2="67"
            stroke="rgba(34, 20, 10, 0.38)"
            strokeWidth="6.5"
            strokeLinecap="round"
          />
          {/* Dark bevel rim */}
          <line
            x1="46"
            y1="64"
            x2="154"
            y2="64"
            stroke="#5C3414"
            strokeWidth="5.4"
            strokeLinecap="round"
          />
          {/* Raised 3D golden path body */}
          <line
            x1="46"
            y1="64"
            x2="154"
            y2="64"
            stroke={`url(#${idPrefix}-route-gold)`}
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          {/* Top specular ridge + subtle dashed center */}
          <line
            x1="48"
            y1="62.8"
            x2="152"
            y2="62.8"
            stroke="#FFFBEB"
            strokeWidth="1.2"
            strokeDasharray="5 4"
            strokeLinecap="round"
            opacity="0.9"
          />
        </g>

        {/* Start 3D Pin (Blue) */}
        <g transform="translate(46, 59.5)">
          <Pin3D role="Start" idPrefix={idPrefix} scale={0.95} />
        </g>

        {/* Finish 3D Pin (Emerald) */}
        <g transform="translate(154, 59.5)">
          <Pin3D role="Finish" idPrefix={idPrefix} scale={0.95} />
        </g>

        {/* Start Label with subtle parchment pill */}
        <g transform="translate(18, 76)">
          <rect
            x="0"
            y="0"
            width={Math.max(46, Math.min(82, startText.length * 6.6 + 14))}
            height="19"
            rx="9.5"
            fill="rgba(255, 248, 232, 0.88)"
            stroke="rgba(112, 74, 42, 0.45)"
            strokeWidth="0.9"
          />
          <text
            x="8"
            y="13"
            fill="#2C1B10"
            fontSize="10.5"
            fontWeight="700"
            fontFamily="Inter, sans-serif"
          >
            {startText}
          </text>
        </g>

        {/* End Label with subtle parchment pill */}
        {(() => {
          const w = Math.max(46, Math.min(82, endText.length * 6.6 + 14));
          return (
            <g transform={`translate(${182 - w}, 76)`}>
              <rect
                x="0"
                y="0"
                width={w}
                height="19"
                rx="9.5"
                fill="rgba(255, 248, 232, 0.88)"
                stroke="rgba(112, 74, 42, 0.45)"
                strokeWidth="0.9"
              />
              <text
                x={w - 8}
                y="13"
                textAnchor="end"
                fill="#2C1B10"
                fontSize="10.5"
                fontWeight="700"
                fontFamily="Inter, sans-serif"
              >
                {endText}
              </text>
            </g>
          );
        })()}
      </svg>
    </div>
  );
}
