/**
 * Attitude zero (tare) for the test datum.
 *
 * WHY THIS EXISTS
 * A model is mounted on the tank with whatever trim the rig imposes: bow up a couple of
 * degrees, a degree of list, an arbitrary heading. If the operator wants the RESPONSE of
 * the boat — roll amplitude, pitch excursion, heading change — then the mounting attitude
 * is the zero, not the horizon and not north. Without a tare, every trace is offset by the
 * rig's own attitude and the response is read from a wrong baseline.
 *
 * WHAT A REFERENCE IS (the operator's real question)
 * The EKF derives roll/pitch from the LOCAL GRAVITY VECTOR, not from the table it is
 * bolted to. A unit lying flat but mounting-biased reads a steady non-zero roll: that
 * number is the angle between the sensor's gravity-referenced axis and true vertical, i.e.
 * a MOUNTING BIAS, not "zero". So the reference for a response measurement is not 0 deg —
 * it is the attitude the rig actually held at rest. That is what a tare freezes, and that
 * is why a run started mid-test needs the rest attitude captured, not an assumed zero.
 *
 * WHAT IT IS NOT
 * It does NOT change the unit. The SBG still reports absolute attitude; this is a
 * measurement datum applied in software, exactly as a transducer's zero. Nothing is sent
 * to the device, so a mis-tare is always recoverable and never rewrites internal state.
 *
 * HONESTY REQUIREMENT
 * Raw values the agent records are NEVER modified. This datum is applied to what the
 * dashboard DISPLAYS, and while it is active the offsets stay on screen. A zeroed roll of
 * 0.00 deg that the instrument reads as +2.31 deg must never be mistakable for the truth.
 *
 * ROLL/PITCH vs YAW ARE INDEPENDENT
 * Roll and pitch come from gravity and are always available. Heading needs a GNSS lock and
 * is simply absent on a table-top unit. Requiring all three made the Zero control
 * permanently dead on a GNSS-less unit — the exact bench this tool is for. The datum is
 * therefore split: roll/pitch are tared whenever they are present, and heading is tared
 * only when it is.
 */

export interface AttitudeZero {
  /** Captured roll in degrees; absent when the unit publishes no roll. */
  rollDeg?: number;
  /** Captured pitch in degrees; absent when the unit publishes no pitch. */
  pitchDeg?: number;
  /** Captured heading in degrees; absent when there is no heading lock. */
  yawDeg?: number;
  capturedAtMs: number;
  /** What the instrument was reading at capture, for the record. */
  capturedFrom: { rollDeg?: number; pitchDeg?: number; yawDeg?: number };
}

