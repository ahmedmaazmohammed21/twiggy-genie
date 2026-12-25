interface LogoProps {
  className?: string;
}

/**
 * Geometric Twiggy Genie emblem combining a serving cloche and stylized genie lamp spout.
 */
export function LogoMark({ className = 'w-7 h-7' }: LogoProps) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="10" fill="#0F5132" />
      {/* Gentle steam curl */}
      <path
        d="M17.5 11.2C17.5 9.6 19.3 9.2 19.3 7.7"
        stroke="#FFFFFF"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeOpacity="0.9"
      />
      {/* Cloche / genie lamp body */}
      <path
        d="M8.5 22.5H25.2C25.2 17.5 21.8 13.8 17.4 13.8C13.6 13.8 10.6 16.5 9.8 20.1L7.3 18.6"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Lamp spout accent */}
      <path
        d="M25.2 21.4L28.8 17.6"
        stroke="#F5D08A"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Base platter */}
      <path
        d="M9 25.5H26.5"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
