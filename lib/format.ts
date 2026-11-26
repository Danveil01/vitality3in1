export const money = (n: number | null | undefined) =>
  n === null || n === undefined || Number.isNaN(n) ? "GHC —" : `GHC ${n.toFixed(2)}`;

export const formatDate = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
};

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

export const whatsappHref = (number: string, text?: string) =>
  `https://wa.me/${number.replace(/\D/g, "")}${text ? `?text=${encodeURIComponent(text)}` : ""}`;

/** Price per bag for a quantity, using the bulk price from `bulkFrom` bags. */
export function pricePerBag(
  p: { priceSingle: number | null; priceBulk: number | null; bulkFrom: number },
  qty: number
) {
  if (qty >= p.bulkFrom && p.priceBulk !== null) return p.priceBulk;
  return p.priceSingle;
}
