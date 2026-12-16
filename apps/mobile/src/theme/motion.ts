/**
 * Motion tokens for the native app — the movement vocabulary of the
 * Family Journal. DESIGN.md allows state transitions (150–250ms) and
 * brief, contextual brand moments; it forbids decorative motion that
 * conveys no state. Everything here is either a state transition
 * (list changes, press feedback, panels) or a calm loading signal
 * (skeleton pulse).
 *
 * Positional presets honour Reduce Motion; opacity-only transitions
 * remain because they preserve state continuity without movement.
 */
import {
  cubicBezier,
  Easing,
  FadeIn,
  FadeInDown,
  FadeInLeft,
  FadeInRight,
  FadeOut,
  LinearTransition,
  ReduceMotion,
  ZoomIn,
  type BaseAnimationBuilder,
} from "react-native-reanimated";

/** Durations in ms. Frequent feedback stays under 150ms. */
export const durations = {
  fast: 150,
  base: 220,
} as const;

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);

/** Shared easings for places that drive shared values by hand. */
export const easeOut = EASE_OUT;
export const easeInOut = EASE_IN_OUT;
/** CSS transitions need the native easing object, not a worklet function. */
export const cssEaseOut = cubicBezier(0.23, 1, 0.32, 1);

/** Canonical system setting for animation builders that accept it. */
export const REDUCE_MOTION = ReduceMotion.System;

/** Near-imperceptible feedback for controls used many times a day. */
export const pressScale = 0.97;
export const pressDuration = 120;

export type StepDirection = "forward" | "backward";

/** Siblings glide into their new places when a row enters or leaves. */
export function listLayout(): BaseAnimationBuilder {
  return LinearTransition.duration(durations.base)
    .easing(EASE_IN_OUT)
    .reduceMotion(REDUCE_MOTION);
}

/** Quiet cross-fade for an occasional in-place content state change. */
export function contentEntering(): BaseAnimationBuilder {
  return FadeIn.duration(durations.base)
    .easing(EASE_OUT)
    .reduceMotion(ReduceMotion.Never);
}

/**
 * A frequent in-place state switch gets only a quick opacity cue. Tabs and
 * screens still use their platform behavior; this is for segmented lenses
 * whose content would otherwise teleport.
 */
export function stateEntering(): BaseAnimationBuilder {
  return FadeIn.duration(durations.fast)
    .easing(EASE_OUT)
    .reduceMotion(ReduceMotion.Never);
}

/**
 * Rare, meaningful multi-step flows use 12px of direction to explain
 * progress. Reduce Motion keeps the state continuity but drops travel.
 */
export function stepEntering(
  direction: StepDirection,
  reduceMotion: boolean,
): BaseAnimationBuilder {
  if (reduceMotion) {
    return FadeIn.duration(durations.fast)
      .easing(EASE_OUT)
      .reduceMotion(ReduceMotion.Never);
  }

  const entering = direction === "forward" ? FadeInRight : FadeInLeft;
  return entering
    .duration(durations.base)
    .withInitialValues({
      opacity: 0,
      transform: [
        { translateX: direction === "forward" ? 12 : -12 },
      ],
    })
    .easing(EASE_OUT);
}

/** Step exits never travel, so outgoing and incoming content do not cross. */
export function stepExiting(): BaseAnimationBuilder {
  return FadeOut.duration(durations.fast)
    .easing(EASE_OUT)
    .reduceMotion(ReduceMotion.Never);
}

/** A transient feedback banner rises only 8px, then leaves more quickly. */
export function feedbackEntering(
  reduceMotion = false,
): BaseAnimationBuilder {
  if (reduceMotion) {
    return FadeIn.duration(durations.fast)
      .easing(EASE_OUT)
      .reduceMotion(ReduceMotion.Never);
  }
  return FadeInDown.duration(durations.base)
    .withInitialValues({ opacity: 0, transform: [{ translateY: 8 }] })
    .easing(EASE_OUT);
}

export function feedbackExiting(): BaseAnimationBuilder {
  return FadeOut.duration(durations.fast)
    .easing(EASE_OUT)
    .reduceMotion(ReduceMotion.Never);
}

/** A completed status settles into place without making the checklist jump. */
export function completionEntering(
  reduceMotion: boolean,
): BaseAnimationBuilder {
  if (reduceMotion) {
    return contentEntering();
  }

  return ZoomIn.duration(durations.base)
    .withInitialValues({
      transform: [{ scale: 0.92 }],
    })
    .easing(EASE_OUT);
}

// Three short beats, all settled within 250ms. No delayed text for reduced motion.
export function planItemEntering(index: number, reduceMotion: boolean, checked = false) {
  if (reduceMotion) return stateEntering();
  const entry = checked
    ? ZoomIn.withInitialValues({ transform: [{ scale: 0.8 }] })
    : FadeInDown.withInitialValues({ opacity: 0, transform: [{ translateY: 8 }] });
  return entry.duration(180).delay(Math.min(index, 2) * 35).easing(EASE_OUT).reduceMotion(REDUCE_MOTION);
}
