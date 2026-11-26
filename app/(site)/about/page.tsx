import { getContent } from "@/lib/services/content";
import { CtaBar, Doves, PageBanner } from "@/components/Sections";

export const metadata = { title: "About Us" };

/* eslint-disable @next/next/no-img-element */
export default async function AboutPage() {
  const { about, site } = await getContent();
  return (
    <>
      <PageBanner banner={about.banner} />

      <section className="section heritage">
        <Doves />
        <div className="container heritage-grid">
          <div className="heritage-art">
            <img src={about.heritage.image} alt="Vitality Purified sachet with splash and ice" loading="lazy" />
          </div>
          <div>
            <h2 className="h2 text-primary">{about.heritage.title}</h2>
            {about.heritage.paragraphs.map((p, i) => (
              <p key={i} className="prose-p">
                {p}
              </p>
            ))}
          </div>
        </div>
      </section>

      <section className="section trusted">
        <div className="container">
          <h2 className="h2 center text-primary">{about.trusted.title}</h2>
          <p className="section-sub center">{about.trusted.subtitle}</p>
          <div className="trusted-grid">
            {about.trusted.items.map((it) => (
              <div key={it.title} className="trusted-item">
                <h3>{it.title}</h3>
                <p>{it.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="vm">
        <svg className="vm-wave" viewBox="0 0 1440 90" preserveAspectRatio="none" aria-hidden>
          <path d="M0 60C200 0 420 0 640 40S1100 100 1440 20V0H0Z" fill="#f8fbff" />
        </svg>
        <div className="container vm-grid">
          {[about.vision, about.mission].map((b) => (
            <div key={b.title} className="vm-card">
              <h3>{b.title}</h3>
              <span>{b.subtitle}</span>
              <p>{b.text}</p>
            </div>
          ))}
        </div>
      </section>

      <CtaBar cta={site.cta} />
    </>
  );
}
