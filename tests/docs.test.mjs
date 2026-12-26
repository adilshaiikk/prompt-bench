import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

const REQUIRED_DOCS = [
  "README.md",
  "CONTRIBUTING.md",
  "docs/README.md",
  "docs/user-guide.md",
  "docs/evaluation.md",
  "docs/promptbench-lite-integration.md",
  "docs/architecture.md",
  "docs/troubleshooting.md"
];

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
  return markdown.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, "");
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

function extractInternalLinks(markdown) {
  const content = stripFencedCodeBlocks(markdown);
  const links = [];
  const linkRe = /(?<!!)\[[^\]]*\]\(([^)]+)\)/g;
  let match;
  while ((match = linkRe.exec(content)) !== null) {
    const rawTarget = match[1].trim().replace(/\s+"[^"]*"$/, "");
    if (/^(https?:|mailto:)/i.test(rawTarget)) continue;
    links.push(rawTarget);
  }
  return links;
}

test("all required documentation files and screenshots exist and are non-empty", () => {
  for (const relPath of REQUIRED_DOCS) {
    const fullPath = path.join(root, relPath);
    assert.ok(fs.existsSync(fullPath), `Missing required doc: ${relPath}`);
    const content = fs.readFileSync(fullPath, "utf8").trim();
    assert.ok(content.length > 0, `Required doc is empty: ${relPath}`);
  }
  const screenshotPath = path.join(root, "docs", "images", "studio-heuristic.png");
  assert.ok(fs.existsSync(screenshotPath), "Missing docs/images/studio-heuristic.png");
  assert.ok(fs.statSync(screenshotPath).size > 0, "docs/images/studio-heuristic.png is empty");
});

test("all internal Markdown links resolve to existing files and anchors", () => {
  const mdFiles = getMarkdownFiles();
  for (const filePath of mdFiles) {
    const raw = fs.readFileSync(filePath, "utf8");
    const selfSlugs = extractHeadingSlugs(raw);
    for (const target of extractInternalLinks(raw)) {
      if (target.startsWith("#")) {
        const anchor = target.slice(1).toLowerCase();
        assert.ok(
          selfSlugs.has(anchor),
          `Broken self-anchor "${target}" in ${path.relative(root, filePath)}`
        );
        continue;
      }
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

test("navigation links in README.md and docs/README.md cover all documentation guides", () => {
  const readmeRaw = fs.readFileSync(path.join(root, "README.md"), "utf8");
  const readmeLinks = new Set(extractInternalLinks(readmeRaw).map((t) => t.split("#")[0]));
  for (const expected of [
    "CONTRIBUTING.md",
    "docs/README.md",
    "docs/user-guide.md",
    "docs/evaluation.md",
    "docs/promptbench-lite-integration.md",
    "docs/architecture.md",
    "docs/troubleshooting.md"
  ]) {
    assert.ok(readmeLinks.has(expected), `README.md is missing navigation link to ${expected}`);
  }

  const docsIndexRaw = fs.readFileSync(path.join(root, "docs", "README.md"), "utf8");
  const docsIndexLinks = new Set(extractInternalLinks(docsIndexRaw).map((t) => t.split("#")[0]));
  for (const expected of [
    "user-guide.md",
    "evaluation.md",
    "promptbench-lite-integration.md",
    "architecture.md",
    "troubleshooting.md",
    "../README.md",
    "../CONTRIBUTING.md"
  ]) {
    assert.ok(docsIndexLinks.has(expected), `docs/README.md is missing navigation link to ${expected}`);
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

  const readme = stripFencedCodeBlocks(fs.readFileSync(path.join(root, "README.md"), "utf8"));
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
