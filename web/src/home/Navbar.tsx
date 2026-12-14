import type { MouseEvent } from 'react';
import { heroContent } from '../content/hero';

type NavbarProps = {
  onNavigate: (href: string) => (event: MouseEvent<HTMLAnchorElement>) => void;
};

export function Navbar({ onNavigate }: NavbarProps) {
  return (
    <header className="site-header">
      <a className="wordmark" href="#accueil" onClick={onNavigate('#accueil')} aria-label="Gabriel Caboche, accueil">{heroContent.brand}</a>
      <nav className="primary-nav" aria-label="Navigation principale">
        {heroContent.navigation.map((item) => <a key={item.href} href={item.href} onClick={onNavigate(item.href)}>{item.label}</a>)}
        <a className="nav-projects" href="#projets" onClick={onNavigate('#projets')}>{heroContent.allProjectsLabel}</a>
      </nav>
      <span className="cv-placeholder" aria-label="Lien vers le CV à ajouter">{heroContent.cvLabel}</span>
    </header>
  );
}
