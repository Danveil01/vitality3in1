import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { WhatsAppIcon } from "@/components/Icons";
import { getContent } from "@/lib/services/content";
import { whatsappHref } from "@/lib/format";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const { site, products } = await getContent();
  return (
    <>
      <Header brand={site.brandName} logo={site.logo} />
      <main>{children}</main>
      <Footer site={site} products={products} />
      <a
        className="whatsapp-float"
        href={whatsappHref(site.whatsapp, "Hello Vitality, I would like to place an order.")}
        target="_blank"
        rel="noreferrer"
        aria-label="Chat with us on WhatsApp"
      >
        <WhatsAppIcon />
      </a>
    </>
  );
}
