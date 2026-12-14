import type { MouseEvent } from 'react';
import { heroContent } from '../content/hero';

export function Footer({ onNavigate }: { onNavigate: (href: string) => (event: MouseEvent<HTMLAnchorElement>) => void }) {
  return (
    <footer className="hero-bottom">
      <div className="hero-introduction">
        <p className="hero-role">{heroContent.role}</p>
        <p className="hero-location">{heroContent.location}</p>
      </div>
      <div className="availability">
        <span className="availability-mark" aria-hidden="true" />
        <div><p>{heroContent.availability}</p><p>{heroContent.focus}</p><p>{heroContent.continuation}</p></div>
      </div>
      <div className="hero-actions">
        <a className="action action-primary" href={heroContent.primaryAction.href} onClick={onNavigate(heroContent.primaryAction.href)}>{heroContent.primaryAction.label}<ArrowMark /></a>
        <a className="action action-secondary" href={heroContent.secondaryAction.href} onClick={onNavigate(heroContent.secondaryAction.href)}>{heroContent.secondaryAction.label}<ArrowMark /></a>
      </div>
    </footer>
  );
}

function ArrowMark() {
  return <svg aria-hidden="true" viewBox="0 0 16 16" fill="none"><path d="M3.25 12.75 12.5 3.5M4.5 3.5h8v8" stroke="currentColor" strokeWidth="1.4" /></svg>;
}
