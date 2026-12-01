interface BrandMarkProps {
  /** Controls the size of the rounded tile. */
  size?: 'sm' | 'lg';
  className?: string;
}

const TILE_SIZE: Record<NonNullable<BrandMarkProps['size']>, string> = {
  sm: 'size-9 rounded-xl',
  lg: 'size-12 rounded-2xl',
};

const ICON_SIZE: Record<NonNullable<BrandMarkProps['size']>, string> = {
  sm: 'size-5',
  lg: 'size-7',
};

/** App logo: a shield with a check mark, on a dark rounded tile. */
export function BrandMark({ size = 'sm', className = '' }: BrandMarkProps) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center bg-slate-900 text-white shadow-sm shadow-slate-900/20 ${TILE_SIZE[size]} ${className}`}
    >
      <svg
        className={ICON_SIZE[size]}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 3 5 5.8v5.4c0 4.2 2.9 7.6 7 8.8 4.1-1.2 7-4.6 7-8.8V5.8L12 3Z" />
        <path d="m8.8 11.7 2.2 2.2 4.3-4.3" />
      </svg>
    </span>
  );
}
