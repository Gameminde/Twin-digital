/**
 * ============================================================================
 * 2026 HIGH-PERFORMANCE MULTI-CHANNEL TELEMETRY WAVEFORM ENGINE
 * SBG Ops Dashboard — Marine Digital Twins & Towing Tank Test Benches
 * ============================================================================
 * - Zero-GC Float64Array Ring Buffer
 * - MinMax Peak-Preserving Decimation at 60 FPS
 * - Symmetric Auto-Scaling with Centered Zero Reference Dashed Line
 * - Sub-pixel HiDPI Canvas 2D rendering
 * - Pause / Resume & Time Windowing (10s, 30s, 60s, 120s)
 */

class TelemetryRingBuffer {
  constructor(capacity = 36000) { // Holds 15 minutes of 40 Hz data
    this.capacity = capacity;
    this.timestamps = new Float64Array(capacity);
    this.roll = new Float64Array(capacity);
    this.pitch = new Float64Array(capacity);
    this.heave = new Float64Array(capacity);
    this.yaw = new Float64Array(capacity);

    this.head = 0;
    this.count = 0;
  }

  push(timestampUs, rollDeg, pitchDeg, heaveM, yawDeg) {
    const idx = this.head;
    this.timestamps[idx] = timestampUs;
    this.roll[idx] = rollDeg;
    this.pitch[idx] = pitchDeg;
    this.heave[idx] = heaveM;
    this.yaw[idx] = yawDeg;

    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) {
      this.count++;
    }
  }

  getLatestSample() {
    if (this.count === 0) return null;
    const latestIdx = (this.head - 1 + this.capacity) % this.capacity;
    return {
      timestampUs: this.timestamps[latestIdx],
      roll: this.roll[latestIdx],
      pitch: this.pitch[latestIdx],
      heave: this.heave[latestIdx],
      yaw: this.yaw[latestIdx]
    };
  }

  clear() {
    this.head = 0;
    this.count = 0;
  }
}

class TelemetryWaveformEngine {
  constructor() {
    this.buffer = new TelemetryRingBuffer(48000);
    this.windowSeconds = 30; // Default 30s window
    this.isPaused = false;
    this.frozenTimestampUs = null;

    // Channel configurations
    this.channels = {
      roll: {
        id: 'roll',
        name: 'Roll (φ)',
        unit: '°',
        tokenKey: 'curveRoll',
        color: '#075985',
        isSymmetric: true,
        minSpan: 4.0, // ±4.0° min scale
        precision: 2,
        canvasId: 'canvas-roll',
        badgeId: 'val-roll'
      },
      pitch: {
        id: 'pitch',
        name: 'Pitch (θ)',
        unit: '°',
        tokenKey: 'curvePitch',
        color: '#9a3412',
        isSymmetric: true,
        minSpan: 3.0, // ±3.0° min scale
        precision: 2,
        canvasId: 'canvas-pitch',
        badgeId: 'val-pitch'
      },
      heave: {
        id: 'heave',
        name: 'Heave (z)',
        unit: 'm',
        tokenKey: 'curveHeave',
        color: '#065f46',
        isSymmetric: true,
        minSpan: 0.08, // ±80mm min scale
        precision: 3,
        canvasId: 'canvas-heave',
        badgeId: 'val-heave'
      },
      yaw: {
        id: 'yaw',
        name: 'Yaw / Heading (ψ)',
        unit: '°',
        tokenKey: 'curveYaw',
        color: '#5b21b6',
        isSymmetric: false,
        minSpan: 360,
        precision: 1,
        canvasId: 'canvas-yaw',
        badgeId: 'val-yaw'
      }
    };

    this.canvases = {};
    this.contexts = {};
    this.badges = {};
    this.isInitialized = false;

    // Live hover inspector
    this.hoverState = {
      active: false,
      normalizedX: 0,
      targetChannel: null
    };

    this.updateThemeColors();
    window.addEventListener('themechange', () => this.updateThemeColors());
  }