/** Wrap a heading delta into (-180, +180]. */
export function wrapDegrees(delta: number): number {
  const wrapped = ((delta + 180) % 360 + 360) % 360 - 180;
  return wrapped === -180 ? 180 : wrapped;
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** True when at least one gravity-referenced angle (roll or pitch) is available to tare. */
export function canZeroAttitude(reading: { rollDeg?: number; pitchDeg?: number; yawDeg?: number }): boolean {
  return finite(reading.rollDeg) || finite(reading.pitchDeg) || finite(reading.yawDeg);
}

/**
 * Capture the current attitude as the test datum.
 *
 * Each angle is tared only if it is actually present, so a GNSS-less unit still gets a
 * correct roll/pitch datum and simply carries no heading component. A datum with nothing
 * tared is rejected.
 */
export function captureAttitudeZero(reading: {
  rollDeg?: number;
  pitchDeg?: number;
  yawDeg?: number;
}, nowMs = Date.now()): AttitudeZero | null {
  if (!canZeroAttitude(reading)) return null;
  const zero: AttitudeZero = {
    capturedAtMs: nowMs,
    capturedFrom: { rollDeg: reading.rollDeg, pitchDeg: reading.pitchDeg, yawDeg: reading.yawDeg }
  };
  if (finite(reading.rollDeg)) zero.rollDeg = reading.rollDeg;
  if (finite(reading.pitchDeg)) zero.pitchDeg = reading.pitchDeg;
  if (finite(reading.yawDeg)) zero.yawDeg = reading.yawDeg;
  if (zero.rollDeg === undefined && zero.pitchDeg === undefined && zero.yawDeg === undefined) return null;
  return zero;
}

export interface ZeroedAngles {
  rollDeg?: number;
  pitchDeg?: number;
  yawDeg?: number;
}

/**
 * Apply the datum. Roll and pitch are simple differences; yaw is a SIGNED excursion
 * wrapped to (-180, +180] — a tare answers "how far has the boat moved since the test
 * started", so after zeroing at 90 deg a 1 deg turn to port must read -1.00, not 359.00.
 *
 * An angle the datum does not cover (or the unit does not publish) is passed through
 * untouched, so a partial datum never blanks a live channel.
 */
export function applyAttitudeZero(
  reading: { rollDeg?: number; pitchDeg?: number; yawDeg?: number },
  zero: AttitudeZero | null
): ZeroedAngles | null {
  if (!zero) return null;
  const out: ZeroedAngles = {};
  let touched = false;
  if (finite(reading.rollDeg)) {
    out.rollDeg = zero.rollDeg === undefined ? reading.rollDeg : reading.rollDeg - zero.rollDeg;
    if (zero.rollDeg !== undefined) touched = true;
  }
  if (finite(reading.pitchDeg)) {
    out.pitchDeg = zero.pitchDeg === undefined ? reading.pitchDeg : reading.pitchDeg - zero.pitchDeg;
    if (zero.pitchDeg !== undefined) touched = true;
  }
  if (finite(reading.yawDeg)) {
    out.yawDeg = zero.yawDeg === undefined ? reading.yawDeg : wrapDegrees(reading.yawDeg - zero.yawDeg);
    if (zero.yawDeg !== undefined) touched = true;
  }
  return touched ? out : null;
}

/** One-line description of the active datum, for the on-screen disclosure. */
export function describeAttitudeZero(zero: AttitudeZero | null): string {
  if (!zero) return "No zero applied — angles are as reported by the instrument.";
  const parts: string[] = [];
  if (zero.rollDeg !== undefined) parts.push(`roll ${zero.rollDeg >= 0 ? "+" : ""}${zero.rollDeg.toFixed(2)}°`);
  if (zero.pitchDeg !== undefined) parts.push(`pitch ${zero.pitchDeg >= 0 ? "+" : ""}${zero.pitchDeg.toFixed(2)}°`);
  if (zero.yawDeg !== undefined) parts.push(`heading ${(((zero.yawDeg % 360) + 360) % 360).toFixed(1)}°`);
  const tared = parts.length > 0 ? parts.join(", ") : "nothing";
  return (
    `Zeroed at ${tared}. Values are the change from that attitude (the rig's rest attitude), ` +
    `not absolute angles. The raw instrument reading is preserved in the recorded files.`
  );
}

const ROTATION_KEYS = ["rollDeg", "pitchDeg", "yawDeg"] as const;

/**
 * Apply the datum to one sample. Only the attitude angles are touched; translation
 * channels (surge, sway, heave) are POSITIONS at a physical point, not angles, and are
 * left exactly as measured. A sample is passed through UNCHANGED if the datum covers
 * nothing it carries, rather than partially zeroed.
 */
export function applyZeroToSample<T extends Record<string, unknown>>(
  sample: T,
  zero: AttitudeZero | null
): T {
  if (!zero) return sample;
  const applied = applyAttitudeZero(sample as unknown as ZeroedAngles, zero);
  if (!applied) return sample;
  const next = { ...sample } as Record<string, unknown>;
  for (const key of ROTATION_KEYS) {
    if (applied[key] !== undefined) next[key] = applied[key];
  }
  return next as T;
}

/** Apply the datum across a sample stream. One pass, no mutation of the input. */
export function applyZeroToSamples<T extends Record<string, unknown>>(
  samples: readonly T[],
  zero: AttitudeZero | null
): readonly T[] {
  if (!zero) return samples;
  return samples.map((sample) => applyZeroToSample(sample, zero));
}

/**
 * Apply the datum to a fused motion state, preserving each channel's own age, clock and
 * quality. Zeroing must not make a stale reading look fresh, so reading metadata is copied
 * verbatim and only the value changes.
 */
export function applyZeroToMotionState<T extends { rollDeg?: unknown; pitchDeg?: unknown; yawDeg?: unknown }>(
  state: T | null,
  zero: AttitudeZero | null
): T | null {
  if (!state || !zero) return state;

  const next: Record<string, unknown> = { ...(state as Record<string, unknown>) };

  // Read the VALUE from each rotation channel (plain number or { value, ageMs, ... }).
  const values: Record<string, number> = {};
  for (const key of ROTATION_KEYS) {
    const channel = next[key];
    const raw = channel && typeof channel === "object" && "value" in (channel as Record<string, unknown>)
      ? (channel as Record<string, unknown>).value
      : channel;
    if (typeof raw !== "number" || !Number.isFinite(raw)) continue;
    values[key] = raw;
  }

  const applied = applyAttitudeZero(values as unknown as ZeroedAngles, zero);
  if (!applied) return state;

  for (const key of ROTATION_KEYS) {
    const v = applied[key];
    if (v === undefined) continue;
    const channel = next[key];
    if (channel && typeof channel === "object" && "value" in (channel as Record<string, unknown>)) {
      next[key] = { ...(channel as Record<string, unknown>), value: v };
    } else {
      next[key] = v;
    }
  }
  return next as T;
}