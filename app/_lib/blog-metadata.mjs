/**
 * @param {string} markdown
 * @returns {Record<string, string>}
 */
export function readFrontMatter(markdown) {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return {};

  return Object.fromEntries(
    match[1]
      .split(/\r?\n/)
      .map((line) => line.match(/^([^:]+):\s*(.*)$/))
      .filter((entry) => Boolean(entry))
      .map((entry) => {
        const [, key, value] = entry;
        return [key.trim(), value.trim().replace(/^['"]|['"]$/g, "")];
      }),
  );
}

/**
 * @param {string} markdown
 */
export function stripFrontMatter(markdown) {
  const match = markdown.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/);
  return match ? markdown.slice(match[0].length).trimStart() : markdown;
}

/**
 * @param {string} filename
 */
export function getTitleFromFilename(filename) {
  return filename
    .replace(/\.md$/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * @param {string | undefined} value
 */
function normalizeMetadataValue(value) {
  return value?.trim() || undefined;
}

/**
 * @param {string} filename
 * @param {Record<string, string>} frontMatter
 * @param {{ name?: string; description?: string } | undefined} generated
 */
export function resolveBlogMetadata(filename, frontMatter, generated) {
  return {
    title:
      normalizeMetadataValue(frontMatter.name) ??
      normalizeMetadataValue(generated?.name) ??
      getTitleFromFilename(filename),
    description:
      normalizeMetadataValue(frontMatter.description) ??
      normalizeMetadataValue(generated?.description),
  };
}
