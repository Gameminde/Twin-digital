/**
 * ============================================================================
 * 2026 STANDALONE PROTOTYPE HUB — APPLICATION CONTROLLER
 * SBG Ops Dashboard — Marine Digital Twins & Towing Tank Test Benches
 * ============================================================================
 */

class StandalonePrototypeHub {
  constructor() {
    this.isRecording = false;
    this.recordingStartTime = null;
    this.recordingTimerId = null;
    this.recordedSamples = [];

    // Live statistics accumulators
    this.stats = {
      maxRoll: 0,
      maxPitch: 0,
      sumSqHeave: 0,
      sampleCount: 0,
      lastFpsCheck: performance.now(),
      frames: 0,
      fps: 60
    };

    window.addEventListener('DOMContentLoaded', () => this.init());
  }

  init() {
    console.log('[Hub] Initializing 2026 Marine Digital Twin Standalone Hub...');

    // 1. Initialize Telemetry Canvases
    if (window.telemetryEngine) {
      window.telemetryEngine.initCanvases();
    }

    // 2. Wire Simulator to 3D Digital Twin & 2D Waveforms
    if (window.marineSimulator) {
      window.marineSimulator.onSample((sample) => {
        // Forward to Telemetry Canvas Engine
        if (window.telemetryEngine) {
          window.telemetryEngine.pushSample(sample);
        }

        // Forward to 3D Three.js Digital Twin Viewport
        if (window.twinViewport3D) {
          window.twinViewport3D.updateMotion(
            sample.rollDeg,
            sample.pitchDeg,
            sample.heaveM,
            sample.yawDeg
          );
        }

        // Accumulate statistics
        this.updateStats(sample);

        // Record if active
        if (this.isRecording) {
          this.recordedSamples.push(sample);
        }
      });

      // Start 40 Hz simulator
      window.marineSimulator.start();
    }

    // 3. Bind UI Interactivity
    this.bindThemeControls();
    this.bindCameraPresets();
    this.bindTelemetryControls();
    this.bindSimulationSliders();
    this.bindSessionControls();

    // 4. Start FPS Monitor
    this.startFpsMonitor();

    console.log('[Hub] Ready — 40 Hz IMU Stream Active, 60 FPS Digital Twin Synced.');
  }

