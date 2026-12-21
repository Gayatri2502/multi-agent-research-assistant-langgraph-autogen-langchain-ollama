import type { Transition, Variants } from 'motion/react';

/** One motion vocabulary for the whole app (spring 250 / 25, 0.3–0.5 s, scale 1.01–1.02 hover, 0.97–0.99 press). */
export const spring: Transition = { type: 'spring', stiffness: 250, damping: 25, mass: 0.9 };
export const snappy: Transition = { type: 'spring', stiffness: 420, damping: 34 };
export const ease: Transition = { duration: 0.35, ease: [0.22, 1, 0.36, 1] };

export const hover = { scale: 1.015 };
export const press = { scale: 0.97 };

export const page: Variants = {
  initial: { opacity: 0, y: 10, scale: 0.995 },
  enter: { opacity: 1, y: 0, scale: 1, transition: { ...ease, duration: 0.42 } },
  exit: { opacity: 0, y: -6, scale: 0.995, transition: { duration: 0.2, ease: [0.4, 0, 1, 1] } },
};

export const stagger: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05, delayChildren: 0.04 } },
};

export const rise: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: spring },
};

export const pop: Variants = {
  hidden: { opacity: 0, scale: 0.96, y: -4 },
  show: { opacity: 1, scale: 1, y: 0, transition: snappy },
  exit: { opacity: 0, scale: 0.97, y: -4, transition: { duration: 0.15 } },
};
