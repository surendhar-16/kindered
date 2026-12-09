import React from 'react';

export function StillwaterLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3.5">
      <svg
        width={compact ? 32 : 44}
        height={compact ? 32 : 44}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <circle cx="24" cy="24" r="21" stroke="#7CC6B8" strokeOpacity="0.32" strokeWidth="1.25" />
        <circle cx="24" cy="24" r="14" stroke="#E8A855" strokeOpacity="0.52" strokeWidth="1.25" />
        <path
          d="M24 13C26.4 17.5 29.2 20.3 29.2 24C29.2 27.1 26.9 29.5 24 29.5C21.1 29.5 18.8 27.1 18.8 24C18.8 20.3 21.6 17.5 24 13Z"
          fill="#E58D7A"
          fillOpacity="0.88"
        />
        <path
          d="M14.5 25.5C18.2 24.4 20.9 25.2 22.8 27.5C20.2 29.1 16.9 28.6 14.5 25.5Z"
          fill="#F2EFE9"
          fillOpacity="0.8"
        />
        <path
          d="M33.5 25.5C29.8 24.4 27.1 25.2 25.2 27.5C27.8 29.1 31.1 28.6 33.5 25.5Z"
          fill="#F2EFE9"
          fillOpacity="0.8"
        />
        <circle cx="24" cy="24" r="2.2" fill="#F7D070" />
      </svg>
      <svg
        viewBox="0 0 185 46"
        className={compact ? 'h-7 w-auto' : 'h-11 w-auto'}
        role="img"
        aria-label="Kindered"
      >
        <text
          x="0"
          y="34"
          fill="#F2EFE9"
          style={{
            fontFamily: '"Fraunces", Georgia, serif',
            fontSize: '36px',
            fontWeight: 400,
            letterSpacing: '-0.02em',
          }}
        >
          Kindered
        </text>
      </svg>
    </div>
  );
}
