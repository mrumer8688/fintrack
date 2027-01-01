/**
 * Ambient background animation (Umer: no mouse animation — a background
 * animation that plays on its own). Pure CSS: slowly flowing tangerine/
 * amber aurora orbs, drifting wave bands, rising golden particles and
 * pulsing contour rings. No pointer interaction at all; the layer is
 * pointer-events:none so content stays clickable and text stays crisp.
 * prefers-reduced-motion hides the layer (see app.css).
 */
export default function AmbientFx({ variant = 'dark' }: { variant?: 'dark' | 'light' | 'app' }) {
  const particles = variant === 'dark' ? 16 : 10;
  return (
    <div className={`ambient ambient-${variant}`} aria-hidden="true">
      <span className="ambient-orb ambient-orb-a" />
      <span className="ambient-orb ambient-orb-b" />
      <span className="ambient-orb ambient-orb-c" />
      <span className="ambient-wave ambient-wave-a" />
      <span className="ambient-wave ambient-wave-b" />
      <span className="ambient-rings" />
      {Array.from({ length: particles }, (_, i) => {
        const size = 4 + ((i * 7) % 8);
        return (
          <i
            key={i}
            className="ambient-particle"
            style={{
              left: `${(i * 61) % 96 + 2}%`,
              width: size,
              height: size,
              animationDuration: `${8 + (i % 6) * 1.9}s`,
              animationDelay: `${(i % 8) * 1.4}s`,
            }}
          />
        );
      })}
    </div>
  );
}
