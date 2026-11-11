/**
 * ============================================================================
 * 2026 SCIENTIFIC DESIGN SYSTEM — THEME MANAGER
 * SBG Ops Dashboard — Marine Digital Twins & Towing Tank Test Benches
 * ============================================================================
 */

class ThemeManager {
  constructor() {
    this.currentTheme = 'light';
    this.listeners = [];
    this.init();
  }

  init() {
    try {
      const savedTheme = localStorage.getItem('sbg_ops_theme');
      if (savedTheme && ['light', 'slate', 'platinum'].includes(savedTheme)) {
        this.setTheme(savedTheme, false);
      } else {
        this.setTheme('light', false);
      }
    } catch (e) {
      this.setTheme('light', false);
    }
  }

  setTheme(themeId, save = true) {
    if (!['light', 'slate', 'platinum'].includes(themeId)) {
      console.warn(`[ThemeManager] Unknown theme: ${themeId}, falling back to light`);
      themeId = 'light';
    }

    this.currentTheme = themeId;
    if (themeId === 'light') {
      document.documentElement.removeAttribute('data-theme');
    } else {
      document.documentElement.setAttribute('data-theme', themeId);
    }

    if (save) {
      try {
        localStorage.setItem('sbg_ops_theme', themeId);
      } catch (e) {
        // LocalStorage disabled or quota exceeded
      }
    }

    // Update active UI buttons
    document.querySelectorAll('.theme-pill-btn').forEach(btn => {
      if (btn.dataset.theme === themeId) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });

    const tokens = this.getComputedTokens();
    const event = new CustomEvent('themechange', {
      detail: {
        theme: themeId,
        tokens: tokens
      }
    });
    window.dispatchEvent(event);

    this.listeners.forEach(cb => {
      try { cb(themeId, tokens); } catch (err) { console.error(err); }
    });
  }

  getComputedTokens() {
    const style = getComputedStyle(document.documentElement);
    return {
      bgApp: style.getPropertyValue('--bg-app').trim(),
      bgPanel: style.getPropertyValue('--bg-panel').trim(),
      bgSubtle: style.getPropertyValue('--bg-subtle').trim(),
      borderMain: style.getPropertyValue('--border-main').trim(),
      textPrimary: style.getPropertyValue('--text-primary').trim(),
      textSecondary: style.getPropertyValue('--text-secondary').trim(),
      textMuted: style.getPropertyValue('--text-muted').trim(),
      accentPrimary: style.getPropertyValue('--accent-primary').trim(),
      curveRoll: style.getPropertyValue('--curve-roll').trim(),
      curvePitch: style.getPropertyValue('--curve-pitch').trim(),
      curveHeave: style.getPropertyValue('--curve-heave').trim(),
      curveYaw: style.getPropertyValue('--curve-yaw').trim(),
      graphBg: style.getPropertyValue('--graph-bg').trim(),
      graphGrid: style.getPropertyValue('--graph-grid').trim(),
      graphZero: style.getPropertyValue('--graph-zero').trim(),
      threeClearColor: parseInt(style.getPropertyValue('--3d-clear-color').trim(), 16),
      threeAmbientSky: parseInt(style.getPropertyValue('--3d-ambient-sky').trim(), 16),
      threeAmbientGround: parseInt(style.getPropertyValue('--3d-ambient-ground').trim(), 16),
      threeWaterTint: parseInt(style.getPropertyValue('--3d-water-tint').trim(), 16),
      threeFloorGrid: parseInt(style.getPropertyValue('--3d-floor-grid').trim(), 16),
    };
  }

  onThemeChange(callback) {
    if (typeof callback === 'function') {
      this.listeners.push(callback);
    }
  }
}

window.themeManager = new ThemeManager();
