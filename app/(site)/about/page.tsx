import { getContent } from "@/lib/services/content";
import { CtaBar, Doves, PageBanner } from "@/components/Sections";

export const metadata = { title: "About Us" };

const DEFAULT_CARD_TITLES = ["Built on expertise", "Rooted in community", "Our promise"];

const GearIcon = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
  </svg>
);
const CommunityIcon = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
);
const DropIcon = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 2.7S5 10 5 14.5a7 7 0 0 0 14 0C19 10 12 2.7 12 2.7Z" />
  </svg>
);
const HERITAGE_ICONS = [GearIcon, CommunityIcon, DropIcon];

/* eslint-disable @next/next/no-img-element */
export default async function AboutPage() {
  const { about, site } = await getContent();
  const [lead, ...rest] = about.heritage.paragraphs;
  const titles = about.heritage.cardTitles?.length ? about.heritage.cardTitles : DEFAULT_CARD_TITLES;
  return (
    <>
      <PageBanner banner={about.banner} />

      <section className="section heritage">
        <Doves />
        <div className="container heritage-grid">
          <div className="heritage-art">
            <img src={about.heritage.image} alt="Vitality Purified sachet with splash and ice" loading="lazy" />
          </div>
          <div className="heritage-copy">
            <span className="eyebrow">Our story</span>
            <h2 className="h2 text-primary">{about.heritage.title}</h2>
            {lead && <p className="heritage-lead">{lead}</p>}
            {rest.length > 0 && (
              <div className="heritage-cards">
                {rest.map((p, i) => {
                  const Icon = HERITAGE_ICONS[i % HERITAGE_ICONS.length];
                  return (
                    <article key={i} className="heritage-card">
                      <span className="heritage-icon">
                        <Icon />
                      </span>
                      <h3>{titles[i] ?? ""}</h3>
                      <p>{p}</p>
                    </article>
                  );
                })}
              </div>
            )}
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
