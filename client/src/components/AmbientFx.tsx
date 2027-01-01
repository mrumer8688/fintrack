/**
 * Ambient background animation (Umer: no mouse animation — a background
 * animation that plays on its own). Pure CSS: slowly flowing tangerine/
 * amber aurora orbs, drifting wave bands and pulsing contour rings
 * (no small bubbles/particles — removed per Umer). No pointer interaction at all; the layer is
 * pointer-events:none so content stays clickable and text stays crisp.
 * prefers-reduced-motion hides the layer (see app.css).
 */
export default function AmbientFx({ variant = 'dark' }: { variant?: 'dark' | 'light' | 'app' }) {
  return (
    <div className={`ambient ambient-${variant}`} aria-hidden="true">
      <span className="ambient-orb ambient-orb-a" />
      <span className="ambient-orb ambient-orb-b" />
      <span className="ambient-orb ambient-orb-c" />
      <span className="ambient-wave ambient-wave-a" />
      <span className="ambient-wave ambient-wave-b" />
      <span className="ambient-rings" />
    </div>
  );
}
