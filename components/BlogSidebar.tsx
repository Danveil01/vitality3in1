import Link from "next/link";
import type { Post } from "@/lib/types";
import { NewsletterForm } from "./Forms";

/* eslint-disable @next/next/no-img-element */
export default function BlogSidebar({
  posts,
  categories,
  activeCategory,
}: {
  posts: Post[];
  categories: string[];
  activeCategory?: string;
}) {
  const count = (c: string) => posts.filter((p) => p.category === c).length;
  const recent = [...posts].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  return (
    <aside className="blog-sidebar">
      <section className="side-box">
        <h3>Categories</h3>
        <ul className="cat-list">
          <li className={!activeCategory ? "is-active" : ""}>
            <Link href="/blog">All Categories</Link>
            <span>{posts.length}</span>
          </li>
          {categories.map((c) => (
            <li key={c} className={activeCategory === c ? "is-active" : ""}>
              <Link href={`/blog?category=${encodeURIComponent(c)}`}>{c}</Link>
              <span>{count(c)}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="side-box">
        <h3>Recent Post</h3>
        <ul className="recent-list">
          {recent.map((p) => (
            <li key={p.slug}>
              <Link href={`/blog/${p.slug}`}>
                <img src={p.image} alt="" loading="lazy" />
                <span>{p.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section className="side-box side-box--plain">
        <h3>Newsletter</h3>
        <p>Subscribe to get the latest updates and articles.</p>
        <NewsletterForm />
      </section>
    </aside>
  );
}
