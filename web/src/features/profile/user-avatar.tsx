import { useState } from 'react';

type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const SIZE_CLASSES: Record<AvatarSize, string> = {
  xs: 'size-6 text-[11px]',
  sm: 'size-8 text-xs',
  md: 'size-10 text-sm',
  lg: 'size-14 text-base',
  xl: 'size-20 text-xl',
};

const TINT_CLASSES = [
  'bg-accent-soft text-accent-hover',
  'bg-success-soft text-success',
  'bg-warning-soft text-warning',
  'bg-subtle text-ink-secondary',
] as const;

const getInitials = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return '?';
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
};

const getTintClass = (seed: string): string => {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) >>> 0;
  }
  return TINT_CLASSES[hash % TINT_CLASSES.length];
};

export const UserAvatar = ({
  name,
  avatarUrl,
  size = 'md',
  className = '',
}: {
  name: string;
  avatarUrl?: string | null;
  size?: AvatarSize;
  className?: string;
}) => {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(avatarUrl) && failedUrl !== avatarUrl;

  if (showImage && avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        onError={() => setFailedUrl(avatarUrl)}
        className={`${SIZE_CLASSES[size]} shrink-0 rounded-full object-cover outline-1 -outline-offset-1 outline-black/10 ${className}`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${SIZE_CLASSES[size]} ${getTintClass(name)} inline-flex shrink-0 items-center justify-center rounded-full font-semibold tracking-tight outline-1 -outline-offset-1 outline-black/8 select-none ${className}`}
    >
      {getInitials(name)}
    </span>
  );
};
