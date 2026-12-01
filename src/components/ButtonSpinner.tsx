interface ButtonSpinnerProps {
  className?: string;
}

export function ButtonSpinner({ className = 'size-4' }: ButtonSpinnerProps) {
  return (
    <svg
      className={`${className} shrink-0 animate-spin`}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" opacity="0.25" />
      <path
        d="M22 12a10 10 0 0 0-10-10"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}
