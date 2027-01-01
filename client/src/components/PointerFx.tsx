import { useEffect, useRef, useState } from 'react';

type Burst = { id: number; x: number; y: number; sparks: { dx: number; dy: number; s: number }[] };

/**
 * Pointer-reactive background layer (approved interactive animation):
 * - a warm aurora glow gently follows the mouse (rAF + lerp, transform only)
 * - a smoke-like trail of soft glowing puffs is left BEHIND the cursor,
 *   each puff expanding, drifting and fading out gradually like smoke
 * - hovering the section intensifies/shifts the glow colours
 * - click/tap creates a ripple ring + golden sparkle burst at the point
 * The layer itself is pointer-events:none, so content stays clickable and
 * text stays crisp. Reduced-motion disables the interactive motion.
 */
export default function PointerFx({ variant = 'dark' }: { variant?: 'dark' | 'light' | 'app' }) {
  const layerRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const [bursts, setBursts] = useState<Burst[]>([]);

  useEffect(() => {
    const layer = layerRef.current;
    const glow = glowRef.current;
    const host = layer?.parentElement;
    if (!layer || !glow || !host) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let tx = host.clientWidth / 2;
    let ty = host.clientHeight / 3;
    let x = tx;
    let y = ty;
    let raf = 0;
    let running = true;
    let visible = true;

    const tick = () => {
      x += (tx - x) * 0.08;
      y += (ty - y) * 0.08;
      glow.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
      if (running && visible && !document.hidden) raf = requestAnimationFrame(tick);
      else raf = 0;
    };
    const start = () => { if (!raf && running) raf = requestAnimationFrame(tick); };

    // --- Smoke trail: soft puffs spawned along the cursor path, fading
    // gradually behind it like smoke. Imperative DOM + WAAPI (transform/
    // opacity only), capped and throttled so it never janks.
    const MAX_PUFFS = variant === 'dark' ? 52 : 36;
    let activePuffs = 0;
    let lastSpawnX = -9999;
    let lastSpawnY = -9999;
    let lastSpawnAt = 0;
    let puffFlip = false;

    const spawnPuff = (px: number, py: number) => {
      if (activePuffs >= MAX_PUFFS || document.hidden || !visible) return;
      activePuffs += 1;
      puffFlip = !puffFlip;
      const el = document.createElement('span');
      el.className = `fx-puff ${puffFlip ? 'fx-puff-a' : 'fx-puff-b'}`;
      const size = (variant === 'dark' ? 96 : 72) + Math.random() * 56;
      el.style.width = `${size}px`;
      el.style.height = `${size}px`;
      layer.appendChild(el);
      const driftX = (Math.random() - 0.5) * 34;
      const driftY = -14 - Math.random() * 30; // smoke rises gently
      const peak = variant === 'dark' ? 0.5 : variant === 'light' ? 0.3 : 0.24;
      const anim = el.animate(
        [
          { transform: `translate(${px}px, ${py}px) translate(-50%, -50%) scale(0.45)`, opacity: 0 },
          { opacity: peak, offset: 0.18 },
          {
            transform: `translate(${px + driftX}px, ${py + driftY}px) translate(-50%, -50%) scale(1.45)`,
            opacity: 0,
          },
        ],
        { duration: 950 + Math.random() * 500, easing: 'cubic-bezier(.22,.61,.36,1)' },
      );
      anim.onfinish = () => { el.remove(); activePuffs -= 1; };
      anim.oncancel = () => { el.remove(); activePuffs -= 1; };
    };

    const trailTo = (nx: number, ny: number) => {
      const now = performance.now();
      const dx = nx - lastSpawnX;
      const dy = ny - lastSpawnY;
      const dist = Math.hypot(dx, dy);
      if (dist < 13 && now - lastSpawnAt < 34) return;
      // Fast movement: fill the path so the smoke ribbon stays continuous.
      const steps = Math.min(4, Math.max(1, Math.floor(dist / 20)));
      for (let i = 1; i <= steps; i += 1) {
        spawnPuff(lastSpawnX + (dx * i) / steps, lastSpawnY + (dy * i) / steps);
      }
      lastSpawnX = nx;
      lastSpawnY = ny;
      lastSpawnAt = now;
    };

    const onMove = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      tx = e.clientX - r.left;
      ty = e.clientY - r.top;
      layer.classList.add('fx-on');
      if (lastSpawnX === -9999) { lastSpawnX = tx; lastSpawnY = ty; }
      trailTo(tx, ty);
      start();
    };
    const onLeave = () => {
      layer.classList.remove('fx-on');
      lastSpawnX = -9999;
      lastSpawnY = -9999;
    };
    const onDown = (e: PointerEvent) => {
      // Ripple only for background clicks — never steal button/link clicks.
      const t = e.target as HTMLElement;
      if (t.closest('a, button, input, select, textarea, label, [role="button"]')) return;
      const r = host.getBoundingClientRect();
      const bx = e.clientX - r.left;
      const by = e.clientY - r.top;
      tx = bx; ty = by; start();
      spawnPuff(bx, by);
      spawnPuff(bx + 10, by - 8);
      lastSpawnX = bx; lastSpawnY = by;
      const id = Date.now() + Math.random();
      const sparks = Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2 + Math.random() * 0.5;
        const d = 46 + Math.random() * 54;
        return { dx: Math.cos(a) * d, dy: Math.sin(a) * d - 18, s: 3 + Math.random() * 4 };
      });
      setBursts((b) => [...b.slice(-5), { id, x: bx, y: by, sparks }]);
      window.setTimeout(() => setBursts((b) => b.filter((v) => v.id !== id)), 950);
    };

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) start();
    }, { threshold: 0.02 });
    io.observe(host);
    const onVis = () => { if (!document.hidden) start(); };

    host.addEventListener('pointermove', onMove, { passive: true });
    host.addEventListener('pointerleave', onLeave, { passive: true });
    host.addEventListener('pointerdown', onDown, { passive: true });
    document.addEventListener('visibilitychange', onVis);
    start();
    return () => {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      io.disconnect();
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerleave', onLeave);
      host.removeEventListener('pointerdown', onDown);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  return (
    <div ref={layerRef} className={`fx-layer fx-${variant}`} aria-hidden="true">
      <div ref={glowRef} className="fx-glow" />
      {bursts.map((b) => (
        <span key={b.id} className="fx-burst" style={{ left: b.x, top: b.y }}>
          <i className="fx-ring" />
          <i className="fx-ring fx-ring-2" />
          {b.sparks.map((s, i) => (
            <i
              key={i}
              className="fx-spark"
              style={{
                width: s.s, height: s.s,
                ['--dx' as string]: `${s.dx}px`,
                ['--dy' as string]: `${s.dy}px`,
              }}
            />
          ))}
        </span>
      ))}
    </div>
  );
}
