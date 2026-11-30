import Link from "next/link";
import type { Banner, Content, Product } from "@/lib/types";
import { money } from "@/lib/format";

/* eslint-disable @next/next/no-img-element */

/**
 * Wavy page banner. The wave edges come from an SVG mask, so they stay fully visible
 * at every screen size whatever picture is used. shape="curvy" gives deeper waves.
 */
export function PageBanner({
  banner,
  dark = false,
  shape = "soft",
}: {
  banner: Banner;
  dark?: boolean;
  shape?: "soft" | "curvy";
}) {
  return (
    <section className={`page-banner page-banner--${shape} ${dark ? "page-banner--dark" : ""}`}>
      <img className="page-banner-bg" src={banner.image} alt="" />
      <div className="page-banner-text">
        <h1>{banner.title}</h1>
        {banner.subtitle && <p>{banner.subtitle}</p>}
      </div>
    </section>
  );
}

/** Contact banner style: text on the left, picture fills the band. */
export function SplitBanner({ banner }: { banner: Banner }) {
  return (
    <section className="split-banner">
      <img className="split-banner-bg" src={banner.image} alt="" />
      <div className="container split-banner-text">
        <h1>{banner.title}</h1>
        <span className="title-bar" />
        <p>{banner.subtitle}</p>
      </div>
    </section>
  );
}

export function CtaBar({ cta }: { cta: Content["site"]["cta"] }) {
  return (
    <section className="cta-bar">
      <div className="container cta-inner">
        <div>
          <h2>{cta.title}</h2>
          <p>{cta.text}</p>
        </div>
        <Link href="/order" className="btn btn--accent">
          {cta.button}
        </Link>
      </div>
    </section>
  );
}

export function StatusBadge({ status }: { status: Product["status"] }) {
  return (
    <span className={`status-badge ${status === "available" ? "is-available" : ""}`}>
      {status === "available" ? "Available" : "Coming Soon"}
    </span>
  );
}

export function ProductCard({ p }: { p: Product }) {
  return (
    <article className="product-card">
      <div className="product-card-img">
        <img src={p.image} alt={p.name} loading="lazy" />
        <StatusBadge status={p.status} />
      </div>
      <h3>{p.name}</h3>
      <p className="product-tagline">{p.tagline}</p>
      <ul>
        {p.points.map((pt) => (
          <li key={pt}>{pt}</li>
        ))}
      </ul>
    </article>
  );
}

export function PriceCard({ p }: { p: Product }) {
  const rows = [
    { label: `Single (1–${Math.max(1, p.bulkFrom - 1)} bags)`, price: p.priceSingle },
    { label: `Bulk (${p.bulkFrom}+ bags)`, price: p.priceBulk },
    { label: "3rd party truck delivery", price: p.priceTruckDelivery },
  ];
  const available = p.status === "available";
  return (
    <article className="price-card">
      <div className="price-card-img">
        <img src={p.image} alt={p.name} loading="lazy" />
      </div>
      <h3>{p.shortName}</h3>
      <table>
        <thead>
          <tr>
            <th>Quantity</th>
            <th>Price per bag</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <td>{r.label}</td>
              <td>{money(r.price)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {available ? (
        <Link href={`/order?product=${p.id}`} className="btn btn--outline">
          Order Now
        </Link>
      ) : (
        <span className="btn btn--outline is-disabled" aria-disabled>
          Coming Soon
        </span>
      )}
    </article>
  );
}

export function Doves() {
  return (
    <div className="doves" aria-hidden>
      <img src="/images/dove-watermark.png" alt="" className="dove d1" />
      <img src="/images/dove-watermark.png" alt="" className="dove d2" />
      <img src="/images/dove-watermark.png" alt="" className="dove d3" />
    </div>
  );
}
