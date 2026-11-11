/**
 * ============================================================================
 * 2026 SYNTHETIC MARINE IMU & TOWING TANK SIMULATOR
 * SBG Ops Dashboard — Marine Digital Twins & Towing Tank Test Benches
 * ============================================================================
 * Generates calibrated 40.0 Hz synthetic motion telemetry representing
 * hydrodynamic tank tests of a 4.0m container vessel model.
 */

class MarineTelemetrySimulator {
  constructor() {
    this.sampleRateHz = 40.0;
    this.intervalMs = 1000 / this.sampleRateHz; // 25ms
    this.isRunning = false;
    this.timerId = null;

    // Simulation Physics Parameters
    this.params = {
      waveHeightM: 0.045,      // 45mm model scale (4.5m full scale)
      wavePeriodS: 1.45,       // 1.45s model encounter period
      vesselSpeedMs: 1.25,     // 1.25 m/s carriage speed (24.3 knots full scale)
      headingDeg: 42.5,        // Mean heading
      dampingFactor: 0.88,     // Hydrodynamic damping
      noiseLevel: 0.008        // Sensor noise standard deviation
    };

    // Dynamical States
    this.t = 0; // Elapsed simulation time in seconds
    this.startTimeUs = BigInt(Date.now()) * 1000n;
    this.lastTimestampUs = this.startTimeUs;

    // Zero offsets (calibration)
    this.zeroOffset = {
      roll: 0.0,
      pitch: 0.0,
      heave: 0.0,
      yaw: 0.0
    };

    // Transient impulse / slam state
    this.slamImpulse = 0.0;
    this.slamDecay = 0.94;

    this.sampleCallbacks = [];
  }

  onSample(callback) {
    if (typeof callback === 'function') {
      this.sampleCallbacks.push(callback);
    }
  }

  setParameters(newParams) {
    this.params = { ...this.params, ...newParams };
  }

  triggerSlamEvent(magnitude = 1.0) {
    this.slamImpulse = Math.min(2.5, this.slamImpulse + magnitude * 1.5);
  }

  captureZeroReference() {
    const current = this.computeState(this.t);
    this.zeroOffset.roll = current.rawRoll;
    this.zeroOffset.pitch = current.rawPitch;
    this.zeroOffset.heave = current.rawHeave;
    this.zeroOffset.yaw = current.rawYaw;
  }

  resetZeroReference() {
    this.zeroOffset.roll = 0;
    this.zeroOffset.pitch = 0;
    this.zeroOffset.heave = 0;
    this.zeroOffset.yaw = 0;
  }

  computeState(t) {
    const p = this.params;
    const omega = (2 * Math.PI) / Math.max(0.2, p.wavePeriodS);

    // Multi-harmonic wave encounter excitation
    const wave1 = Math.sin(omega * t);
    const wave2 = 0.35 * Math.sin(1.85 * omega * t + 0.6);
    const wave3 = 0.12 * Math.sin(3.1 * omega * t + 1.2);
    const primaryWave = wave1 + wave2 + wave3;

    // Hydrodynamic Response Calculations (RAO scaled)
    // Pitch: Coupled to longitudinal wave slope + slam reaction
    const rawPitch = (primaryWave * 2.85 * (p.waveHeightM / 0.045) +
      this.slamImpulse * 3.20 * Math.sin(12 * t)) +
      (Math.random() - 0.5) * p.noiseLevel * 2.0;

    // Roll: Transverse wave orbital motion + parametric roll resonance
    const rawRoll = (Math.sin(0.48 * omega * t + 1.1) * 3.4 * (p.waveHeightM / 0.045) +
      0.25 * Math.sin(omega * t) * 1.2 +
      this.slamImpulse * 1.8 * Math.sin(8 * t + 0.4)) +
      (Math.random() - 0.5) * p.noiseLevel * 2.5;

    // Heave: Vertical buoyancy immersion response
    const rawHeave = (primaryWave * (p.waveHeightM * 0.85) +
      this.slamImpulse * 0.025 * Math.cos(10 * t)) +
      (Math.random() - 0.5) * p.noiseLevel * 0.005;

    // Yaw / Heading: Slow yaw-checking oscillation around mean heading
    const rawYaw = (p.headingDeg +
      Math.sin(0.18 * omega * t) * 1.6 +
      0.3 * Math.sin(omega * t + 0.8)) +
      (Math.random() - 0.5) * p.noiseLevel * 1.0;

    // Apply zero offsets
    const rollDeg = rawRoll - this.zeroOffset.roll;
    const pitchDeg = rawPitch - this.zeroOffset.pitch;
    const heaveM = rawHeave - this.zeroOffset.heave;
    const yawDeg = ((rawYaw - this.zeroOffset.yaw) % 360 + 360) % 360;

    return {
      rawRoll,
      rawPitch,
      rawHeave,
      rawYaw,
      rollDeg,
      pitchDeg,
      heaveM,
      yawDeg
    };
  }

  step() {
    const dt = 1.0 / this.sampleRateHz;
    this.t += dt;

    // Decay transient slam impulse
    if (this.slamImpulse > 0.001) {
      this.slamImpulse *= this.slamDecay;
    } else {
      this.slamImpulse = 0;
    }

    const state = this.computeState(this.t);
    const nowUs = Number(BigInt(Date.now()) * 1000n);

    const sample = {
      timestampUs: nowUs,
      simTimeS: this.t,
      rollDeg: state.rollDeg,
      pitchDeg: state.pitchDeg,
      heaveM: state.heaveM,
      yawDeg: state.yawDeg,
      // Synthetic raw IMU metrics
      accX: Math.sin(state.pitchDeg * (Math.PI / 180)) * 9.81,
      accY: -Math.sin(state.rollDeg * (Math.PI / 180)) * 9.81,
      accZ: Math.cos(state.rollDeg * (Math.PI / 180)) * 9.81 + (state.heaveM * 4.0),
      gyroX: (state.rollDeg / 5.0),
      gyroY: (state.pitchDeg / 5.0),
      gyroZ: (state.yawDeg / 20.0)
    };

    for (let i = 0; i < this.sampleCallbacks.length; i++) {
      try {
        this.sampleCallbacks[i](sample);
      } catch (err) {
        console.error('[Simulator] Callback error:', err);
      }
    }
  }

  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.timerId = setInterval(() => this.step(), this.intervalMs);
  }

  stop() {
    if (!this.isRunning) return;
    this.isRunning = false;
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }
}

window.marineSimulator = new MarineTelemetrySimulator();
