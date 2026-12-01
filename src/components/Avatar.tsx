import { useState } from 'react';
import { getInitials } from '../lib/format';

type AvatarSize = 'sm' | 'md' | 'lg';

interface AvatarProps {
  name: string;
  /** Google profile picture URL, if the account has one. */
  src: string | null;
  size?: AvatarSize;
}

const SIZE_CLASSES: Record<AvatarSize, string> = {
  sm: 'size-9 text-xs',
  md: 'size-11 text-sm',
  lg: 'size-14 text-base',
};

/** Circular avatar that falls back to initials when no picture is usable. */
export function Avatar({ name, src, size = 'md' }: AvatarProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const showImage = Boolean(src) && !imageFailed;

  return (
    <span
      role="img"
      aria-label={`${name}'s profile picture`}
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-200 font-semibold text-slate-600 ring-1 ring-slate-900/5 ${SIZE_CLASSES[size]}`}
    >
      {showImage && src ? (
        <img
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={() => setImageFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        <span aria-hidden="true">{getInitials(name)}</span>
      )}
    </span>
  );
}
