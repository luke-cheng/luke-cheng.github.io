import { appendFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { readFrontMatter, stripFrontMatter } from "../app/_lib/blog-metadata.mjs";

const contentDirectory = path.resolve(process.cwd(), process.env.CONTENT_DIR ?? "content-source");
const blogDirectory = path.join(contentDirectory, "blogs");
const inputFile = path.join(contentDirectory, "blog-metadata-input.json");
const metadataFile = path.resolve(
  process.cwd(),
  process.env.BLOG_METADATA_FILE ?? path.join(contentDirectory, "blog-metadata.generated.json"),
);

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function prepare() {
  const files = (await readdir(blogDirectory))
    .filter((file) => file.endsWith(".md"))
    .sort((first, second) => first.localeCompare(second));
  const posts = [];

  for (const filename of files) {
    const markdown = await readFile(path.join(blogDirectory, filename), "utf8");
    const frontMatter = readFrontMatter(markdown);
    const missing = {
      name: !frontMatter.name?.trim(),
      description: !frontMatter.description?.trim(),
    };
    if (!missing.name && !missing.description) continue;

    posts.push({ filename, markdown: stripFrontMatter(markdown), missing });
  }

  await mkdir(contentDirectory, { recursive: true });
  await writeFile(inputFile, `${JSON.stringify({ posts }, null, 2)}\n`, "utf8");
  await writeFile(metadataFile, "{}\n", "utf8");

  const githubOutput = process.env.GITHUB_OUTPUT;
  if (!githubOutput) {
    throw new Error("GITHUB_OUTPUT must be set when preparing blog metadata.");
  }
  await appendFile(githubOutput, `has_missing=${posts.length > 0}\n`, "utf8");
  console.log(`Prepared inference input for ${posts.length} blog post(s).`);
}

async function apply() {
  const responseFile = process.env.BLOG_METADATA_RESPONSE_FILE;
  if (!responseFile) {
    throw new Error("BLOG_METADATA_RESPONSE_FILE must point to the inference response file.");
  }

  const input = JSON.parse(await readFile(inputFile, "utf8"));
  if (!isRecord(input) || !Array.isArray(input.posts)) {
    throw new Error("Blog metadata inference input has an invalid structure.");
  }

  const expectedFilenames = new Set(
    input.posts.map((post) => {
      if (!isRecord(post) || typeof post.filename !== "string") {
        throw new Error("Blog metadata inference input contains an invalid post.");
      }
      if (
        !isRecord(post.missing) ||
        typeof post.missing.name !== "boolean" ||
        typeof post.missing.description !== "boolean"
      ) {
        throw new Error("Blog metadata inference input contains invalid missing fields.");
      }
      return post.filename;
    }),
  );
  if (expectedFilenames.size !== input.posts.length) {
    throw new Error("Blog metadata inference input contains duplicate filenames.");
  }

  const response = JSON.parse(await readFile(responseFile, "utf8"));
  if (!isRecord(response) || !Array.isArray(response.posts)) {
    throw new Error("AI inference response must be a JSON object with a posts array.");
  }
  if (response.posts.length !== expectedFilenames.size) {
    throw new Error("AI inference response must include every requested blog post exactly once.");
  }

  const inputPostsByFilename = new Map(
    input.posts.map((post) => [post.filename, post]),
  );
  const generatedMetadata = {};
  for (const post of response.posts) {
    if (!isRecord(post) || typeof post.filename !== "string") {
      throw new Error("AI inference response contains a post without a filename.");
    }
    if (!expectedFilenames.has(post.filename)) {
      throw new Error(`AI inference returned an unexpected blog filename: ${post.filename}`);
    }
    if (Object.hasOwn(generatedMetadata, post.filename)) {
      throw new Error(`AI inference returned duplicate metadata for ${post.filename}.`);
    }

    const inputPost = inputPostsByFilename.get(post.filename);
    if (!inputPost) {
      throw new Error(`AI inference returned metadata for an unrequested post: ${post.filename}`);
    }

    const missing = inputPost.missing;
    const allowedKeys = new Set([
      "filename",
      ...(missing.name ? ["name"] : []),
      ...(missing.description ? ["description"] : []),
    ]);
    if (Object.keys(post).some((key) => !allowedKeys.has(key))) {
      throw new Error(`AI inference returned unexpected fields for ${post.filename}.`);
    }
    if (missing.name && (typeof post.name !== "string" || !post.name.trim())) {
      throw new Error(`AI inference did not return a name for ${post.filename}.`);
    }
    if (
      missing.description &&
      (typeof post.description !== "string" || !post.description.trim())
    ) {
      throw new Error(`AI inference returned an invalid description for ${post.filename}.`);
    }

    generatedMetadata[post.filename] = {
      ...(missing.name ? { name: post.name.trim() } : {}),
      ...(missing.description ? { description: post.description.trim() } : {}),
    };
  }

  if ([...expectedFilenames].some((filename) => !Object.hasOwn(generatedMetadata, filename))) {
    throw new Error("AI inference response omitted metadata for one or more blog posts.");
  }

  await writeFile(metadataFile, `${JSON.stringify(generatedMetadata, null, 2)}\n`, "utf8");
  console.log(`Validated AI metadata for ${Object.keys(generatedMetadata).length} blog post(s).`);
}

const command = process.argv[2];
if (command === "prepare") {
  await prepare();
} else if (command === "apply") {
  await apply();
} else {
  throw new Error("Usage: node scripts/blog-metadata.mjs <prepare|apply>");
}
