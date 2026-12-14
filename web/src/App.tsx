import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import HorizontalScroll from 'react-scroll-horizontal';
import type HorizontalScrollComponent from 'react-scroll-horizontal';
import './styles/_story.scss';
import { Hero } from './home/hero';
import { Profile } from './home/Profile';

gsap.registerPlugin(ScrollTrigger, useGSAP);

type HorizontalScrollController = {
  setState: (state: { animValues: number }) => void;
};

const panelLabels = ['accueil', 'profil', 'projets', 'contact'];

export function App() {
  const appRef = useRef<HTMLElement | null>(null);
  const horizontalScrollRef = useRef<HorizontalScrollComponent | null>(null);
  const [horizontalEnabled, setHorizontalEnabled] = useState(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(min-width: 700px) and (prefers-reduced-motion: no-preference)');
    const updateLayout = () => setHorizontalEnabled(mediaQuery.matches);
    updateLayout();
    mediaQuery.addEventListener('change', updateLayout);
    return () => mediaQuery.removeEventListener('change', updateLayout);
  }, []);

  useGSAP(() => {
    if (horizontalEnabled) return;

    const media = gsap.matchMedia();
    media.add('(max-width: 699px) and (prefers-reduced-motion: no-preference)', () => {
      const title = gsap.utils.toArray<HTMLElement>('.hero-title', appRef.current)[0];
      const hero = gsap.utils.toArray<HTMLElement>('.hero', appRef.current)[0];

      gsap.timeline({
        scrollTrigger: {
          trigger: hero,
          start: 'top top',
          end: 'bottom top',
          scrub: true,
        },
      })
        .to(title, { xPercent: -2, scaleX: 0.94, transformOrigin: 'right center', duration: 0.55, ease: 'none' })
        .to(title, { xPercent: 2, scaleX: 0.98, duration: 0.25, ease: 'none' })
        .to(title, { xPercent: 3, duration: 0.06, ease: 'none' })
        .to(title, { xPercent: 2, duration: 0.14, ease: 'none' });
    }, appRef);

    return () => media.revert();
  }, { scope: appRef, dependencies: [horizontalEnabled], revertOnUpdate: true });

  function navigateToPanel(href: string) {
    const panelIndex = panelLabels.indexOf(href.slice(1));
    if (panelIndex < 0 || !horizontalScrollRef.current) return;
    const controller = horizontalScrollRef.current as unknown as HorizontalScrollController;
    controller.setState({ animValues: -window.innerWidth * panelIndex });
  }

  const panels = [
    <Hero key="accueil" onPanelNavigate={horizontalEnabled ? navigateToPanel : undefined} />,
    <Profile key="profil" />,
    <section className="placeholder-section story-panel" id="projets" aria-label="Projets" key="projets"><p>Projets</p></section>,
    <section className="placeholder-section story-panel" id="contact" aria-label="Contact" key="contact"><p>Contact</p></section>,
  ];

  return (
    <main ref={appRef}>
      {horizontalEnabled ? (
        <HorizontalScroll
          ref={horizontalScrollRef}
          className="story-viewport"
          style={{ width: '100vw', height: '100svh' }}
          reverseScroll
        >
          {[<div className="story-track" key="panels">{panels}</div>]}
        </HorizontalScroll>
      ) : (
        <div className="story-mobile">{panels}</div>
      )}
    </main>
  );
}
