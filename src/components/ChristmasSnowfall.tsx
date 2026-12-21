import { useEffect, useState } from 'react';

import { getChristmasAnimationEnd, isChristmasAnimationActive } from '../lib/seasonal';

const SNOWFLAKES = Array.from({ length: 22 }, (_, index) => ({
  id: index,
  left: `${(index * 37) % 101}%`,
  duration: `${14 + ((index * 7) % 13)}s`,
  delay: `-${(index * 11) % 24}s`,
  size: `${10 + ((index * 5) % 12)}px`,
  opacity: 0.35 + ((index * 3) % 5) * 0.1,
}));

/** Lightweight, non-interactive seasonal snow; reduced-motion users get static flakes. */
export function ChristmasSnowfall() {
  const [visible, setVisible] = useState(() => isChristmasAnimationActive());

  useEffect(() => {
    if (!visible) return;

    const now = new Date();
    const remainingMs = getChristmasAnimationEnd().getTime() - now.getTime();
    const timeoutId = window.setTimeout(() => setVisible(false), Math.max(0, remainingMs));

    return () => window.clearTimeout(timeoutId);
  }, [visible]);

  if (!visible) return null;

  return (
    <div className="christmas-snowfall" aria-hidden="true">
      {SNOWFLAKES.map((flake) => (
        <span
          className="christmas-snowflake"
          key={flake.id}
          style={{
            left: flake.left,
            top: `${(flake.id * 23) % 94}%`,
            animationDuration: flake.duration,
            animationDelay: flake.delay,
            fontSize: flake.size,
            opacity: flake.opacity,
          }}
        >
          ❄
        </span>
      ))}
    </div>
  );
}
