/** The one-off seasonal animation is scheduled for the current Christmas period. */
export const CHRISTMAS_ANIMATION_YEAR = 2026;

/** Show snowfall from December 1 through December 26, inclusive, in local time. */
export function isChristmasAnimationActive(now: Date = new Date()): boolean {
  return (
    now.getFullYear() === CHRISTMAS_ANIMATION_YEAR &&
    now.getMonth() === 11 &&
    now.getDate() >= 1 &&
    now.getDate() <= 26
  );
}

/** First local moment after the animation's last day. */
export function getChristmasAnimationEnd(): Date {
  return new Date(CHRISTMAS_ANIMATION_YEAR, 11, 27);
}
