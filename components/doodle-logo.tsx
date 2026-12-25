export function DoodleLogo({ className = "size-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Cute pencil antenna */}
      <path
        d="M16 9.5C16 7.4 17 6 18.6 4.8"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M18.2 4.9L21 2.5L22.3 3.9L19.5 6.3Z"
        fill="currentColor"
        opacity="0.9"
      />
      {/* Tiny sparkle */}
      <path
        d="M24.2 6.8L24.7 8L25.9 8.5L24.7 9L24.2 10.2L23.7 9L22.5 8.5L23.7 8Z"
        fill="currentColor"
        opacity="0.8"
      />
      {/* Squircle head */}
      <path
        d="M16 9.5C9.6 9.5 6 12.6 6 18.5C6 24.4 9.6 27.5 16 27.5C22.4 27.5 26 24.4 26 18.5C26 12.6 22.4 9.5 16 9.5Z"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Expressive eyes with catchlights */}
      <circle cx="12.2" cy="17.6" r="1.8" fill="currentColor" />
      <circle cx="19.8" cy="17.6" r="1.8" fill="currentColor" />
      <circle cx="11.6" cy="17" r="0.6" fill="var(--background, #ffffff)" />
      <circle cx="19.2" cy="17" r="0.6" fill="var(--background, #ffffff)" />
      {/* Rosy cheeks */}
      <ellipse cx="9.6" cy="20.4" rx="1.5" ry="0.9" fill="#f48fb1" opacity="0.65" />
      <ellipse cx="22.4" cy="20.4" rx="1.5" ry="0.9" fill="#f48fb1" opacity="0.65" />
      {/* Gentle smile */}
      <path
        d="M13.6 21.1C14.5 22.4 17.5 22.4 18.4 21.1"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}
