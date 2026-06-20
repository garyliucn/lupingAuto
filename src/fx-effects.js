/**
 * 录屏炫酷特效：胶片颗粒、调色、扫描线、转场闪光、粒子
 */

export const FX_DEFAULTS = {
  preset: 'cinema',
  cursor: true,
  cursorTrail: true,
  clickRipple: true,
  clickParticles: true,
  filmGrain: true,
  colorGrade: 'cinematic',
  scanlines: false,
  transitionFlash: true,
  ambientParticles: false,
};

export const FX_PRESETS = {
  cinema: {
    preset: 'cinema',
    cursor: true,
    cursorTrail: true,
    clickRipple: true,
    clickParticles: true,
    filmGrain: true,
    colorGrade: 'cinematic',
    scanlines: false,
    transitionFlash: true,
    ambientParticles: false,
    visual: {
      mode: 'cinema', dof: true, vignette: true, tilt3d: true,
      blur: 14, zoom: 1.38, duration: 1100, resetDuration: 950, holdMs: 600, maxTilt: 22,
    },
  },
  neon: {
    preset: 'neon',
    cursor: true,
    cursorTrail: true,
    clickRipple: true,
    clickParticles: true,
    filmGrain: false,
    colorGrade: 'neon',
    scanlines: true,
    transitionFlash: true,
    ambientParticles: true,
    visual: {
      mode: 'cinema', dof: true, vignette: true, tilt3d: true,
      blur: 14, zoom: 1.32, duration: 1000, resetDuration: 900, holdMs: 400,
    },
  },
  cyber: {
    preset: 'cyber',
    cursor: true,
    cursorTrail: true,
    clickRipple: true,
    clickParticles: true,
    filmGrain: true,
    colorGrade: 'cyber',
    scanlines: true,
    transitionFlash: true,
    ambientParticles: true,
    visual: {
      mode: 'cinema', dof: true, vignette: true, tilt3d: true,
      blur: 14, zoom: 1.38, duration: 1100, resetDuration: 950, holdMs: 600, maxTilt: 22,
    },
  },
  clean: {
    preset: 'clean',
    cursor: true,
    cursorTrail: false,
    clickRipple: true,
    clickParticles: false,
    filmGrain: false,
    colorGrade: 'none',
    scanlines: false,
    transitionFlash: false,
    ambientParticles: false,
    visual: {
      mode: 'cinema', dof: true, vignette: false, tilt3d: false,
      blur: 8, zoom: 1.18, duration: 900, resetDuration: 800, holdMs: 300,
    },
  },
};

export function mergeFxConfig(overrides = {}) {
  const preset = overrides.preset && FX_PRESETS[overrides.preset];
  const base = preset ? { ...FX_PRESETS[preset] } : { ...FX_DEFAULTS };
  const merged = { ...base, ...overrides };
  if (merged.visual) {
    merged.visual = { ...(base.visual || {}), ...merged.visual };
  } else if (base.visual) {
    merged.visual = { ...base.visual };
  }
  return merged;
}

