import { Link } from 'react-router-dom';
import { ReactNode } from 'react';
import '../styles/auth.css';
import { AuroraParticles, LogoMark } from './ui';
import PointerFx from './PointerFx';

/** Approved full-background auth layout (landing + login design). */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="auth-page">
      <PointerFx variant="dark" />
      <AuroraParticles />
      <header className="auth-top">
        <Link to="/" className="auth-logo">
          <LogoMark />Fin<span>Track</span>
        </Link>
        <Link to="/" className="back-home">
          <span className="arrow">←</span>Back to home
        </Link>
      </header>
      <div className="auth-cols">
        <section className="auth-left">
          <h1 className="auth-headline">
            Don&apos;t just track money.
            <br />
            <em>Understand it.</em>
          </h1>
          <p className="auth-sub">
            Income, expenses, budgets and savings — all in one place, clear and simple.
          </p>
          <div className="auth-chips">
            <span className="stat-chip chip-saved">Saved <b>Rs 58,580</b></span>
            <span className="stat-chip chip-budget">Budget <b>72% used</b></span>
            <span className="stat-chip chip-score">Health Score <b>82/100</b></span>
          </div>
        </section>
        <section className="auth-card">{children}</section>
      </div>
    </div>
  );
}
