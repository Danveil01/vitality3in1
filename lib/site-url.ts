import "server-only";

/** The public address of the site, e.g. https://vitalitywatergh.com (SITE_URL wins, else the request's host). */
export function siteUrl(req: Request) {
  const fixed = process.env.SITE_URL?.trim();
  if (fixed) return fixed.replace(/\/$/, "");
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? new URL(req.url).host;
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto.split(",")[0]}://${host.split(",")[0]}`;
}
