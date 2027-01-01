import { useEffect, useRef, useState } from 'react';

type Burst = { id: number; x: number; y: number; sparks: { dx: number; dy: number; s: number }[] };

/**
 * Pointer-reactive background layer (approved interactive animation):
 * - a warm aurora glow gently follows the mouse (rAF + lerp, transform only)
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

    const onMove = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      tx = e.clientX - r.left;
      ty = e.clientY - r.top;
      layer.classList.add('fx-on');
      start();
    };
    const onLeave = () => layer.classList.remove('fx-on');
    const onDown = (e: PointerEvent) => {
      // Ripple only for background clicks — never steal button/link clicks.
      const t = e.target as HTMLElement;
      if (t.closest('a, button, input, select, textarea, label, [role="button"]')) return;
      const r = host.getBoundingClientRect();
      const bx = e.clientX - r.left;
      const by = e.clientY - r.top;
      tx = bx; ty = by; start();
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