  initCanvases() {
    Object.keys(this.channels).forEach(key => {
      const ch = this.channels[key];
      const cvs = document.getElementById(ch.canvasId);
      const badge = document.getElementById(ch.badgeId);

      if (cvs) {
        this.canvases[key] = cvs;
        this.contexts[key] = cvs.getContext('2d', { alpha: false });
        this.badges[key] = badge;

        // Attach hover tracking
        cvs.addEventListener('mousemove', (e) => this.handleMouseMove(e, key));
        cvs.addEventListener('mouseleave', () => this.handleMouseLeave());
      }
    });

    this.handleResize();
    window.addEventListener('resize', () => this.handleResize());
    this.isInitialized = true;
    this.startRenderLoop();
  }

  updateThemeColors() {
    if (window.themeManager) {
      const tokens = window.themeManager.getComputedTokens();
      if (tokens.curveRoll) this.channels.roll.color = tokens.curveRoll;
      if (tokens.curvePitch) this.channels.pitch.color = tokens.curvePitch;
      if (tokens.curveHeave) this.channels.heave.color = tokens.curveHeave;
      if (tokens.curveYaw) this.channels.yaw.color = tokens.curveYaw;
      this.gridColor = tokens.graphGrid || '#e2e8f0';
      this.zeroColor = tokens.graphZero || '#94a3b8';
      this.bgColor = tokens.graphBg || '#ffffff';
      this.textColor = tokens.textMuted || '#475569';
    }
  }

  handleResize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    Object.keys(this.canvases).forEach(key => {
      const cvs = this.canvases[key];
      if (!cvs) return;
      const rect = cvs.getBoundingClientRect();
      const w = Math.floor(rect.width);
      const h = Math.floor(rect.height);
      if (w > 0 && h > 0) {
        cvs.width = Math.round(w * dpr);
        cvs.height = Math.round(h * dpr);
        const ctx = this.contexts[key];
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    });
  }

  handleMouseMove(e, channelKey) {
    const cvs = this.canvases[channelKey];
    if (!cvs) return;
    const rect = cvs.getBoundingClientRect();
    const x = e.clientX - rect.left;
    this.hoverState = {
      active: true,
      normalizedX: Math.max(0, Math.min(1, x / rect.width)),
      targetChannel: channelKey
    };
  }

  handleMouseLeave() {
    this.hoverState.active = false;
  }

  pushSample(sample) {
    this.buffer.push(
      sample.timestampUs,
      sample.rollDeg,
      sample.pitchDeg,
      sample.heaveM,
      sample.yawDeg
    );
  }

  setWindowSeconds(sec) {
    this.windowSeconds = sec;
    document.querySelectorAll('.window-btn').forEach(btn => {
      if (parseInt(btn.dataset.window, 10) === sec) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });
  }

  togglePause() {
    this.isPaused = !this.isPaused;
    if (this.isPaused) {
      const latest = this.buffer.getLatestSample();
      this.frozenTimestampUs = latest ? latest.timestampUs : Date.now() * 1000;
    } else {
      this.frozenTimestampUs = null;
    }
    return this.isPaused;
  }

