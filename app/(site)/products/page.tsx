import { getContent } from "@/lib/services/content";
import { CtaBar, Doves, PageBanner, PriceCard } from "@/components/Sections";

export const metadata = { title: "Our Products & Prices" };

/* eslint-disable @next/next/no-img-element */
export default async function ProductsPage() {
  const { products, productsPage, site } = await getContent();
  const d = productsPage.delivery;
  return (
    <>
      <PageBanner banner={productsPage.banner} />

      <section className="section">
        <Doves />
        <div className="container price-grid">
          {products.map((p) => (
            <PriceCard key={p.id} p={p} />
          ))}
        </div>
      </section>

      <section className="delivery">
        <svg className="delivery-wave" viewBox="0 0 1440 90" preserveAspectRatio="none" aria-hidden>
          <path d="M0 60C200 0 420 0 640 40S1100 100 1440 20V0H0Z" fill="#ffffff" />
        </svg>
        <div className="container delivery-grid">
          <div className="delivery-head">
            <h2>{d.title}</h2>
            <p className="delivery-sub">{d.subtitle}</p>
          </div>
          <img className="delivery-truck" src={d.image} alt="Vitality delivery truck" loading="lazy" />
          <div className="delivery-body">
            {d.paragraphs.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        </div>
      </section>

      <CtaBar cta={site.cta} />
    </>
  );
}
