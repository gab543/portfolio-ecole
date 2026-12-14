import './_profile.scss';

const profilePillars = [
  { index: '01', title: 'Comprendre', text: 'Explorer le fonctionnement des systèmes, des réseaux et des applications.' },
  { index: '02', title: 'Sécuriser', text: 'Développer mes réflexes en cybersécurité et apprendre à anticiper les risques.' },
  { index: '03', title: 'Construire', text: 'Mettre mes compétences web au service de projets concrets et bien conçus.' },
];

export function Profile() {
  return (
    <section className="profile story-panel" id="profil" aria-labelledby="profile-title">
      <div className="profile-heading profile-reveal">
        <p className="profile-eyebrow"><span>01</span> — À PROPOS</p>
        <h2 id="profile-title">Curieux du web.<br /><em>Attiré par la sécurité.</em></h2>
        <p className="profile-intro">
          Étudiant en développement web à la 3W Academy, je souhaite orienter mon parcours vers la cybersécurité.
          Je cherche un stage de quatre mois pour approfondir la sécurité des systèmes et des applications,
          apprendre au contact d’une équipe et contribuer à des projets concrets.
        </p>
      </div>

      <aside className="profile-aside profile-reveal" aria-label="Formation et recherche de stage">
        <div className="profile-stamp" aria-hidden="true"><span>GC</span><i>PARIS · FRANCE</i></div>
        <div className="profile-education">
          <span className="profile-label">FORMATION</span>
          <strong>3W Academy</strong>
          <span>Bachelor · développement web</span>
          <span className="profile-years">2025 — 2028</span>
        </div>
        <div className="profile-opportunity">
          <span className="availability-mark" aria-hidden="true" />
          <p><strong>En recherche</strong><br />Stage de 4 mois en cybersécurité</p>
        </div>
      </aside>

      <div className="profile-pillars" aria-label="Mes domaines d’intérêt">
        {profilePillars.map((pillar) => (
          <article className="profile-pillar profile-reveal" key={pillar.index}>
            <span className="profile-pillar-index">{pillar.index}</span>
            <h3>{pillar.title}<span aria-hidden="true">↗</span></h3>
            <p>{pillar.text}</p>
          </article>
        ))}
      </div>
      <span className="profile-watermark" aria-hidden="true">PROFIL</span>
    </section>
  );
}
