import Link from "next/link";
import { getContent } from "@/lib/services/content";
import { PageBanner } from "@/components/Sections";
import BlogSidebar from "@/components/BlogSidebar";
import SortSelect from "@/components/SortSelect";
import { ArrowIcon } from "@/components/Icons";
import { formatDate } from "@/lib/format";

export const metadata = { title: "Blog" };

const PER_PAGE = 6;

/* eslint-disable @next/next/no-img-element */
export default async function BlogPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; sort?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const { blog } = await getContent();
  const published = blog.posts.filter((p) => p.published);
  const category = sp.category && blog.categories.includes(sp.category) ? sp.category : undefined;
  const sort = sp.sort === "oldest" ? "oldest" : "recent";

  const list = published
    .filter((p) => !category || p.category === category)
    .sort((a, b) => (sort === "recent" ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)));

  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const page = Math.min(pages, Math.max(1, Number(sp.page) || 1));
  const shown = list.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  const href = (p: number) => {
    const q = new URLSearchParams();
    if (category) q.set("category", category);
    if (sort !== "recent") q.set("sort", sort);
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return `/blog${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <PageBanner banner={blog.banner} dark shape="curvy" />
      <section className="section">
        <div className="container blog-layout">
          <div>
            <div className="blog-toolbar">
              <h2 className="h3">{category ?? "Latest Articles"}</h2>
              <SortSelect value={sort} />
            </div>
            {shown.length === 0 ? (
              <p className="empty">No articles here yet.</p>
            ) : (
              <div className="post-grid">
                {shown.map((p) => (
                  <article key={p.slug} className="post-card">
                    <Link href={`/blog/${p.slug}`} className="post-card-img">
                      <img src={p.image} alt="" loading="lazy" />
                    </Link>
                    <div className="post-meta">
                      <span className="pill pill--blue">{p.category}</span>
                      <time dateTime={p.date}>{formatDate(p.date)}</time>
                    </div>
                    <h3>
                      <Link href={`/blog/${p.slug}`}>{p.title}</Link>
                    </h3>
                    <p>{p.excerpt}</p>
                    <Link href={`/blog/${p.slug}`} className="read-more">
                      Read More <ArrowIcon size={14} />
                    </Link>
                  </article>
                ))}
              </div>
            )}
            {pages > 1 && (
              <nav className="pager" aria-label="Pages">
                {page > 1 && <Link href={href(page - 1)} aria-label="Previous page">‹</Link>}
                {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
                  <Link key={n} href={href(n)} className={n === page ? "is-active" : ""}>
                    {n}
                  </Link>
                ))}
                {page < pages && <Link href={href(page + 1)} aria-label="Next page">›</Link>}
              </nav>
            )}
          </div>
          <BlogSidebar posts={published} categories={blog.categories} activeCategory={category} />
        </div>
      </section>
    </>
  );
}
