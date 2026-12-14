import { heroContent } from '../content/hero';

export function HeroTitle() {
  return (
    <>
      <h1 id="hero-title" className="hero-title">
        {heroContent.title.map((line) => <span key={line}>{line}</span>)}
      </h1>
      <p className="hero-name">{heroContent.name}</p>
    </>
  );
}
