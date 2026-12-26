import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

function getMarkdownFiles() {
  const files = [
    path.join(root, "README.md"),
    path.join(root, "CONTRIBUTING.md")
  ];
  const docsDir = path.join(root, "docs");
  for (const entry of fs.readdirSync(docsDir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith(".md")) {
      files.push(path.join(docsDir, entry.name));
    }
  }
  return files;
}

function stripFencedCodeBlocks(markdown) {
  return markdown.replace(/```[\s\S]*?```/g, "");
}

function slugifyHeading(text) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[`*_~]/g, "")
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-");
}

function extractHeadingSlugs(markdown) {
  const slugs = new Set();
  for (const line of stripFencedCodeBlocks(markdown).split(/\r?\n/)) {
    const match = line.match(/^#{1,6}\s+(.+?)\s*$/);
    if (match) {
      slugs.add(slugifyHeading(match[1]));
    }
  }
  return slugs;
}

test("all internal Markdown links resolve to existing files and anchors", () => {
  const mdFiles = getMarkdownFiles();
  for (const filePath of mdFiles) {
    const raw = fs.readFileSync(filePath, "utf8");
    const content = stripFencedCodeBlocks(raw);
    const linkRe = /(?<!!)\[[^\]]*\]\(([^)]+)\)/g;
    let match;
    while ((match = linkRe.exec(content)) !== null) {
      const target = match[1].trim();
      if (/^(https?:|mailto:|#)/i.test(target)) continue;
      const [relTarget, anchor] = target.split("#");
      const resolved = path.resolve(path.dirname(filePath), relTarget);
      assert.ok(
        fs.existsSync(resolved),
        `Broken link "${target}" in ${path.relative(root, filePath)} (resolved: ${resolved})`
      );
      if (anchor && resolved.endsWith(".md")) {
        const targetContent = fs.readFileSync(resolved, "utf8");
        const slugs = extractHeadingSlugs(targetContent);
        assert.ok(
          slugs.has(anchor.toLowerCase()),
          `Broken anchor "#${anchor}" in ${path.relative(root, filePath)} -> ${relTarget}`
        );
      }
    }
  }
});

test("all Markdown image paths exist on disk and README embeds studio-heuristic.png with alt text", () => {
  const mdFiles = getMarkdownFiles();
  for (const filePath of mdFiles) {
    const raw = fs.readFileSync(filePath, "utf8");
    const content = stripFencedCodeBlocks(raw);
    const imgRe = /!\[([^\]]*)\]\(([^)]+)\)/g;
    let match;
    while ((match = imgRe.exec(content)) !== null) {
      const alt = match[1].trim();
      const target = match[2].trim();
      if (/^https?:\/\//i.test(target)) continue;
      assert.ok(alt.length > 0, `Image "${target}" in ${path.relative(root, filePath)} is missing alt text`);
      const resolved = path.resolve(path.dirname(filePath), target);
      assert.ok(
        fs.existsSync(resolved),
        `Missing image "${target}" referenced in ${path.relative(root, filePath)}`
      );
    }
  }

  const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
  assert.match(readme, /!\[[^\]]+\]\(docs\/images\/studio-heuristic\.png\)/);
  assert.ok(fs.existsSync(path.join(root, "docs", "images", "studio-heuristic.png")));
});

test("all JSON code blocks in documentation are valid unless explicitly marked invalid-json", () => {
  const mdFiles = getMarkdownFiles();
  for (const filePath of mdFiles) {
    const raw = fs.readFileSync(filePath, "utf8");
    const blockRe = /(?:(<!--\s*invalid-json\s*-->)\s*\r?\n)?```json\s*\r?\n([\s\S]*?)```/g;
    let match;
    while ((match = blockRe.exec(raw)) !== null) {
      const isMarkedInvalid = Boolean(match[1]);
      const jsonText = match[2].trim();
      if (isMarkedInvalid) {
        assert.throws(
          () => JSON.parse(jsonText),
          `Block marked <!-- invalid-json --> in ${path.relative(root, filePath)} unexpectedly parsed as valid JSON`
        );
      } else {
        assert.doesNotThrow(
          () => JSON.parse(jsonText),
          `Invalid JSON block in ${path.relative(root, filePath)}:\n${jsonText}`
        );
      }
    }
  }
});