function fxOverlayScript() {
  const ROOT_ID = 'luping-fx-root';
  if (document.getElementById(ROOT_ID)) return;

  const cfg = window.__lupingFxConfig || {};

  const style = document.createElement('style');
  style.id = 'luping-fx-style';
  style.textContent = `
    #${ROOT_ID} {
      position: fixed; inset: 0; z-index: 2147483640;
      pointer-events: none; overflow: hidden;
    }
    #${ROOT_ID} .fx-grain {
      position: absolute; inset: -50%;
      width: 200%; height: 200%;
      opacity: 0.07;
      background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
      animation: luping-grain 0.5s steps(2) infinite;
    }
    @keyframes luping-grain {
      0%, 100% { transform: translate(0,0); }
      50% { transform: translate(-2%, -1%); }
    }
    #${ROOT_ID} .fx-grade {
      position: absolute; inset: 0;
      mix-blend-mode: overlay;
      opacity: 0.35;
      transition: opacity 0.6s ease;
    }
    #${ROOT_ID} .fx-grade.cinematic {
      background: linear-gradient(135deg, rgba(255,160,80,0.15), rgba(80,140,255,0.12));
    }
    #${ROOT_ID} .fx-grade.neon {
      background: linear-gradient(160deg, rgba(236,72,153,0.2), rgba(34,211,238,0.18), rgba(99,102,241,0.15));
      mix-blend-mode: screen;
      opacity: 0.45;
    }
    #${ROOT_ID} .fx-grade.cyber {
      background: linear-gradient(180deg, rgba(0,255,200,0.08), rgba(255,0,128,0.1));
      mix-blend-mode: color-dodge;
      opacity: 0.3;
    }
    #${ROOT_ID} .fx-scanlines {
      position: absolute; inset: 0;
      background: repeating-linear-gradient(
        0deg,
        transparent,
        transparent 2px,
        rgba(0,0,0,0.12) 2px,
        rgba(0,0,0,0.12) 4px
      );
      opacity: 0.35;
    }
    #${ROOT_ID} .fx-ambient {
      position: absolute; inset: 0;
    }
    .luping-ambient-dot {
      position: absolute;
      width: 4px; height: 4px;
      border-radius: 50%;
      background: rgba(120, 200, 255, 0.6);
      box-shadow: 0 0 8px rgba(120, 200, 255, 0.8);
      animation: luping-float 4s ease-in-out infinite;
    }
    @keyframes luping-float {
      0%, 100% { transform: translateY(0) scale(1); opacity: 0.3; }
      50% { transform: translateY(-20px) scale(1.3); opacity: 0.8; }
    }
    .luping-flash-overlay {
      position: fixed; inset: 0; z-index: 2147483644;
      pointer-events: none;
      background: radial-gradient(circle, rgba(255,255,255,0.55) 0%, transparent 70%);
      opacity: 0;
      animation: luping-flash-in 0.45s ease-out forwards;
    }
    @keyframes luping-flash-in {
      0% { opacity: 0.7; }
      100% { opacity: 0; }
    }
    .luping-cursor-trail {
      position: absolute; width: 8px; height: 8px;
      border-radius: 50%;
      background: rgba(96, 165, 250, 0.7);
      box-shadow: 0 0 10px rgba(59, 130, 246, 0.8);
      pointer-events: none;
      animation: luping-trail-fade 0.5s ease-out forwards;
    }
    .luping-particle {
      position: absolute; width: 5px; height: 5px;
      border-radius: 50%;
      pointer-events: none;
      animation: luping-particle-fly 0.55s cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    @keyframes luping-trail-fade {
      0% { opacity: 0.8; transform: scale(1); }
      100% { opacity: 0; transform: scale(0.2); }
    }
    @keyframes luping-particle-fly {
      0% { opacity: 1; transform: translate(0,0) scale(1); }
      100% { opacity: 0; transform: translate(var(--px), var(--py)) scale(0); }
    }
    #luping-cursor.neon-mode {
      filter: drop-shadow(0 0 8px rgba(34,211,238,0.9)) drop-shadow(0 0 16px rgba(236,72,153,0.6));
    }
    #luping-cursor.neon-mode::after {
      content: '';
      position: absolute;
      inset: -6px;
      border-radius: 50%;
      border: 2px solid rgba(34,211,238,0.5);
      animation: luping-neon-pulse 1.2s ease-in-out infinite;
    }
    @keyframes luping-neon-pulse {
      0%, 100% { opacity: 0.4; transform: scale(1); }
      50% { opacity: 1; transform: scale(1.15); }
    }
  `;
  document.documentElement.appendChild(style);

  const root = document.createElement('div');
  root.id = ROOT_ID;

  if (cfg.filmGrain) {
    const grain = document.createElement('div');
    grain.className = 'fx-grain';
    root.appendChild(grain);
  }

  if (cfg.colorGrade && cfg.colorGrade !== 'none') {
    const grade = document.createElement('div');
    grade.className = `fx-grade ${cfg.colorGrade}`;
    root.appendChild(grade);
  }

  if (cfg.scanlines) {
    const scan = document.createElement('div');
    scan.className = 'fx-scanlines';
    root.appendChild(scan);
  }

  if (cfg.ambientParticles) {
    const amb = document.createElement('div');
    amb.className = 'fx-ambient';
    for (let i = 0; i < 18; i++) {
      const dot = document.createElement('div');
      dot.className = 'luping-ambient-dot';
      dot.style.left = `${Math.random() * 100}%`;
      dot.style.top = `${Math.random() * 100}%`;
      dot.style.animationDelay = `${Math.random() * 4}s`;
      dot.style.animationDuration = `${3 + Math.random() * 3}s`;
      amb.appendChild(dot);
    }
    root.appendChild(amb);
  }

  document.body.appendChild(root);

  window.__lupingFx = {
    flash() {
      if (!cfg.transitionFlash) return;
      const el = document.createElement('div');
      el.className = 'luping-flash-overlay';
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 500);
    },
    trail(x, y) {
      if (!cfg.cursorTrail) return;
      const t = document.createElement('div');
      t.className = 'luping-cursor-trail';
      t.style.left = `${x - 4}px`;
      t.style.top = `${y - 4}px`;
      document.getElementById('luping-cursor-layer')?.appendChild(t);
      setTimeout(() => t.remove(), 500);
    },
    particles(x, y) {
      if (!cfg.clickParticles) return;
      const layer = document.getElementById('luping-cursor-layer');
      if (!layer) return;
      const colors = ['#60a5fa', '#34d399', '#f472b6', '#a78bfa', '#22d3ee'];
      for (let i = 0; i < 10; i++) {
        const p = document.createElement('div');
        p.className = 'luping-particle';
        const angle = (Math.PI * 2 * i) / 10;
        const dist = 30 + Math.random() * 25;
        p.style.left = `${x}px`;
        p.style.top = `${y}px`;
        p.style.background = colors[i % colors.length];
        p.style.setProperty('--px', `${Math.cos(angle) * dist}px`);
        p.style.setProperty('--py', `${Math.sin(angle) * dist}px`);
        p.style.boxShadow = `0 0 6px ${colors[i % colors.length]}`;
        layer.appendChild(p);
        setTimeout(() => p.remove(), 600);
      }
    },
  };
}

/**
 * @param {import('playwright').Page} page
 * @param {object} [effects]
 */
export async function setupRecordingFx(page, effects = {}) {
  const cfg = mergeFxConfig(effects);
  await page.addInitScript((config) => {
    window.__lupingFxConfig = config;
  }, cfg);
  await page.evaluate((config) => {
    window.__lupingFxConfig = config;
  }, cfg);
  await page.addInitScript(fxOverlayScript);
  await page.evaluate(fxOverlayScript);
  return cfg;
}

export async function playFocusFlash(page) {
  await page.evaluate(() => window.__lupingFx?.flash());
}

export async function reinjectFx(page, effects) {
  await setupRecordingFx(page, effects);
}
