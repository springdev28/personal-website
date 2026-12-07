"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const APP_SRC = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");

function loadClientHelpers() {
  const start = APP_SRC.indexOf("function safe(");
  const end = APP_SRC.indexOf("function canvasArt(");
  assert.notEqual(start, -1, "safe() is missing from app.js");
  assert.notEqual(end, -1, "canvasArt() is missing from app.js");
  assert.ok(start < end, "helper block in app.js moved; update this test");
  assert.match(APP_SRC.slice(start, end), /function mediaAttrs\(/);
  assert.match(APP_SRC.slice(start, end), /function projectCard\(/);

  const sandbox = {};
  vm.runInNewContext(
    `${APP_SRC.slice(start, end)}
      this.safe = safe;
      this.tags = tags;
      this.mediaAttrs = mediaAttrs;
      this.projectCard = projectCard;`,
    sandbox
  );
  return sandbox;
}

test("project and documentation pages keep the prerendered body instead of renderPage", () => {
  assert.match(
    APP_SRC,
    /if \(page !== "project" && page !== "documentation"\) renderPage\(\);/
  );

  const map = APP_SRC.match(
    /function renderPage\(\) \{\s*\(\{([\s\S]*?)\}\[page\] \|\| renderHome\)/
  );
  assert.ok(map, "renderPage dispatch map is missing");
  assert.equal(map[1].includes("project:"), false);
  assert.equal(map[1].includes("documentation:"), false);
});

test("search results send visitors to /projects/:id/ rather than work hashes", () => {
  assert.match(
    APP_SRC,
    /href: `\/projects\/\$\{p\.id\}\/`/
  );
  assert.equal(APP_SRC.includes('href: `work.html#project-${p.id}`'), false);
  assert.equal(APP_SRC.includes('href: `#project-${p.id}`'), false);
});

test("projectCard escapes copy, ids, images, and visit URLs", () => {
  const { projectCard } = loadClientHelpers();
  const html = projectCard({
    id: 'alpha"><img src=x>',
    title: 'Safe <title>',
    type: "<Tool>",
    year: "2026",
    category: 'AI" onclick="alert(1)',
    summary: 'a & b <c>',
    tags: ["<tag>", "it's $&"],
    href: 'https://example.com/"onclick="alert(1)',
    image: 'x" onerror="alert(1)',
  });

  assert.equal(html.includes("<script>"), false);
  assert.equal(html.includes("<img src=x>"), false);
  assert.equal(html.includes('onclick="alert(1)'), false);
  assert.equal(html.includes('onerror="alert(1)'), false);
  assert.match(html, /id="project-alpha&quot;&gt;&lt;img src=x&gt;"/);
  assert.match(html, /href="\/projects\/alpha&quot;&gt;&lt;img src=x&gt;\//);
  assert.match(html, /<h2>Safe &lt;title&gt;<\/h2>/);
  assert.match(html, /a &amp; b &lt;c&gt;/);
  assert.match(html, /data-category="AI&quot; onclick=&quot;alert\(1\)"/);
  assert.match(html, /src="x&quot; onerror=&quot;alert\(1\)"/);
  assert.match(html, /href="https:\/\/example\.com\/&quot;onclick=&quot;alert\(1\)"/);
  assert.match(html, /&lt;tag&gt;/);
  assert.match(html, /it&#039;s \$&amp;/);
});

test("projectCard omits Visit site when href is missing or empty", () => {
  const { projectCard } = loadClientHelpers();
  const withoutHref = projectCard({
    id: "alpha",
    title: "Alpha",
    type: "Tool",
    year: "2026",
    category: "Tools",
    summary: "A summary.",
    tags: [],
  });
  const emptyHref = projectCard({
    id: "beta",
    title: "Beta",
    type: "Tool",
    year: "2026",
    category: "Tools",
    summary: "A summary.",
    tags: [],
    href: "",
  });

  assert.match(withoutHref, /href="\/projects\/alpha\/"/);
  assert.equal(withoutHref.includes("Visit site"), false);
  assert.match(emptyHref, /href="\/projects\/beta\/"/);
  assert.equal(emptyHref.includes("Visit site"), false);
});

test("mediaAttrs emits logo CSS custom properties and the is-logo class", () => {
  const { mediaAttrs, projectCard } = loadClientHelpers();

  const both = mediaAttrs({ imageBg: "#ffffff", imageScale: "88%" });
  assert.equal(both.cls, " is-logo");
  assert.equal(both.style, ' style="--img-bg:#ffffff;--logo-max:88%"');

  const bgOnly = mediaAttrs({ imageBg: "#091411" });
  assert.equal(bgOnly.cls, " is-logo");
  assert.equal(bgOnly.style, ' style="--img-bg:#091411"');

  const scaleOnly = mediaAttrs({ imageScale: "76%" });
  assert.equal(scaleOnly.cls, "");
  assert.equal(scaleOnly.style, ' style="--logo-max:76%"');

  const none = mediaAttrs({});
  assert.equal(none.cls, "");
  assert.equal(none.style, "");

  const html = projectCard({
    id: "alpha",
    title: "Alpha",
    type: "Tool",
    year: "2026",
    category: "Tools",
    summary: "A summary.",
    tags: [],
    image: "logo.png",
    imageBg: "#ffffff",
    imageScale: "88%",
  });
  assert.match(html, /class="project-art has-media is-logo"/);
  assert.match(html, /style="--img-bg:#ffffff;--logo-max:88%"/);
  assert.match(html, /src="logo\.png"/);
});

test("projectCard without an image uses an escaped title cover", () => {
  const { projectCard } = loadClientHelpers();
  const html = projectCard({
    id: "phaseward",
    title: 'No <img src=x>',
    type: "Study",
    year: "2026",
    category: "Research",
    summary: "A summary.",
    tags: [],
  });

  assert.equal(html.includes("<img"), false);
  assert.equal(html.includes("is-logo"), false);
  assert.match(html, /<span class="project-cover-title">No &lt;img src=x&gt;<\/span>/);
  assert.match(html, /href="\/projects\/phaseward\/"/);
  assert.equal(html.includes("Visit site"), false);
});

test("search indexes the documentation page alongside project routes", () => {
  assert.match(
    APP_SRC,
    /title: "Documentation", meta: "Work", text: "Project documentation index", href: "documentation\.html"/
  );
  assert.match(APP_SRC, /href: `\/projects\/\$\{p\.id\}\/`/);
});
