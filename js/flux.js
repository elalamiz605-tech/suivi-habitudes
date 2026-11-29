// Fond de la page d'accueil : un flux de particules, chaque particule est un jour.
// Trois formes selon le défilement : courant libre (0), rivière de série (1), trois anneaux (2).
// Canvas 2D, additif, dpr plafonné : 60 fps sur un téléphone moyen (mesuré ×6 CPU).
export function createFlux(canvas, { motion = true } = {}) {
  const g = canvas.getContext('2d');
  const N = 371;
  let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const year = Array.from({ length: N }, (_, i) => { const base = Math.min(3, Math.floor(i / 120) + 1); return rnd() < 0.82 ? Math.min(3, Math.max(0, Math.round(base + (rnd() - 0.5) * 2))) : 0; });
  const COL = { 1: '123,108,255', 2: '184,107,208', 3: '255,122,89' };
  let W = 0, H = 0, dpr = 1, P = [], stage = 0, shown = 0, focus = 0, focusShown = 0, today = 0, glow = 0, burst = 0, first = true, raf = 0, running = false, t0 = performance.now();
  const mouse = { x: 0, y: 0, on: false };

  function size() {
    dpr = Math.min(innerWidth < 760 ? 1 : 1.5, devicePixelRatio || 1);
    W = innerWidth; H = innerHeight; canvas.width = W * dpr; canvas.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(Math.min(3000, (W * H) / 380));
    P = Array.from({ length: n }, (_, i) => ({ x: Math.random() * W, y: Math.random() * H, v: year[i % N], l: Math.random() * 200, a: Math.random() * Math.PI * 2, r: (i % 3) }));
    first = true;
  }

  function targetVel(p, t) {
    // 0 · courant : champ de forces ondulant
    const a0 = Math.sin(p.x * 0.004 + t * 0.0003) * 1.6 + Math.cos(p.y * 0.005 - t * 0.0002) * 1.6 + Math.sin((p.x + p.y) * 0.002);
    const sp = 0.6 + p.v * 0.35;
    let vx = Math.cos(a0) * sp, vy = Math.sin(a0) * sp;
    if (shown > 0.01) {
      // 1 · rivière : tout le monde file vers la droite, serré autour d'une ligne qui ondule
      const cy = H * 0.5 + Math.sin(p.x * 0.003 + t * 0.0004) * 70;
      const rx = 1.6 + p.v * 0.4, ry = (cy - p.y) * 0.03 + Math.sin(t * 0.002 + p.x * 0.05) * 0.3;
      const k = Math.min(1, shown);
      vx = vx * (1 - k) + rx * k; vy = vy * (1 - k) + ry * k;
    }
    if (shown > 1.01) {
      // 2 · anneaux : trois orbites inclinées autour du centre droit
      const k = Math.min(1, shown - 1);
      const cx = W * (W < 760 ? 0.5 : 0.64), cy = H * 0.5, R = Math.min(W, H) * (0.18 + p.r * 0.1), tilt = 0.45 + p.r * 0.1;
      p.a += (0.004 + p.v * 0.0015) * (p.r % 2 ? 1 : -1);
      const tx = cx + Math.cos(p.a) * R, ty = cy + Math.sin(p.a) * R * tilt;
      vx = vx * (1 - k) + (tx - p.x) * 0.12 * k; vy = vy * (1 - k) + (ty - p.y) * 0.12 * k;
    }
    return [vx, vy];
  }

  function frame(now) {
    if (!running) return;
    const t = now - t0;
    shown += (stage - shown) * 0.05; focusShown += (focus - focusShown) * 0.05; glow += (today - glow) * 0.05; burst *= 0.94;
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = first ? '#090a0c' : `rgba(9,10,12,${shown > 1 ? 0.14 : 0.08})`; g.fillRect(0, 0, W, H); first = false;
    g.globalCompositeOperation = 'lighter';
    const pull = focusShown > 0.01 ? { x: W * 0.72, y: H * 0.5 } : null;
    for (const p of P) {
      let [vx, vy] = targetVel(p, t);
      if (pull) { vx += (pull.x - p.x) * 0.0015 * focusShown; vy += (pull.y - p.y) * 0.0015 * focusShown; }
      if (mouse.on) { const dx = p.x - mouse.x, dy = p.y - mouse.y, d2 = dx * dx + dy * dy; if (d2 < 22000) { vx += dx * 0.02; vy += dy * 0.02; } }
      p.x += vx; p.y += vy; p.l--;
      if (p.l < 0 || p.x < -20 || p.x > W + 20 || p.y < -20 || p.y > H + 20) { p.x = shown > 0.5 && shown < 1.5 ? -10 : Math.random() * W; p.y = Math.random() * H; p.l = 100 + Math.random() * 200; }
      const bright = p.v ? 0.45 + p.v * 0.15 + glow * 0.25 + burst * 0.4 : 0.08 + glow * 0.05;
      g.fillStyle = p.v ? `rgba(${COL[p.v]},${Math.min(1, bright)})` : `rgba(255,255,255,${bright})`;
      const sz = (p.v ? 1.6 : 1) + burst * 1.5;
      g.fillRect(p.x, p.y, sz, sz);
    }
    if (burst > 0.05) { const cx = W * 0.72, cy = H * 0.5; const r = g.createRadialGradient(cx, cy, 0, cx, cy, 260 * burst + 40); r.addColorStop(0, `rgba(255,122,89,${0.35 * burst})`); r.addColorStop(1, 'rgba(255,122,89,0)'); g.fillStyle = r; g.fillRect(0, 0, W, H); }
    g.globalCompositeOperation = 'source-over';
    raf = requestAnimationFrame(frame);
  }

  function start() { if (running) return; running = true; raf = requestAnimationFrame(frame); }
  function stop() { running = false; cancelAnimationFrame(raf); }
  const onVis = () => (document.hidden ? stop() : motion && start());
  const onMove = (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.on = true; };
  addEventListener('resize', size); document.addEventListener('visibilitychange', onVis); addEventListener('pointermove', onMove, { passive: true });
  size();
  if (motion) start(); else { frame(t0); stop(); }

  return {
    days: N,
    kept: year.filter((v) => v > 0).length,
    setStage(v) { stage = Math.max(0, Math.min(2, v)); },
    setFocus(v) { focus = Math.max(0, Math.min(1, v)); },
    setToday(ratio) { if (ratio > today) burst = Math.max(burst, 0.5); today = ratio; },
    celebrate() { burst = 1; },
    dispose() { stop(); removeEventListener('resize', size); document.removeEventListener('visibilitychange', onVis); removeEventListener('pointermove', onMove); },
  };
}