  /**
   * Peak-Preserving MinMax Decimation & Canvas 2D Plotter
   */
  renderChannel(channelKey, endTimestampUs, windowUs) {
    const cvs = this.canvases[channelKey];
    const ctx = this.contexts[channelKey];
    const ch = this.channels[channelKey];
    if (!cvs || !ctx || this.buffer.count === 0) return;

    const rect = cvs.getBoundingClientRect();
    const W = rect.width;
    const H = rect.height;
    if (W <= 0 || H <= 0) return;

    // Background fill
    ctx.fillStyle = this.bgColor || '#ffffff';
    ctx.fillRect(0, 0, W, H);

    const startTimestampUs = endTimestampUs - windowUs;
    const arrayData = this.buffer[channelKey];
    const timestamps = this.buffer.timestamps;
    const N = this.buffer.count;
    const cap = this.buffer.capacity;
    const head = this.buffer.head;

    // Collect visible samples in time window
    const startIndexOffset = (head - N + cap) % cap;
    let minVal = Infinity;
    let maxVal = -Infinity;
    let visiblePoints = [];

    for (let i = 0; i < N; i++) {
      const idx = (startIndexOffset + i) % cap;
      const t = timestamps[idx];
      if (t >= startTimestampUs && t <= endTimestampUs) {
        const val = arrayData[idx];
        visiblePoints.push({ t, val });
        if (val < minVal) minVal = val;
        if (val > maxVal) maxVal = val;
      }
    }

    if (visiblePoints.length === 0) {
      const latest = this.buffer.getLatestSample();
      if (latest) {
        const v = latest[channelKey];
        visiblePoints.push({ t: endTimestampUs, val: v });
        minVal = v;
        maxVal = v;
      } else {
        return;
      }
    }

    // Determine Vertical Scaling
    let yMin, yMax;
    if (ch.isSymmetric) {
      const peak = Math.max(Math.abs(minVal), Math.abs(maxVal));
      const span = Math.max(ch.minSpan, peak * 1.25);
      yMin = -span;
      yMax = span;
    } else {
      // Yaw channel: 0 to 360 or dynamic range
      yMin = Math.max(0, Math.floor(minVal / 45) * 45);
      yMax = Math.min(360, Math.ceil(maxVal / 45) * 45 + 15);
      if (yMax - yMin < 45) {
        yMax = yMin + 45;
      }
    }

    // Grid lines & Axis ticks
    ctx.strokeStyle = this.gridColor || '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();

    // Horizontal grid
    const numYDivisions = 4;
    for (let g = 1; g < numYDivisions; g++) {
      const gy = (H / numYDivisions) * g;
      ctx.moveTo(0, gy);
      ctx.lineTo(W, gy);
    }

    // Vertical time grid (5s or 10s intervals)
    const timeStepUs = (windowUs / 6);
    const firstGridTime = Math.ceil(startTimestampUs / timeStepUs) * timeStepUs;
    for (let gt = firstGridTime; gt < endTimestampUs; gt += timeStepUs) {
      const gx = ((gt - startTimestampUs) / windowUs) * W;
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, H);
    }
    ctx.stroke();

    // Centered Zero Reference Dashed Line (for symmetric channels)
    if (ch.isSymmetric) {
      const zeroY = H * (1 - (0 - yMin) / (yMax - yMin));
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = this.zeroColor || '#94a3b8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, zeroY);
      ctx.lineTo(W, zeroY);
      ctx.stroke();
      ctx.restore();

      // Zero label badge
      ctx.fillStyle = this.textColor || '#64748b';
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillText('0.00', 6, zeroY - 4);
    }

    // Scale boundaries labels
    ctx.fillStyle = this.textColor || '#64748b';
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillText(`${yMax > 0 && ch.isSymmetric ? '+' : ''}${yMax.toFixed(ch.precision)}${ch.unit}`, 6, 12);
    ctx.fillText(`${yMin > 0 && ch.isSymmetric ? '+' : ''}${yMin.toFixed(ch.precision)}${ch.unit}`, 6, H - 4);

    // MinMax Peak-Preserving Decimation Algorithm
    const numBuckets = Math.max(10, Math.floor(W));
    const bucketTimeUs = windowUs / numBuckets;
    const decimatedPoints = [];

    let currentBucket = 0;
    let bMin = Infinity, bMax = -Infinity;
    let bMinPoint = null, bMaxPoint = null;
    let bFirst = null, bLast = null;

    for (let i = 0; i < visiblePoints.length; i++) {
      const pt = visiblePoints[i];
      const bucketIdx = Math.floor((pt.t - startTimestampUs) / bucketTimeUs);

      if (bucketIdx !== currentBucket) {
        if (bFirst) {
          decimatedPoints.push(bFirst);
          if (bMinPoint && bMinPoint !== bFirst && bMinPoint !== bLast) decimatedPoints.push(bMinPoint);
          if (bMaxPoint && bMaxPoint !== bFirst && bMaxPoint !== bLast && bMaxPoint !== bMinPoint) decimatedPoints.push(bMaxPoint);
          if (bLast && bLast !== bFirst) decimatedPoints.push(bLast);
        }
        currentBucket = bucketIdx;
        bFirst = pt;
        bLast = pt;
        bMin = pt.val;
        bMax = pt.val;
        bMinPoint = pt;
        bMaxPoint = pt;
      } else {
        bLast = pt;
        if (pt.val < bMin) {
          bMin = pt.val;
          bMinPoint = pt;
        }
        if (pt.val > bMax) {
          bMax = pt.val;
          bMaxPoint = pt;
        }
      }
    }
    if (bFirst) {
      decimatedPoints.push(bFirst);
      if (bMinPoint && bMinPoint !== bFirst && bMinPoint !== bLast) decimatedPoints.push(bMinPoint);
      if (bMaxPoint && bMaxPoint !== bFirst && bMaxPoint !== bLast && bMaxPoint !== bMinPoint) decimatedPoints.push(bMaxPoint);
      if (bLast && bLast !== bFirst) decimatedPoints.push(bLast);
    }

