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
    // Pause ambient motion while the user is scrolling: repainting
    // large gradient orbs mid-scroll caused vibration/ghosting.
    let scrollTimer = 0;
    const onScroll = () => {
      document.documentElement.classList.add('is-scrolling');
      window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(
        () => document.documentElement.classList.remove('is-scrolling'), 140);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('scroll', onScroll);
      window.clearTimeout(scrollTimer);
    };
  }, []);

  return (
    <div ref={ref} className={`ambient ambient-${variant}`} aria-hidden="true">
      <span className="ambient-orb ambient-orb-a" />
      <span className="ambient-orb ambient-orb-b" />
    </div>
  );
}
