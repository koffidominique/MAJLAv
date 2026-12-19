import type { ReactNode } from 'react';
import { motion, type HTMLMotionProps } from 'framer-motion';

export const MOTION_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const MOTION_SPRING = {
  type: 'spring' as const,
  stiffness: 380,
  damping: 30,
  mass: 0.85,
};

export const VIEW_TRANSITION = {
  duration: 0.34,
  ease: MOTION_EASE,
};

export function PageStage({ children, stageKey }: { children: ReactNode; stageKey: string }) {
  return (
    <motion.div
      key={stageKey}
      initial={{ opacity: 0, y: 16, scale: 0.992 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -10, scale: 0.995 }}
      transition={VIEW_TRANSITION}
      className="w-full"
    >
      {children}
    </motion.div>
  );
}

export function StaggerGrid({
  children,
  className = '',
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: 0.055,
            delayChildren: delay,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 16, scale: 0.98 },
        visible: {
          opacity: 1,
          y: 0,
          scale: 1,
          transition: { duration: 0.38, ease: MOTION_EASE },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

interface ElevatedCardProps extends HTMLMotionProps<'div'> {
  children: ReactNode;
  variant?: 'default' | 'sky' | 'amber' | 'obsidian';
  interactive?: boolean;
}

export function ElevatedCard({
  children,
  variant = 'default',
  interactive = true,
  className = '',
  ...rest
}: ElevatedCardProps) {
  const variantClass =
    variant === 'obsidian'
      ? 'surface-obsidian text-white'
      : variant === 'sky'
        ? 'surface-elevated-sky text-slate-900'
        : variant === 'amber'
          ? 'surface-elevated-amber text-slate-900'
          : 'surface-elevated text-slate-900';

  return (
    <motion.div
      whileHover={interactive ? { y: -5, scale: 1.012 } : undefined}
      whileTap={interactive ? { y: -1, scale: 0.992 } : undefined}
      transition={{ duration: 0.24, ease: MOTION_EASE }}
      className={`${variantClass} ${interactive ? 'surface-elevated-interactive' : ''} ${className}`}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

interface MotionProgressBarProps {
  percent: number;
  className?: string;
  barClassName?: string;
}

export function MotionProgressBar({
  percent,
  className = 'h-2 w-full rounded-full bg-slate-200/80 overflow-hidden',
  barClassName = 'h-full rounded-full bg-gradient-to-r from-sky-500 to-sky-700',
}: MotionProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div className={className}>
      <motion.div
        initial={{ scaleX: 0 }}
        animate={{ scaleX: clamped / 100 }}
        transition={{ duration: 0.65, ease: MOTION_EASE }}
        className={`${barClassName} origin-left`}
        style={{ width: '100%' }}
      />
    </div>
  );
}
