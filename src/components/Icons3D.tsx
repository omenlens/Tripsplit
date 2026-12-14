/**
 * Realistic 3D illustrated SVG icons for Tools and Calendar.
 */

export function ToolsIcon3D({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      style={{ filter: 'drop-shadow(0 1.5px 2px rgba(28, 18, 10, 0.28))', flexShrink: 0 }}
    >
      <defs>
        <linearGradient id="t3d-steel" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F8FAFC" />
          <stop offset="45%" stopColor="#CBD5E1" />
          <stop offset="100%" stopColor="#64748B" />
        </linearGradient>
        <linearGradient id="t3d-handle" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FB923C" />
          <stop offset="55%" stopColor="#C2410C" />
          <stop offset="100%" stopColor="#7C2D12" />
        </linearGradient>
        <linearGradient id="t3d-brass" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="50%" stopColor="#D97706" />
          <stop offset="100%" stopColor="#78350F" />
        </linearGradient>
      </defs>

      {/* Wrench (back-left to bottom-right) */}
      <path
        d="M9.8 4.4 C7.1 3.7 4.4 5.2 3.7 7.8 C3.3 9.2 3.7 10.6 4.6 11.7 L7.2 9.1 L9.4 9.7 L10 11.9 L7.4 14.5 C8.5 15.3 9.9 15.6 11.3 15.2 C12.4 14.9 13.3 14.2 13.9 13.3 L23.5 22.9 C24.6 24 26.4 24 27.5 22.9 C28.6 21.8 28.6 20 27.5 18.9 L17.9 9.3 C18.3 7.9 18 6.4 17.1 5.3 C15.7 3.7 12.6 3.5 9.8 4.4 Z"
        fill="url(#t3d-steel)"
        stroke="#334155"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <circle cx="25.3" cy="20.7" r="1.3" fill="#475569" />

      {/* Screwdriver shaft (front-right to bottom-left) */}
      <path
        d="M23.8 5.2 L26.8 8.2 L24.5 9.6 L14.5 19.6 L12.4 17.5 L22.4 7.5 Z"
        fill="url(#t3d-steel)"
        stroke="#475569"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
      {/* Brass collar */}
      <rect
        x="10.8"
        y="17.2"
        width="3.6"
        height="4"
        rx="1"
        transform="rotate(45 12.6 19.2)"
        fill="url(#t3d-brass)"
        stroke="#78350F"
        strokeWidth="0.7"
      />
      {/* Terracotta 3D handle */}
      <path
        d="M11.6 18.2 L13.8 20.4 L8.4 25.8 C7.3 26.9 5.5 26.9 4.4 25.8 C3.3 24.7 3.3 22.9 4.4 21.8 Z"
        fill="url(#t3d-handle)"
        stroke="#431407"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      {/* Specular highlight on handle */}
      <path
        d="M6.2 22.2 L10.4 18.8"
        stroke="rgba(255, 255, 255, 0.55)"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function CalendarIcon3D({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      style={{ filter: 'drop-shadow(0 1.5px 2px rgba(28, 18, 10, 0.25))', flexShrink: 0 }}
    >
      <defs>
        <linearGradient id="c3d-page" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFFDF9" />
          <stop offset="75%" stopColor="#F5E6D0" />
          <stop offset="100%" stopColor="#DEC4A4" />
        </linearGradient>
        <linearGradient id="c3d-top" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#EA580C" />
          <stop offset="55%" stopColor="#B94D23" />
          <stop offset="100%" stopColor="#7C2D12" />
        </linearGradient>
        <linearGradient id="c3d-ring" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#94A3B8" />
          <stop offset="50%" stopColor="#F8FAFC" />
          <stop offset="100%" stopColor="#64748B" />
        </linearGradient>
      </defs>

      {/* Bottom 3D page stack thickness */}
      <rect x="4.5" y="7.5" width="23" height="21" rx="4.2" fill="#B89B7A" />

      {/* Main cream calendar body */}
      <rect
        x="4.5"
        y="6"
        width="23"
        height="20.5"
        rx="4"
        fill="url(#c3d-page)"
        stroke="#7A5B40"
        strokeWidth="1"
      />

      {/* Terracotta header */}
      <path
        d="M4.5 10 C4.5 7.8 6.3 6 8.5 6 H23.5 C25.7 6 27.5 7.8 27.5 10 V12.5 H4.5 V10 Z"
        fill="url(#c3d-top)"
      />
      {/* Top gloss strip */}
      <path
        d="M7 7.6 H25"
        stroke="rgba(255, 255, 255, 0.42)"
        strokeWidth="1.1"
        strokeLinecap="round"
      />

      {/* Metallic binding rings */}
      <rect x="9" y="3" width="3" height="6" rx="1.5" fill="url(#c3d-ring)" stroke="#475569" strokeWidth="0.7" />
      <rect x="20" y="3" width="3" height="6" rx="1.5" fill="url(#c3d-ring)" stroke="#475569" strokeWidth="0.7" />

      {/* Crisp date grid */}
      <rect x="8.5" y="15.5" width="3.5" height="3" rx="0.8" fill="#8C6D53" />
      <rect x="14.2" y="15.5" width="3.5" height="3" rx="0.8" fill="#8C6D53" />
      <rect x="20" y="15.5" width="3.5" height="3" rx="0.8" fill="#B94D23" />
      <rect x="8.5" y="20.2" width="3.5" height="3" rx="0.8" fill="#8C6D53" />
      <rect x="14.2" y="20.2" width="3.5" height="3" rx="0.8" fill="#B94D23" />
      <rect x="20" y="20.2" width="3.5" height="3" rx="0.8" fill="#8C6D53" />
    </svg>
  );
}

export function MemoriesIcon3D({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      style={{ filter: 'drop-shadow(0 1.5px 2px rgba(24, 14, 8, 0.32))', flexShrink: 0 }}
    >
      <defs>
        <linearGradient id="m3d-body" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#EA580C" />
          <stop offset="55%" stopColor="#B94D23" />
          <stop offset="100%" stopColor="#7C2D12" />
        </linearGradient>
        <linearGradient id="m3d-top" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#F8FAFC" />
          <stop offset="65%" stopColor="#CBD5E1" />
          <stop offset="100%" stopColor="#94A3B8" />
        </linearGradient>
        <radialGradient id="m3d-lens" cx="35%" cy="32%" r="68%">
          <stop offset="0%" stopColor="#60A5FA" />
          <stop offset="45%" stopColor="#1E3A8A" />
          <stop offset="100%" stopColor="#0F172A" />
        </radialGradient>
        <linearGradient id="m3d-brass" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>
      </defs>

      {/* Shutter button & top viewfinder hump */}
      <rect x="6.5" y="5.5" width="3.6" height="2.4" rx="1" fill="url(#m3d-brass)" stroke="#78350F" strokeWidth="0.6" />
      <path d="M11 8 L13 5.5 H19 L21 8 Z" fill="url(#m3d-top)" stroke="#475569" strokeWidth="0.8" />

      {/* Camera silver top plate */}
      <rect x="3.5" y="7.5" width="25" height="6" rx="2.8" fill="url(#m3d-top)" stroke="#475569" strokeWidth="0.9" />

      {/* Terracotta leather camera body */}
      <rect x="3.5" y="11" width="25" height="15" rx="3.4" fill="url(#m3d-body)" stroke="#431407" strokeWidth="1" />

      {/* Flash window */}
      <rect x="21.5" y="9" width="4.2" height="2.6" rx="0.9" fill="#FEF9C3" stroke="#94A3B8" strokeWidth="0.6" />

      {/* Outer metallic lens ring */}
      <circle cx="16" cy="18.2" r="6.6" fill="url(#m3d-top)" stroke="#334155" strokeWidth="1" />
      {/* Inner dark lens barrel */}
      <circle cx="16" cy="18.2" r="4.8" fill="url(#m3d-lens)" stroke="#1E293B" strokeWidth="0.8" />
      {/* Glossy lens reflection */}
      <ellipse
        cx="14.2"
        cy="16.4"
        rx="1.8"
        ry="1.1"
        transform="rotate(-30 14.2 16.4)"
        fill="rgba(255, 255, 255, 0.72)"
      />
      <circle cx="17.8" cy="19.8" r="0.7" fill="rgba(147, 197, 253, 0.65)" />
    </svg>
  );
}
