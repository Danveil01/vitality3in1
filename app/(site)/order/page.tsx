import { getContent } from "@/lib/services/content";
import { PageBanner } from "@/components/Sections";
import { OrderForm } from "@/components/Forms";

export const metadata = { title: "Order Now" };

export default async function OrderPage({ searchParams }: { searchParams: Promise<{ product?: string }> }) {
  const { product } = await searchParams;
  const { order, products, site } = await getContent();
  return (
    <>
      <PageBanner banner={order.banner} dark />
      <section className="section">
        <div className="container">
          <h2 className="h3">{order.formTitle}</h2>
          <p className="muted">{order.formText}</p>
          <OrderForm
            products={products}
            initialProduct={product}
            deliveryFee={order.deliveryFee}
            deliveryFeeNote={order.deliveryFeeNote}
            helpText={order.helpText.replace(/\{phone\}/g, site.phones[0] ?? "")}
            whatsapp={site.whatsapp}
          />
        </div>
      </section>
    </>
  );
}
