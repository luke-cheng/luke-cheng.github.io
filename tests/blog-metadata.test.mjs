import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { resolveBlogMetadata } from "../app/_lib/blog-metadata.mjs";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const scriptPath = path.join(repositoryRoot, "scripts", "blog-metadata.mjs");

async function createFixture(t, posts) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "blog-metadata-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));

  const contentDirectory = path.join(directory, "content");
  const blogDirectory = path.join(contentDirectory, "blogs");
  const outputFile = path.join(directory, "github-output");
  const metadataFile = path.join(contentDirectory, "blog-metadata.generated.json");
  await mkdir(blogDirectory, { recursive: true });
  await writeFile(outputFile, "", "utf8");
  for (const [filename, markdown] of Object.entries(posts)) {
    await writeFile(path.join(blogDirectory, filename), markdown, "utf8");
  }

  const env = {
    ...process.env,
    CONTENT_DIR: contentDirectory,
    BLOG_METADATA_FILE: metadataFile,
    GITHUB_OUTPUT: outputFile,
  };
  return { contentDirectory, metadataFile, outputFile, env };
}

function runScript(command, env) {
  return spawnSync(process.execPath, [scriptPath, command], {
    cwd: repositoryRoot,
    encoding: "utf8",
    env,
  });
}

test("metadata resolution prefers front matter, then AI, then filename", () => {
  assert.deepEqual(
    resolveBlogMetadata(
      "filename-title.md",
      { name: "Front matter title", description: "Front matter description" },
      { name: "AI title", description: "AI description" },
    ),
    { title: "Front matter title", description: "Front matter description" },
  );
  assert.deepEqual(
    resolveBlogMetadata(
      "filename-title.md",
      { name: "Front matter title" },
      { name: "AI title", description: "AI description" },
    ),
    { title: "Front matter title", description: "AI description" },
  );
  assert.deepEqual(
    resolveBlogMetadata(
      "filename-title.md",
      {},
      { name: "AI title", description: "AI description" },
    ),
    { title: "AI title", description: "AI description" },
  );
  assert.deepEqual(resolveBlogMetadata("filename-title.md", {}, undefined), {
    title: "filename title",
    description: undefined,
  });
});

test("prepare collects every Markdown file with missing metadata", async (t) => {
  const fixture = await createFixture(t, {
    "complete.md": "---\nname: Complete\ndescription: Complete description\n---\nComplete body",
    "missing-name.md": "---\ndescription: Has a description\n---\nFirst draft",
    "missing-description.md": "---\nname: Has a name\n---\nSecond draft",
  });

  const result = runScript("prepare", fixture.env);
  assert.equal(result.status, 0, result.stderr);

  const input = JSON.parse(
    await readFile(path.join(fixture.contentDirectory, "blog-metadata-input.json"), "utf8"),
  );
  assert.deepEqual(
    input.posts.map(({ filename }) => filename),
    ["missing-description.md", "missing-name.md"],
  );
  assert.deepEqual(input.posts[0].missing, {
    name: false,
    description: true,
  });
  assert.deepEqual(input.posts[1].missing, {
    name: true,
    description: false,
  });
  assert.equal(input.posts[0].markdown, "Second draft");
  assert.equal(await readFile(fixture.metadataFile, "utf8"), "{}\n");
  assert.match(await readFile(fixture.outputFile, "utf8"), /has_missing=true/);
});

test("prepare disables inference when every post already has metadata", async (t) => {
  const fixture = await createFixture(t, {
    "complete.md": "---\nname: Complete\ndescription: Complete description\n---\nComplete body",
  });

  const result = runScript("prepare", fixture.env);
  assert.equal(result.status, 0, result.stderr);
  assert.match(await readFile(fixture.outputFile, "utf8"), /has_missing=false/);
  assert.deepEqual(
    JSON.parse(await readFile(path.join(fixture.contentDirectory, "blog-metadata-input.json"), "utf8")),
    { posts: [] },
  );
});

test("apply validates and writes metadata for multiple posts by filename", async (t) => {
  const fixture = await createFixture(t, {
    "first.md": "First draft",
    "second.md": "---\nname: Existing second title\n---\nSecond draft",
    "third.md": "---\ndescription: Existing third description\n---\nThird draft",
  });
  const prepared = runScript("prepare", fixture.env);
  assert.equal(prepared.status, 0, prepared.stderr);

  const responseFile = path.join(fixture.contentDirectory, "response.json");
  await writeFile(
    responseFile,
    JSON.stringify({
      posts: [
        { filename: "first.md", name: "First title", description: "First description" },
        { filename: "second.md", description: "Generated second description" },
        { filename: "third.md", name: "Generated third title" },
      ],
    }),
    "utf8",
  );

  const result = runScript("apply", {
    ...fixture.env,
    BLOG_METADATA_RESPONSE_FILE: responseFile,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(await readFile(fixture.metadataFile, "utf8")), {
    "first.md": { name: "First title", description: "First description" },
    "second.md": { description: "Generated second description" },
    "third.md": { name: "Generated third title" },
  });
});

test("apply rejects non-JSON inference responses without replacing output", async (t) => {
  const fixture = await createFixture(t, { "first.md": "First draft" });
  const prepared = runScript("prepare", fixture.env);
  assert.equal(prepared.status, 0, prepared.stderr);

  const responseFile = path.join(fixture.contentDirectory, "response.txt");
  await writeFile(responseFile, "```json\n{}\n```", "utf8");
  const result = runScript("apply", {
    ...fixture.env,
    BLOG_METADATA_RESPONSE_FILE: responseFile,
  });

  assert.notEqual(result.status, 0);
  assert.equal(await readFile(fixture.metadataFile, "utf8"), "{}\n");
});
