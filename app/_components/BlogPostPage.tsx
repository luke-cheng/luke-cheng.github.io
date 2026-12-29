"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { BlogPost } from "@/app/_lib/blog.server";
import { renderMarkdown, stripFrontMatter } from "@/app/_lib/markdown";
import { MARKDOWN_SANITIZER, sanitizeHtml } from "@/app/_lib/html-sanitizer";
import GenerationNotice from "@/app/_components/GenerationNotice";

type BlogPostPageProps = {
  post: BlogPost;
  draft: string;
  initialArticleHtml: string;
};

const MODEL_OPTIONS: LanguageModelCreateCoreOptions = {
  expectedInputs: [{ type: "text", languages: ["en"] }],
  expectedOutputs: [{ type: "text", languages: ["en"] }],
};

function BlogPostPage({ post, draft, initialArticleHtml }: BlogPostPageProps) {
  const [article, setArticle] = useState(initialArticleHtml);
  const [isExpanding, setIsExpanding] = useState(false);
  const [expansionError, setExpansionError] = useState("");

  useEffect(() => {
    let active = true;
    let session: LanguageModel | null = null;
    const storageKey = `blog_post_expanded_${post.slug}`;

    const expandDraft = async () => {
      try {
        const cached = sessionStorage.getItem(storageKey);
        if (cached) {
          if (active) {
            setArticle(cached);
          }
          return;
        }
      } catch {
        // sessionStorage might be restricted or unavailable
      }

      if (typeof LanguageModel === "undefined") {
        if (active) {
          setExpansionError(
            "Your browser's on-device AI is unavailable, so this draft is shown as-is.",
          );
        }
        return;
      }

      setIsExpanding(true);
      try {
        session = await LanguageModel.create(MODEL_OPTIONS);
        if (!active) {
          session.destroy();
          return;
        }

        const articleDraft = stripFrontMatter(draft).trim();
        const stream = session.promptStreaming(
          `Turn this rough draft into a complete blog post. Preserve its central idea and factual claims. Restructure and rewrite it into clear sections, keep it concise for readers in the social media era, and return Markdown only.\n\nDraft:\n${articleDraft}`,
        );
        const reader = stream.getReader();
        let expanded = "";

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!active) return;

            expanded += value;
            setArticle(sanitizeHtml(renderMarkdown(expanded), MARKDOWN_SANITIZER));
          }
        } finally {
          reader.releaseLock();
        }

        if (active) {
          const sanitized = sanitizeHtml(renderMarkdown(expanded), MARKDOWN_SANITIZER);
          try {
            sessionStorage.setItem(storageKey, sanitized);
          } catch {
            // Ignore sessionStorage quota or access errors
          }
        }
      } catch (error) {
        if (active) {
          setExpansionError(error instanceof Error ? error.message : String(error));
        }
      } finally {
        session?.destroy();
        if (active) setIsExpanding(false);
      }
    };

    void expandDraft();
    return () => {
      active = false;
      session?.destroy();
    };
  }, [draft, post.slug]);

  return (
    <main className="blog-article-page">
      <Link className="all-posts-link" href="/thoughts/">← All posts</Link>
      {isExpanding && (
        <GenerationNotice
          title="Writing..."
          description="Turning this draft into a real article."
        />
      )}
      {expansionError && (
        <p className="blog-ai-note">Showing the original draft. {expansionError}</p>
      )}
      <header className="page-heading">
        <h1>{post.title}</h1>
      </header>
      <article dangerouslySetInnerHTML={{ __html: article }} />
    </main>
  );
}

export default BlogPostPage;
