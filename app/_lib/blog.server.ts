import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFrontMatter, resolveBlogMetadata } from "@/app/_lib/blog-metadata.mjs";

export type BlogPost = {
  slug: string;
  title: string;
  createdDate: string;
  updatedDate: string;
  description?: string;
  filename: string;
};

type GeneratedBlogMetadata = {
  name?: string;
  description?: string;
};

// Content is checked out by the Pages workflow from luke-cheng/luke-cheng.
// Keeping it outside public prevents the source Markdown from becoming part of
// the site artifact except where a page deliberately renders it.
const contentDirectory = path.resolve(process.cwd(), process.env.CONTENT_DIR ?? "content-source");
const blogDirectory = path.join(contentDirectory, "blogs");
const generatedMetadataFile = process.env.BLOG_METADATA_FILE
  ? path.resolve(process.cwd(), process.env.BLOG_METADATA_FILE)
  : undefined;
const execFileAsync = promisify(execFile);

let generatedMetadataPromise:
  | Promise<Record<string, GeneratedBlogMetadata>>
  | undefined;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function getGeneratedMetadata(): Promise<Record<string, GeneratedBlogMetadata>> {
  if (!generatedMetadataFile) return {};

  generatedMetadataPromise ??= readFile(generatedMetadataFile, "utf8").then((content) => {
    const parsed: unknown = JSON.parse(content);
    if (!isRecord(parsed)) {
      throw new Error(`Generated blog metadata must be a JSON object: ${generatedMetadataFile}`);
    }

    const metadata: Record<string, GeneratedBlogMetadata> = {};
    for (const [filename, value] of Object.entries(parsed)) {
      if (!/\.md$/i.test(filename) || !isRecord(value)) {
        throw new Error(`Invalid generated blog metadata entry: ${filename}`);
      }
      if (Object.keys(value).some((key) => key !== "name" && key !== "description")) {
        throw new Error(`Unexpected generated blog metadata field for ${filename}`);
      }

      const name = value.name;
      const description = value.description;
      if (name !== undefined && typeof name !== "string") {
        throw new Error(`Invalid generated blog name for ${filename}`);
      }
      if (description !== undefined && typeof description !== "string") {
        throw new Error(`Invalid generated blog description for ${filename}`);
      }

      metadata[filename] = { name, description };
    }
    return metadata;
  });

  return generatedMetadataPromise;
}

async function getGitAddedDate(filename: string) {
  try {
    const { stdout } = await execFileAsync("git", [
      "-C",
      blogDirectory,
      "log",
      "--diff-filter=A",
      "--follow",
      "--format=%aI",
      "--reverse",
      "--",
      filename,
    ]);
    const firstCommitDate = stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean);
    return firstCommitDate ? firstCommitDate.slice(0, 10) : "";
  } catch {
    return "";
  }
}

async function getGitLastUpdatedDate(filename: string) {
  try {
    const { stdout } = await execFileAsync("git", [
      "-C",
      blogDirectory,
      "log",
      "--format=%aI",
      "--",
      filename,
    ]);
    const latestCommitDate = stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean);
    return latestCommitDate ? latestCommitDate.slice(0, 10) : "";
  } catch {
    return "";
  }
}

export async function getBlogPosts(): Promise<BlogPost[]> {
  let files: string[];
  try {
    files = (await readdir(blogDirectory)).filter((file) => file.endsWith(".md"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const generatedMetadata = await getGeneratedMetadata();
  const fileSet = new Set(files);
  const unknownGeneratedFiles = Object.keys(generatedMetadata).filter((filename) => !fileSet.has(filename));
  if (unknownGeneratedFiles.length > 0) {
    throw new Error(
      `Generated blog metadata refers to missing Markdown files: ${unknownGeneratedFiles.join(", ")}`,
    );
  }

  const posts = await Promise.all(
    files.map(async (filename): Promise<BlogPost> => {
      const filePath = path.join(blogDirectory, filename);
      const markdown = await readFile(filePath, "utf8");
      const data = readFrontMatter(markdown);
      const metadata = resolveBlogMetadata(filename, data, generatedMetadata[filename]);
      const slug = filename.replace(/\.md$/i, "");
      const createdDate = (await getGitAddedDate(filename)) || data.date || "";
      const updatedDate = (await getGitLastUpdatedDate(filename)) || createdDate;
      return {
        slug,
        title: metadata.title,
        createdDate,
        updatedDate,
        description: metadata.description,
        filename,
      };
    }),
  );

  return posts.sort((first, second) => second.createdDate.localeCompare(first.createdDate));
}

export async function getBlogPost(slug: string) {
  let normalizedSlug = slug;
  try {
    normalizedSlug = decodeURIComponent(slug);
  } catch {
    // Keep malformed route values as-is so the normal not-found path handles them.
  }

  const post = (await getBlogPosts()).find((item) => item.slug === normalizedSlug);
  if (!post) return null;

  return {
    ...post,
    draft: await readFile(path.join(blogDirectory, post.filename), "utf8"),
  };
}
