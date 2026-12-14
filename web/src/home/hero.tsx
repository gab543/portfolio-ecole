import type { MouseEvent } from 'react';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Footer } from './Footer';
import { HeroTitle } from './HeroTitle';
import { Navbar } from './Navbar';
import './_hero.scss';

type HeroProps = {
  onPanelNavigate?: (href: string) => void;
};

export function Hero({ onPanelNavigate }: HeroProps) {
  function navigateTo(href: string) {
    return (event: MouseEvent<HTMLAnchorElement>) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (onPanelNavigate) {
        event.preventDefault();
        onPanelNavigate(href);
        return;
      }
      const label = href.slice(1);
      const trigger = ScrollTrigger.getById('portfolio-lateral');
      if (!trigger || !['accueil', 'profil', 'projets', 'contact'].includes(label)) return;
      event.preventDefault();
      window.scrollTo({ top: trigger.labelToScroll(label), behavior: 'smooth' });
    };
  }

  return (
    <section className="hero story-panel" aria-labelledby="hero-title">
      <Navbar onNavigate={navigateTo} />
      <div className="hero-body" id="accueil">
        <HeroTitle />
        <Footer onNavigate={navigateTo} />
      </div>
      <span className="hero-index" aria-hidden="true">Paris · FR</span>
    </section>
  );
}
