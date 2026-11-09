/**
 * The maths behind the gold compass that turns with the phone (LivingCompass).
 *
 * Android's rotation-vector sensor (through expo-sensors DeviceMotion) reports the phone's
 * orientation; `rotation.alpha` is minus the azimuth, in radians: minus the direction the top of
 * the phone points, clockwise from magnetic north. To keep the rose's north on north, the rose
 * turns by minus the heading, which is alpha itself, in degrees.
 *
 * It is magnetic north, not true north (a few degrees apart, about 12° in Sydney). That is fine
 * for an emblem; Wandering's compass is decoration, not a navigation instrument.
 */

/** The rose's angle in degrees for a reading, or null when the reading can't be trusted. */
export function roseAngle(rotation: { alpha: number; beta: number } | null | undefined) {
  if (!rotation || !Number.isFinite(rotation.alpha) || !Number.isFinite(rotation.beta)) {
    return null;
  }
  // Held nearly upright, the azimuth swings wildly (the compass card would spin); hold still.
  if (Math.abs(rotation.beta) > (70 * Math.PI) / 180) return null;
  return (rotation.alpha * 180) / Math.PI;
}

/** The smallest signed turn from one angle to another, in (-180, 180]. */
export function shortestTurn(from: number, to: number) {
  const d = ((((to - from) % 360) + 540) % 360) - 180;
  return d === -180 ? 180 : d;
}

/**
 * Moves the rose's continuous angle part of the way toward a new reading, the short way round.
 * The angle never jumps from 359° to 0°; it keeps counting, so the animation turns smoothly.
 * Tiny changes are ignored so a phone at rest doesn't shimmer.
 */
export function followHeading(current: number, reading: number, smoothing = 0.25, deadband = 0.6) {
  const turn = shortestTurn(current, reading);
  if (Math.abs(turn) < deadband) return current;
  return current + turn * smoothing;
}
