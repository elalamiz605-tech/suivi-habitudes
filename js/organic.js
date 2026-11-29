// Fond « formes organiques » : trois taches de couleur douces (indigo, corail, violet) qui se déforment
// et dérivent lentement. Même interface que scene.js : setRoute, setProgress, burst, setMood, setTheme, setMotion.
// Dégradés radiaux sur canvas 2D (pas de filtre flou) : léger, 60 fps sur téléphone.
const ROUTE_SHIFT = { today: 0, habits: -0.08, tasks: 0.08, stats: -0.04, year: 0.05, review: -0.03, settings: 0.04, programs: 0.02, habit: -0.05 };

export function createOrganic(canvas, { motion = true, theme = 'dark' } = {}) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
  let W = 0, H = 0, enabled = motion, running = false, raf = 0, t0 = performance.now();
  let shift = 0, shiftShown = 0, progress = 0, progressShown = 0, pulse = 0, calm = 1, calmShown = 1, signal = 1, signalShown = 1;
  let colors = palette(theme);

  function palette(th) {
    const light = th === 'light';
    return {
      bg: light ? '#f4f5f7' : '#090a0c',
      blobs: light ? ['123,108,255', '232,73,42', '184,107,208'] : ['123,108,255', '255,91,58', '184,107,208'],
      alpha: light ? 0.22 : 0.34,
    };
  }

  // Chaque tache : centre relatif, rayon relatif, vitesse, phase.
  const BLOBS = [
    { x: 0.72, y: 0.22, r: 0.46, s: 0.00011, p: 0 },
    { x: 0.18, y: 0.78, r: 0.42, s: 0.00009, p: 2.1 },
    { x: 0.62, y: 0.86, r: 0.38, s: 0.00013, p: 4.2 },
  ];

  function size() {
    W = canvas.clientWidth || innerWidth; H = canvas.clientHeight || innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function draw(t) {
    shiftShown += (shift - shiftShown) * 0.04; progressShown += (progress - progressShown) * 0.04;
    calmShown += (calm - calmShown) * 0.03; signalShown += (signal - signalShown) * 0.03; pulse *= 0.96;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = colors.bg; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = colors.bg === '#f4f5f7' ? 'multiply' : 'lighter';
    const R = Math.max(W, H);
    BLOBS.forEach((b, i) => {
      const drift = t * b.s + b.p;
      // forme organique : le rayon varie selon l'angle (3 lobes) et le temps
      const cx = W * (b.x + shiftShown * (i === 1 ? -1 : 1)) + Math.sin(drift) * W * 0.06;
      const cy = H * b.y + Math.cos(drift * 0.8) * H * 0.05;
      const base = R * b.r * (0.9 + 0.1 * Math.sin(drift * 1.3)) * (1 + pulse * 0.08);
      const col = colors.blobs[i];
      const a = colors.alpha * (0.55 + 0.45 * signalShown) * (1 - calmShown * 0.45) * (i === 1 ? 0.7 + progressShown * 0.5 : 1);
      ctx.save(); ctx.translate(cx, cy);
      ctx.beginPath();
      for (let k = 0; k <= 48; k++) {
        const ang = (k / 48) * Math.PI * 2;
        const rr = base * (0.78 + 0.12 * Math.sin(ang * 3 + drift * 2) + 0.07 * Math.sin(ang * 5 - drift * 1.4));
        const px = Math.cos(ang) * rr, py = Math.sin(ang) * rr * 0.85;
        k ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      }
      ctx.closePath();
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, base);
      grad.addColorStop(0, `rgba(${col},${a})`); grad.addColorStop(0.55, `rgba(${col},${a * 0.45})`); grad.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = grad; ctx.fill();
      ctx.restore();
    });
    // léger grain : quelques points pour éviter l'aspect plat (bon marché)
    ctx.globalCompositeOperation = 'source-over';
  }

  function loop(now) { if (!running) return; draw(now - t0); raf = requestAnimationFrame(loop); }
  function start() { if (running || !enabled) return; running = true; raf = requestAnimationFrame(loop); }
  function stop() { running = false; cancelAnimationFrame(raf); }
  function renderStill() { draw(performance.now() - t0); }

  const onVis = () => (document.hidden ? stop() : start());
  addEventListener('resize', () => { size(); if (!running) renderStill(); });
  document.addEventListener('visibilitychange', onVis);
  size();
  if (enabled) start(); else renderStill();

  return {
    setRoute(r) { shift = ROUTE_SHIFT[r] ?? 0; if (!running) renderStill(); },
    setProgress(p) { progress = Math.max(0, Math.min(1, p || 0)); if (!running) renderStill(); },
    burst() { if (running) pulse = 1; },
    setMood(m) { calm = m === 'normal' ? 0 : 1; signal = m === 'calm' ? 0 : 1; if (m === 'wake') this.burst(); if (!running) renderStill(); },
    setTheme(th) { colors = palette(th); if (!running) renderStill(); },
    setMotion(on) { enabled = on; if (on) start(); else { stop(); renderStill(); } },
  };
}