    // Render Decimated Telemetry Curve
    if (decimatedPoints.length > 0) {
      ctx.strokeStyle = ch.color;
      ctx.lineWidth = 1.8;
      ctx.lineJoin = 'round';
      ctx.beginPath();

      for (let i = 0; i < decimatedPoints.length; i++) {
        const pt = decimatedPoints[i];
        const px = ((pt.t - startTimestampUs) / windowUs) * W;
        const py = H * (1 - (pt.val - yMin) / (yMax - yMin));

        if (i === 0) {
          ctx.moveTo(px, py);
        } else {
          // Special wrap handling for yaw channel
          if (channelKey === 'yaw' && Math.abs(pt.val - decimatedPoints[i - 1].val) > 180) {
            ctx.moveTo(px, py);
          } else {
            ctx.lineTo(px, py);
          }
        }
      }
      ctx.stroke();

      // Current sample highlight point
      const lastPt = decimatedPoints[decimatedPoints.length - 1];
      const curX = ((lastPt.t - startTimestampUs) / windowUs) * W;
      const curY = H * (1 - (lastPt.val - yMin) / (yMax - yMin));

      ctx.fillStyle = ch.color;
      ctx.beginPath();
      ctx.arc(curX, curY, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hover Inspector Crosshair & Tooltip
    if (this.hoverState.active) {
      const hoverX = this.hoverState.normalizedX * W;
      const hoverTimeUs = startTimestampUs + this.hoverState.normalizedX * windowUs;

      ctx.save();
      ctx.strokeStyle = this.zeroColor || '#94a3b8';
      ctx.setLineDash([2, 2]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hoverX, 0);
      ctx.lineTo(hoverX, H);
      ctx.stroke();
      ctx.restore();

      // Find closest sample
      let closestPt = null;
      let minDiff = Infinity;
      for (let i = 0; i < visiblePoints.length; i++) {
        const diff = Math.abs(visiblePoints[i].t - hoverTimeUs);
        if (diff < minDiff) {
          minDiff = diff;
          closestPt = visiblePoints[i];
        }
      }

      if (closestPt) {
        const hY = H * (1 - (closestPt.val - yMin) / (yMax - yMin));
        ctx.fillStyle = ch.color;
        ctx.beginPath();
        ctx.arc(hoverX, hY, 4, 0, Math.PI * 2);
        ctx.fill();

        // Tooltip pill
        const sign = closestPt.val >= 0 && ch.isSymmetric ? '+' : '';
        const text = `${sign}${closestPt.val.toFixed(ch.precision)} ${ch.unit}`;
        ctx.font = 'bold 11px "JetBrains Mono", monospace';
        const tw = ctx.measureText(text).width + 12;
        const tx = Math.min(W - tw - 4, Math.max(4, hoverX - tw / 2));
        const ty = Math.max(18, hY - 10);

        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.beginPath();
        ctx.roundRect(tx, ty - 14, tw, 18, 4);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.fillText(text, tx + 6, ty);
      }
    }
  }

  updateBadges() {
    const latest = this.buffer.getLatestSample();
    if (!latest) return;

    Object.keys(this.channels).forEach(key => {
      const ch = this.channels[key];
      const badge = this.badges[key];
      if (badge) {
        const val = latest[key];
        const sign = val >= 0 && ch.isSymmetric ? '+' : '';
        badge.textContent = `${sign}${val.toFixed(ch.precision)} ${ch.unit}`;
        badge.style.color = ch.color;
      }
    });
  }

  startRenderLoop() {
    const render = () => {
      const nowUs = Number(BigInt(Date.now()) * 1000n);
      const endTimestampUs = this.isPaused && this.frozenTimestampUs !== null
        ? this.frozenTimestampUs
        : nowUs;
      const windowUs = this.windowSeconds * 1000000;

      Object.keys(this.channels).forEach(key => {
        this.renderChannel(key, endTimestampUs, windowUs);
      });

      this.updateBadges();
      requestAnimationFrame(render);
    };
    requestAnimationFrame(render);
  }
}

window.telemetryEngine = new TelemetryWaveformEngine();