  bindThemeControls() {
    document.querySelectorAll('.theme-pill-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const themeId = btn.dataset.theme;
        if (window.themeManager) {
          window.themeManager.setTheme(themeId);
        }
      });
    });
  }

  bindCameraPresets() {
    document.querySelectorAll('.cam-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const presetKey = btn.dataset.preset;
        if (window.twinViewport3D) {
          window.twinViewport3D.setCameraPreset(presetKey);
        }
      });
    });
  }

  bindTelemetryControls() {
    // Time window selector
    document.querySelectorAll('.window-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const winSec = parseInt(btn.dataset.window, 10);
        if (window.telemetryEngine) {
          window.telemetryEngine.setWindowSeconds(winSec);
        }
      });
    });

    // Pause / Resume toggle
    const pauseBtn = document.getElementById('btn-pause-resume');
    if (pauseBtn) {
      pauseBtn.addEventListener('click', () => {
        if (window.telemetryEngine) {
          const paused = window.telemetryEngine.togglePause();
          pauseBtn.textContent = paused ? 'Resume Waveforms' : 'Pause Waveforms';
          pauseBtn.classList.toggle('btn-primary', paused);
        }
      });
    }
  }

  bindSimulationSliders() {
    const waveHSlider = document.getElementById('slider-wave-height');
    const waveHVal = document.getElementById('val-wave-height');
    if (waveHSlider && waveHVal) {
      waveHSlider.addEventListener('input', (e) => {
        const valMm = parseFloat(e.target.value);
        const valM = valMm / 1000;
        waveHVal.textContent = `${valMm.toFixed(0)} mm`;
        if (window.marineSimulator) {
          window.marineSimulator.setParameters({ waveHeightM: valM });
        }
        if (window.twinViewport3D) {
          window.twinViewport3D.waveHeightM = valM;
        }
      });
    }

    const waveTSlider = document.getElementById('slider-wave-period');
    const waveTVal = document.getElementById('val-wave-period');
    if (waveTSlider && waveTVal) {
      waveTSlider.addEventListener('input', (e) => {
        const valS = parseFloat(e.target.value);
        waveTVal.textContent = `${valS.toFixed(2)} s`;
        if (window.marineSimulator) {
          window.marineSimulator.setParameters({ wavePeriodS: valS });
        }
        if (window.twinViewport3D) {
          window.twinViewport3D.wavePeriodS = valS;
        }
      });
    }

    const speedSlider = document.getElementById('slider-vessel-speed');
    const speedVal = document.getElementById('val-vessel-speed');
    if (speedSlider && speedVal) {
      speedSlider.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        speedVal.textContent = `${val.toFixed(2)} m/s`;
        if (window.marineSimulator) {
          window.marineSimulator.setParameters({ vesselSpeedMs: val });
        }
      });
    }

    // Slam impulse event trigger
    const slamBtn = document.getElementById('btn-trigger-slam');
    if (slamBtn) {
      slamBtn.addEventListener('click', () => {
        if (window.marineSimulator) {
          window.marineSimulator.triggerSlamEvent(1.2);
        }
      });
    }

    // Visual zero capture and reset
    const zeroCaptureBtn = document.getElementById('btn-zero-capture');
    if (zeroCaptureBtn) {
      zeroCaptureBtn.addEventListener('click', () => {
        if (window.marineSimulator) {
          window.marineSimulator.captureZeroReference();
        }
      });
    }

    const zeroResetBtn = document.getElementById('btn-zero-reset');
    if (zeroResetBtn) {
      zeroResetBtn.addEventListener('click', () => {
        if (window.marineSimulator) {
          window.marineSimulator.resetZeroReference();
        }
      });
    }
  }

  bindSessionControls() {
    const recordBtn = document.getElementById('btn-record');
    const timerDisplay = document.getElementById('session-timer');
    const timerDot = document.getElementById('timer-dot');

    if (recordBtn) {
      recordBtn.addEventListener('click', () => {
        this.isRecording = !this.isRecording;
        if (this.isRecording) {
          this.recordedSamples = [];
          this.recordingStartTime = performance.now();
          recordBtn.textContent = 'STOP RECORDING';
          recordBtn.classList.add('recording');
          if (timerDot) timerDot.classList.add('active');

          this.recordingTimerId = setInterval(() => {
            const elapsedMs = performance.now() - this.recordingStartTime;
            const totalSec = Math.floor(elapsedMs / 1000);
            const m = String(Math.floor(totalSec / 60)).padStart(2, '0');
            const s = String(totalSec % 60).padStart(2, '0');
            const ms = String(Math.floor((elapsedMs % 1000) / 10)).padStart(2, '0');
            if (timerDisplay) timerDisplay.textContent = `${m}:${s}.${ms}`;
          }, 50);
        } else {
          recordBtn.textContent = 'START RECORDING';
          recordBtn.classList.remove('recording');
          if (timerDot) timerDot.classList.remove('active');
          if (this.recordingTimerId) {
            clearInterval(this.recordingTimerId);
            this.recordingTimerId = null;
          }
        }
      });
    }

    // CSV Session Export
    const exportBtn = document.getElementById('btn-export-csv');
    if (exportBtn) {
      exportBtn.addEventListener('click', () => this.exportCsvData());
    }
  }

  updateStats(sample) {
    this.stats.sampleCount++;
    if (Math.abs(sample.rollDeg) > this.stats.maxRoll) {
      this.stats.maxRoll = Math.abs(sample.rollDeg);
    }
    if (Math.abs(sample.pitchDeg) > this.stats.maxPitch) {
      this.stats.maxPitch = Math.abs(sample.pitchDeg);
    }
    this.stats.sumSqHeave += sample.heaveM * sample.heaveM;

    // Update UI Stats every 10 samples (4 Hz update)
    if (this.stats.sampleCount % 10 === 0) {
      const elRoll = document.getElementById('stat-max-roll');
      const elPitch = document.getElementById('stat-max-pitch');
      const elHeaveRms = document.getElementById('stat-rms-heave');
      const elCount = document.getElementById('stat-sample-count');

      if (elRoll) elRoll.textContent = `±${this.stats.maxRoll.toFixed(2)}°`;
      if (elPitch) elPitch.textContent = `±${this.stats.maxPitch.toFixed(2)}°`;
      if (elHeaveRms) {
        const rmsM = Math.sqrt(this.stats.sumSqHeave / this.stats.sampleCount);
        elHeaveRms.textContent = `${(rmsM * 1000).toFixed(1)} mm`;
      }
      if (elCount) elCount.textContent = `${this.stats.sampleCount}`;
    }
  }

  startFpsMonitor() {
    const fpsBadge = document.getElementById('hud-fps-val');
    const updateFps = () => {
      this.stats.frames++;
      const now = performance.now();
      if (now - this.stats.lastFpsCheck >= 1000) {
        this.stats.fps = Math.round((this.stats.frames * 1000) / (now - this.stats.lastFpsCheck));
        this.stats.frames = 0;
        this.stats.lastFpsCheck = now;
        if (fpsBadge) fpsBadge.textContent = `${this.stats.fps} FPS`;
      }
      requestAnimationFrame(updateFps);
    };
    requestAnimationFrame(updateFps);
  }

  exportCsvData() {
    const samples = this.recordedSamples.length > 0
      ? this.recordedSamples
      : this.getRecentRingBufferData();

    if (samples.length === 0) {
      alert('No telemetry data available to export.');
      return;
    }

    let csvContent = 'TimestampUs,SimTimeS,RollDeg,PitchDeg,HeaveM,YawDeg,AccX,AccY,AccZ,GyroX,GyroY,GyroZ\n';
    samples.forEach(s => {
      csvContent += `${s.timestampUs},${(s.simTimeS || 0).toFixed(4)},${s.rollDeg.toFixed(4)},${s.pitchDeg.toFixed(4)},${s.heaveM.toFixed(5)},${s.yawDeg.toFixed(3)},${s.accX.toFixed(4)},${s.accY.toFixed(4)},${s.accZ.toFixed(4)},${s.gyroX.toFixed(4)},${s.gyroY.toFixed(4)},${s.gyroZ.toFixed(4)}\n`;
    });

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `sbg_marine_telemetry_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  getRecentRingBufferData() {
    if (!window.telemetryEngine || !window.telemetryEngine.buffer) return [];
    const buf = window.telemetryEngine.buffer;
    const list = [];
    const N = buf.count;
    const cap = buf.capacity;
    const startIdx = (buf.head - N + cap) % cap;

    for (let i = 0; i < N; i++) {
      const idx = (startIdx + i) % cap;
      list.push({
        timestampUs: buf.timestamps[idx],
        simTimeS: i * 0.025,
        rollDeg: buf.roll[idx],
        pitchDeg: buf.pitch[idx],
        heaveM: buf.heave[idx],
        yawDeg: buf.yaw[idx],
        accX: 0, accY: 0, accZ: 9.81, gyroX: 0, gyroY: 0, gyroZ: 0
      });
    }
    return list;
  }
}

window.appHub = new StandalonePrototypeHub();
