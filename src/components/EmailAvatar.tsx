import { useEffect, useState } from 'react';
import { UserRound } from 'lucide-react';
import { getEmailAvatarUrl } from '../utils/avatar';

interface Props {
  email: string;
  name?: string;
  fallbackSrc?: string;
  className?: string;
  size?: number;
}

export function EmailAvatar({ email, name, fallbackSrc, className = '', size = 96 }: Props) {
  const [src, setSrc] = useState<string | null>(fallbackSrc ?? null);

  useEffect(() => {
    let active = true;
    setSrc(fallbackSrc ?? null);

    if (email.trim()) {
      void getEmailAvatarUrl(email, size)
        .then((url) => {
          if (active && url) setSrc(url);
        })
        .catch(() => {
          if (active) setSrc(fallbackSrc ?? null);
        });
    }

    return () => {
      active = false;
    };
  }, [email, size, fallbackSrc]);

  const alt = name?.trim() ? `Avatar de ${name.trim()}` : 'Avatar du compte';

  if (!src) {
    return (
      <span
        role="img"
        aria-label={alt}
        className={`inline-flex shrink-0 items-center justify-center bg-slate-100 text-slate-500 ${className}`}
      >
        <UserRound className="h-5 w-5" />
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
      onError={() => setSrc(fallbackSrc ?? null)}
    />
  );
}
