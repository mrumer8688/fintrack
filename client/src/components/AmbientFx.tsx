import { useEffect, useRef } from 'react';

/**
 * Ambient background animation — light version for smooth scrolling.
 * Only two aurora orbs (transform/opacity), paused when offscreen or
 * the tab is hidden. No mouse interaction, no bubbles/particles.
 */
export default function AmbientFx({ variant = 'dark' }: { variant?: 'dark' | 'light' | 'app' }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      ([entry]) => el.classList.toggle('ambient-paused', !entry.isIntersecting),
      { rootMargin: '80px' },
    );
    io.observe(el);
    const onVis = () => el.classList.toggle('ambient-paused', document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', onVis); };
  }, []);

  return (
    <div ref={ref} className={`ambient ambient-${variant}`} aria-hidden="true">
      <span className="ambient-orb ambient-orb-a" />
      <span className="ambient-orb ambient-orb-b" />
    </div>
  );
}
