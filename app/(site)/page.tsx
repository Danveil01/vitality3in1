import Link from "next/link";
import { getContent } from "@/lib/services/content";
import { Doves, ProductCard } from "@/components/Sections";
import { featureIcons } from "@/components/Icons";

/* eslint-disable @next/next/no-img-element */
export default async function HomePage() {
  const { home, products } = await getContent();
  const { hero, productsSection, why, process } = home;
  const [s1, s2, s3, s4] = process.steps;

  return (
    <>
      {/* HERO */}
      <section className="hero">
        <svg className="hero-bg" viewBox="0 0 1440 900" preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id="heroGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#0b3b8e" />
              <stop offset="0.35" stopColor="#2d63ae" />
              <stop offset="0.55" stopColor="#5b92cf" />
              <stop offset="0.76" stopColor="#9dcff3" />
              <stop offset="1" stopColor="#d4edfc" />
            </linearGradient>
          </defs>
          {/* pale circle, top left */}
          <circle cx="268" cy="250" r="300" fill="#f1f2f7" />
          {/* blue wave */}
          <path
            d="M0 89C110 170 220 245 320 241C430 237 520 90 650 84C740 80 790 128 860 126C1000 122 1150 60 1300 40C1360 32 1410 20 1440 18V900H0Z"
            fill="url(#heroGrad)"
          />
          {/* the circle carries on faintly inside the blue */}
          <circle cx="268" cy="250" r="300" fill="#ffffff" opacity="0.05" />
        </svg>
        <div className="container hero-inner">
          <div className="hero-copy">
            <h1 className="hero-heading">{hero.title}</h1>
            {hero.lines.map((l) => (
              <p key={l}>{l}</p>
            ))}
            <div className="hero-buttons">
              <Link href="/order" className="button hero-btn hero-btn--solid">
                {hero.primaryButton}
              </Link>
              <Link href="/products" className="button hero-btn hero-btn--outline">
                {hero.secondaryButton}
              </Link>
            </div>
          </div>
        </div>
        <img className="hero-art" src={hero.image} alt="Vitality Purified sachet water with a water splash" />
      </section>

      {/* PRODUCTS */}
      <section className="section products-home">
        <div className="container">
          <div className="panel">
            <h2 className="section-heading center">{productsSection.title}</h2>
            <p className="section-sub center">{productsSection.subtitle}</p>
            <div className="panel-action">
              <Link href="/products" className="btn btn--primary btn--xs">
                See Details
              </Link>
            </div>
            <div className="product-grid">
              {products.map((p) => (
                <ProductCard key={p.id} p={p} />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* WHY VITALITY */}
      <section className="section why">
        <Doves />
        <div className="container">
          <h2 className="section-heading center text-primary">{why.title}</h2>
          <p className="section-sub center text-primary">{why.subtitle}</p>
          <div className="why-grid">
            {/* Phones: with 5 reasons, they take turns one at a time beside the cart (see globals.css) */}
            <ul className={`why-list${why.items.length === 5 ? " why-list--cycle" : ""}`}>
              {why.items.map((it) => {
                const Icon = featureIcons[it.icon] ?? featureIcons.shield;
                return (
                  <li key={it.title}>
                    <span className="why-icon">
                      <Icon size={40} />
                    </span>
                    <div>
                      <span className="pill">{it.label}</span>
                      <h3>{it.title}</h3>
                      <p>{it.text}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="why-art">
              {/* Phones: the feature icons slowly circle around the cart */}
              <div className="why-orbit" aria-hidden>
                {why.items.slice(0, 6).map((it, i, all) => {
                  const Icon = featureIcons[it.icon] ?? featureIcons.shield;
                  return (
                    <span key={it.title} className="orb" style={{ ["--a" as string]: `${(360 / all.length) * i - 90}deg` }}>
                      <span className={`orb-in orb${i + 1}`}>
                        <Icon size={22} />
                      </span>
                    </span>
                  );
                })}
              </div>
              <img src={why.image} alt="Trolley loaded with Vitality sachet water bags" loading="lazy" />
            </div>
          </div>
        </div>
        <svg className="wave-bottom" viewBox="0 0 1440 80" preserveAspectRatio="none" aria-hidden>
          <path d="M0 40C240 80 480 0 720 30S1200 80 1440 30V80H0Z" fill="#eef5ff" />
        </svg>
      </section>

      {/* PROCESS */}
      <section className="section process">
        <Doves />
        <div className="container">
          <h2 className="section-heading center text-primary">{process.title}</h2>
          <div className="process-stage">
            {[s1, s2, s3, s4].map((s, i) =>
              s ? (
                <div key={s.title} className={`process-card pc${i + 1}`}>
                  <span className="process-num">{String(i + 1).padStart(2, "0")}</span>
                  <h3>{s.title}</h3>
                  <ul>
                    {s.points.map((pt) => (
                      <li key={pt}>{pt}</li>
                    ))}
                  </ul>
                </div>
              ) : null
            )}
            <img className="process-man" src={process.image} alt="Vitality delivery staff holding bags of sachet water" loading="lazy" />
          </div>
          {/* Phones: the four steps take turns in front of the image; these dots show which step is showing. */}
          <div className="process-dots" aria-hidden>
            {[s1, s2, s3, s4].map((s, i) => (s ? <span key={i} className={`pd${i + 1}`}>{String(i + 1).padStart(2, "0")}</span> : null))}
          </div>
        </div>
      </section>
    </>
  );
}
