import Link from "next/link";
import type { Content } from "@/lib/types";
import { telHref } from "@/lib/format";
import { MailIcon, PhoneIcon, PinIcon } from "./Icons";
import Logo from "./Logo";

export default function Footer({ site, products }: { site: Content["site"]; products: Content["products"] }) {
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div className="footer-brand">
          <Logo brand={site.brandName} logo={site.logo} light />
          <p className="footer-tagline">{site.tagline}</p>
        </div>

        <div className="footer-products">
          <h3>Products</h3>
          <ul>
            {products.map((p) => (
              <li key={p.id}>
                <Link href="/products">{p.name}</Link>
              </li>
            ))}
          </ul>
          <div className="btn-row">
            <Link href="/order" className="btn btn--white btn--sm">
              Order Now
            </Link>
            <Link href="/products" className="btn btn--ghost btn--sm">
              See Pricing
            </Link>
          </div>
        </div>

        <div className="footer-links">
          <h3>Quick Links</h3>
          <ul>
            <li><Link href="/">Home</Link></li>
            <li><Link href="/about">About Us</Link></li>
            <li><Link href="/products">Product</Link></li>
            <li><Link href="/blog">Blog</Link></li>
            <li><Link href="/contact">Contact Us</Link></li>
          </ul>
        </div>

        <div className="footer-contact">
          <h3>Contact Us</h3>
          <div className="contact-line">
            <PhoneIcon size={30} />
            <div>
              <small>Phone</small>
              {site.phones.map((p) => (
                <a key={p} href={telHref(p)}>{p}</a>
              ))}
            </div>
          </div>
          <div className="contact-line">
            <MailIcon size={30} />
            <div>
              <small>Email</small>
              {site.emails.map((e) => (
                <a key={e} href={`mailto:${e}`}>
                  {e.split("@")[0]}@<wbr />
                  {e.split("@")[1]}
                </a>
              ))}
            </div>
          </div>
          <div className="contact-line">
            <PinIcon size={30} />
            <div>
              <small>Location</small>
              <span>{site.location}</span>
            </div>
          </div>
          <div className="footer-meta">
            <div>
              <h4>Delivery Zone</h4>
              {site.deliveryZones.map((z) => (
                <span key={z}>{z}</span>
              ))}
            </div>
            <div>
              <h4>Working Hours</h4>
              <span>{site.workingDays}</span>
              <span>{site.workingHours}</span>
            </div>
          </div>
        </div>
      </div>
      <div className="container footer-bottom">
        {/* {year} in the text becomes the current year, so it updates itself every January. */}
        <span>{site.copyright.replace(/\{year\}/g, String(new Date().getFullYear()))}</span>
        <span className="footer-legal">
          <Link href="/contact">Privacy Policy</Link>
          <Link href="/contact">Terms</Link>
        </span>
      </div>
    </footer>
  );
}
