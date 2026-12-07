import { useReducedMotion, type Transition } from 'motion/react'

// Shared, restrained transitions for controls in the narrow panel.
export const springs = {
  pill: { type: 'spring', duration: 0.4, bounce: 0 },
  fold: { type: 'spring', duration: 0.3, bounce: 0 },
  fill: { type: 'spring', duration: 0.3, bounce: 0 },
  caret: { type: 'spring', duration: 0.3, bounce: 0 },
  glide: { type: 'spring', duration: 0.46, bounce: 0 },
  pop: { type: 'spring', duration: 0.42, bounce: 0 },
  page: { duration: 0.42, ease: [0.22, 1, 0.36, 1] },
  sheet: { duration: 0.42, ease: [0.22, 1, 0.36, 1] },
} satisfies Record<string, Transition>

// MotionConfig reducedMotion="user" only covers transforms; size animations
// (height, width) go through this so they snap instead of moving.
export function useMotionTransition(transition: Transition): Transition {
  return useReducedMotion() ? { duration: 0 } : transition
}
