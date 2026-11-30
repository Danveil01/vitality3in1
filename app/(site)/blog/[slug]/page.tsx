import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getContent, readContent } from "@/lib/services/content";
import { PageBanner } from "@/components/Sections";
import BlogSidebar from "@/components/BlogSidebar";
import { formatDate } from "@/lib/format";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = (await readContent()).blog?.posts.find((p) => p.slug === slug && p.published);
  return post ? { title: post.title, description: post.excerpt } : { title: "Article not found" };
}

/** Very small text format: blank line = new paragraph, "## " = heading, "- " = bullet. */
function Body({ text }: { text: string }) {
  const blocks = text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  return (
    <div className="article-body">
      {blocks.map((b, i) => {
        const lines = b.split("\n");
        const out: React.ReactNode[] = [];
        let bullets: string[] = [];
        const flush = () => {
          if (bullets.length) out.push(<ul key={`u${out.length}`}>{bullets.map((x) => <li key={x}>{x}</li>)}</ul>);
          bullets = [];
        };
        for (const line of lines) {
          if (line.startsWith("## ")) {
            flush();
            out.push(<h2 key={`h${out.length}`}>{line.slice(3)}</h2>);
          } else if (line.startsWith("- ")) bullets.push(line.slice(2));
          else {
            flush();
            out.push(<p key={`p${out.length}`}>{line}</p>);
          }
        }
        flush();
        return <div key={i}>{out}</div>;
      })}
    </div>
  );
}

/* eslint-disable @next/next/no-img-element */
export default async function PostPage({ params }: Props) {
  const { slug } = await params;
  const { blog } = await getContent();
  const published = blog.posts.filter((p) => p.published);
  const post = published.find((p) => p.slug === slug);
  if (!post) notFound();

  return (
    <>
      <PageBanner banner={blog.banner} dark shape="curvy" />
      <section className="section">
        <div className="container blog-layout">
          <article className="article">
            <nav className="breadcrumb" aria-label="Breadcrumb">
              <Link href="/">Home</Link> / <Link href="/blog">Blog</Link> / <span>{post.title}</span>
            </nav>
            <div className="post-meta">
              <span className="pill pill--blue">{post.category}</span>
              <time dateTime={post.date}>{formatDate(post.date)}</time>
            </div>
            <h1 className="article-title">{post.title}</h1>
            <img className="article-img" src={post.image} alt="" />
            <Body text={post.body} />
            <Link href="/blog" className="read-more">
              ← Back to all articles
            </Link>
          </article>
          <BlogSidebar posts={published} categories={blog.categories} activeCategory={post.category} />
        </div>
      </section>
    </>
  );
}
