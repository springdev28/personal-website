"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const APP_SRC = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");

function loadLivePortfolio() {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../content.js"), "utf8"), sandbox, {
    timeout: 5000,
  });
  return sandbox.window.portfolio;
}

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

function loadSearchHelpers(portfolio) {
  const safeStart = APP_SRC.indexOf("function safe(");
  const safeEnd = APP_SRC.indexOf("function identitySymbol(");
  const albumsStart = APP_SRC.indexOf("function getAlbums(");
  const albumsEnd = APP_SRC.indexOf("function imageList(");
  const searchStart = APP_SRC.indexOf("function searchable(");
  const searchEnd = APP_SRC.indexOf("function renderSearch(");

  assert.notEqual(safeStart, -1, "safe() is missing from app.js");
  assert.notEqual(albumsStart, -1, "getAlbums() is missing from app.js");
  assert.notEqual(searchStart, -1, "searchable() is missing from app.js");
  assert.notEqual(searchEnd, -1, "renderSearch() is missing from app.js");
  assert.ok(safeStart < safeEnd, "safe() block in app.js moved; update this test");
  assert.ok(albumsStart < albumsEnd, "getAlbums() block in app.js moved; update this test");
  assert.ok(searchStart < searchEnd, "searchable() block in app.js moved; update this test");

  const sandbox = { data: portfolio };
  vm.runInNewContext(
    `${APP_SRC.slice(safeStart, safeEnd)}
      ${APP_SRC.slice(albumsStart, albumsEnd)}
      ${APP_SRC.slice(searchStart, searchEnd)}
      this.safe = safe;
      this.searchable = searchable;
      this.searchResultMarkup = searchResultMarkup;`,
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
  assert.equal(/\bfunction renderProject\b/.test(APP_SRC), false);
  assert.equal(/\bfunction renderDocumentation\b/.test(APP_SRC), false);
});

test("stale work hashes only scroll to the card and do not reopen a project dialog", () => {
  assert.match(
    APP_SRC,
    /if \(page === "work" && location\.hash\.startsWith\("#project-"\)\) \{\s*document\.getElementById\(location\.hash\.slice\(1\)\)\?\.scrollIntoView\(\);/
  );
  assert.equal(APP_SRC.includes("function openProject("), false);
  assert.equal(APP_SRC.includes("location.hash.replace"), false);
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
  const visit = projectCard({
    id: "gamma",
    title: "Gamma",
    type: "Tool",
    year: "2026",
    category: "Tools",
    summary: "A summary.",
    tags: [],
    href: "https://gamma.example",
  });

  assert.match(withoutHref, /href="\/projects\/alpha\/"/);
  assert.equal(withoutHref.includes("Visit site"), false);
  assert.match(emptyHref, /href="\/projects\/beta\/"/);
  assert.equal(emptyHref.includes("Visit site"), false);
  assert.match(
    visit,
    /href="https:\/\/gamma\.example" target="_blank" rel="noopener noreferrer" aria-label="Visit Gamma"/
  );
});

test("tags escapes every item used on project cards", () => {
  const { tags } = loadClientHelpers();
  const html = tags(['<img src=x onerror=alert(1)>', 'a & b', '"quoted"']);

  assert.equal(html.includes("<img"), false);
  assert.match(html, /<span class="tag">&lt;img src=x onerror=alert\(1\)&gt;<\/span>/);
  assert.match(html, /a &amp; b/);
  assert.match(html, /&quot;quoted&quot;/);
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
  assert.match(APP_SRC, /class="button documentation-link" href="documentation\.html"/);
  assert.match(APP_SRC, /data-filter="\$\{safe\(cat\)\}"/);
});

test("project details open as pages, not a documentation dialog", () => {
  assert.equal(APP_SRC.includes("function openProject("), false);
  assert.equal(APP_SRC.includes("data-open-project"), false);
  assert.equal(APP_SRC.includes("project-dialog"), false);
  assert.match(APP_SRC, /class="project-page-link"/);
  assert.match(APP_SRC, /View project/);
});

test("searchable sends live projects to nested URLs and indexes documentation", () => {
  const portfolio = loadLivePortfolio();
  const { searchable } = loadSearchHelpers(portfolio);
  const index = searchable();
  const docs = index.find((item) => item.href === "documentation.html");

  assert.equal(docs.title, "Documentation");
  assert.equal(docs.meta, "Work");
  for (const project of portfolio.projects) {
    const hit = index.find((item) => item.href === `/projects/${project.id}/` && item.title === project.title);
    assert.ok(hit, project.id);
    assert.equal(hit.meta, project.type, project.id);
  }
  assert.ok(index.some((item) => item.href === "/projects/iter/" && item.title === "Iter.ai"));
  assert.ok(index.some((item) => item.href === "/projects/e-donation/" && item.title === "E-Donation"));
  assert.equal(index.some((item) => /work\.html#project-/.test(item.href)), false);
  assert.equal(index.some((item) => item.href === "work.html" && item.meta !== "Page"), false);
});

test("searchResultMarkup escapes copy and keeps project hits on nested URLs", () => {
  const { searchResultMarkup } = loadSearchHelpers({
    pages: [["work", "Work", "work.html"]],
    projects: [
      {
        id: 'alpha"><img src=x>',
        title: 'Safe <title>',
        type: "<Tool>",
        summary: 'a & b <c>',
      },
    ],
    research: [],
    posts: [],
    logProjects: [{ title: "Logs", type: "Archive", description: "History", href: "javascript:alert(1)" }],
    casparelLogs: [],
    artAlbums: [],
  });

  const html = searchResultMarkup("safe");
  assert.match(html, /href="\/projects\/alpha&quot;&gt;&lt;img src=x&gt;\//);
  assert.match(html, /<strong>Safe &lt;title&gt;<\/strong>/);
  assert.match(html, /a &amp; b &lt;c&gt;/);
  assert.match(html, /<span>&lt;Tool&gt;<\/span>/);
  assert.equal(html.includes("<img src=x>"), false);
  assert.equal(html.includes("work.html#project-"), false);

  const logs = searchResultMarkup("history");
  assert.match(logs, /href="javascript:alert\(1\)"/);
  assert.equal(logs.includes("<script>"), false);

  const empty = searchResultMarkup("no-such-result");
  assert.equal(empty, "");
});

test("searchResultMarkup is case-insensitive and caps the result list", () => {
  const { searchResultMarkup } = loadSearchHelpers(loadLivePortfolio());
  const casparel = searchResultMarkup("CASPAREL");
  const docs = searchResultMarkup("Project documentation");

  assert.match(casparel, /href="\/projects\/casparel\/"/);
  assert.match(casparel, /<strong>Casparel<\/strong>/);
  assert.match(docs, /href="documentation\.html"/);
  assert.match(docs, /<strong>Documentation<\/strong>/);
  assert.ok((searchResultMarkup("").match(/<a href="/g) || []).length <= 8);
});
