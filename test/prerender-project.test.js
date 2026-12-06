"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const {
  prerender,
  findProject,
  renderProject,
  renderWork,
  renderDocumentation,
} = require("../prerender");

const ROOT = path.join(__dirname, "..");
const PROJECT_IDS = [
  "casparel",
  "iter",
  "e-donation",
  "noktava",
  "signal",
  "polvyr",
  "carecap",
  "kairos",
  "phantom-os",
  "phaseward",
  "synotera",
  "zerone",
  "motus",
  "nsosyal-5n1k",
];

function loadShell(name) {
  return fs.readFileSync(path.join(ROOT, name), "utf8");
}

test("findProject resolves live hyphenated ids and rejects unknown ids", () => {
  assert.equal(findProject("casparel").title, "Casparel");
  assert.equal(findProject("phantom-os").id, "phantom-os");
  assert.equal(findProject("nsosyal-5n1k").id, "nsosyal-5n1k");
  assert.equal(findProject("missing"), undefined);
  assert.equal(findProject("CASPAREL"), undefined);
  assert.equal(findProject("casparel/"), undefined);
});

test("renderWork links each project to its dedicated page instead of inlining docs", () => {
  const html = renderWork({
    projects: [
      {
        id: "alpha",
        title: "Alpha",
        type: "Tool",
        category: "Tools",
        year: "2026",
        summary: "A summary.",
        documentation: [{ title: "Secret chapter", text: "Should stay off the index." }],
      },
    ],
  });

  assert.match(html, /<article id="project-alpha">/);
  assert.match(html, /<a href="\/projects\/alpha\/">Alpha<\/a>/);
  assert.match(html, /<a href="documentation\.html">Documentation<\/a>/);
  assert.equal(html.includes("Secret chapter"), false);
  assert.equal(html.includes("Project documentation"), false);
});

test("renderDocumentation indexes every project at the documentation anchor", () => {
  const html = renderDocumentation({
    projects: [
      { id: "alpha", title: "Alpha", type: "Tool", image: "alpha.svg", imageBg: "#111" },
      { id: "beta", title: "Beta", type: "Study" },
    ],
  });

  assert.match(html, /<h1>Project documentation<\/h1>/);
  assert.match(html, /href="\/projects\/alpha\/#documentation"/);
  assert.match(html, /href="\/projects\/beta\/#documentation"/);
  assert.match(html, /<strong>Alpha<\/strong>/);
  assert.match(html, /src="alpha\.svg"/);
  assert.match(html, /style="--logo-bg:#111"/);
  assert.equal(html.includes("docs-index-logo"), true);
  assert.equal(html.includes('src="beta'), false);
});

test("renderProject renders documentation, references, and visit links", () => {
  const html = renderProject({
    id: "alpha",
    title: "Alpha",
    type: "Tool",
    year: "2026",
    summary: "A summary.",
    why: "Because.",
    role: "Builder",
    result: "Shipped",
    tags: ["Docs"],
    href: "https://example.com",
    documentation: [{ title: "How it works", text: "Plain text.", items: ["Step one."] }],
    documentationLinks: [{ label: "Log", href: "/casparel-logs.html" }],
  });

  assert.match(html, /<h1>Alpha<\/h1>/);
  assert.match(html, /href="\/projects\/alpha\/#documentation"/);
  assert.match(html, /<section class="project-documentation" id="documentation">/);
  assert.match(html, /<h3>How it works<\/h3>/);
  assert.match(html, /<p>Plain text\.<\/p>/);
  assert.match(html, /<li>Step one\.<\/li>/);
  assert.match(html, /<a href="\/casparel-logs.html">Log<\/a>/);
  assert.match(html, /href="https:\/\/example\.com"[^>]*>Visit site/);
  assert.match(html, /href="work\.html"/);
  assert.match(html, /href="documentation\.html"/);
});

test("renderProject escapes HTML in copy, docs, logos, and embeds", () => {
  const html = renderProject({
    id: "alpha",
    title: 'Safe <title>',
    type: "<Tool>",
    year: "2026",
    summary: 'a & b',
    why: "<why>",
    role: "<role>",
    result: "<result>",
    tags: ["<tag>"],
    href: 'https://example.com/"onclick="alert(1)',
    image: 'x" onerror="alert(1)',
    imageBg: 'red" onmouseover="alert(1)',
    imageScale: '88%"></div><img src=x>',
    embed: 'javascript:alert(1)"></iframe><script>alert(1)</script>',
    documentation: [
      {
        title: "<script>alert(1)</script>",
        text: 'click "here" & now',
        items: ["<img src=x onerror=alert(1)>", "it's $& $` $'"],
      },
    ],
    documentationLinks: [{ label: "<log>", href: 'javascript:alert(1)' }],
  });

  assert.equal(html.includes("<script>"), false);
  assert.equal(html.includes("<img src=x"), false);
  assert.equal(html.includes("</iframe><script>"), false);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /click &quot;here&quot; &amp; now/);
  assert.match(html, /it&#039;s \$&amp; \$` \$&#039;/);
  assert.match(html, /src="x&quot; onerror=&quot;alert\(1\)"/);
  assert.match(html, /--logo-bg:red&quot; onmouseover=&quot;alert\(1\)/);
  assert.match(html, /--logo-size:88%&quot;&gt;&lt;\/div&gt;&lt;img src=x&gt;/);
  assert.equal(html.includes("<img src=x>"), false);
  assert.match(html, /src="javascript:alert\(1\)&quot;&gt;&lt;\/iframe&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt;"/);
  assert.match(html, /href="javascript:alert\(1\)">&lt;log&gt;<\/a>/);
});

test("prerendered project shell fills crawlable title, canonical URL, and live docs", () => {
  const casparel = findProject("casparel");
  const html = prerender(loadShell("project.html"), casparel);

  assert.match(html, /<title>Casparel · Bahar Yüksel<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/baharyuksel\.dev\/projects\/casparel\/">/);
  assert.equal(html.includes("__PROJECT_TITLE__"), false);
  assert.equal(html.includes("__PROJECT_SUMMARY__"), false);
  assert.equal(html.includes("__PROJECT_URL__"), false);
  assert.match(html, /<h1>Casparel<\/h1>/);
  assert.match(html, /<h3>Student workspace<\/h3>/);
  assert.match(html, /href="\/casparel-logs.html"/);
  assert.match(html, /href="https:\/\/casparel\.com"/);
  assert.match(html, /id="documentation"/);
});

test("prerendered work and documentation pages keep live project routes", () => {
  const work = prerender(loadShell("work.html"));
  const docs = prerender(loadShell("documentation.html"));
  const sitemap = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");

  assert.match(work, /<h1>Work<\/h1>/);
  assert.match(docs, /<h1>Project documentation<\/h1>/);
  assert.equal(work.includes("Student workspace"), false);

  for (const id of PROJECT_IDS) {
    assert.ok(findProject(id), `${id} is missing from content.js`);
    assert.match(work, new RegExp(`id="project-${id}"`));
    assert.match(work, new RegExp(`href="/projects/${id}/"`));
    assert.match(docs, new RegExp(`href="/projects/${id}/#documentation"`));
    assert.match(sitemap, new RegExp(`https://baharyuksel\\.dev/projects/${id}/`));
  }

  assert.match(sitemap, /https:\/\/baharyuksel\.dev\/documentation\.html/);
});

test("prerender leaves the project shell alone when no project is supplied", () => {
  const shell = loadShell("project.html");
  assert.equal(prerender(shell), shell);
});

test("renderProject omits optional visit, logo, and fact blocks without dropping documentation", () => {
  const html = renderProject({ id: "alpha", title: "Alpha", type: "Tool", year: "2026" });

  assert.match(html, /<h1>Alpha<\/h1>/);
  assert.match(html, /id="documentation"/);
  assert.match(html, /href="\/projects\/alpha\/#documentation"/);
  assert.equal(html.includes("Visit site"), false);
  assert.equal(html.includes("project-page-logo"), false);
  assert.equal(html.includes("<dl>"), false);
  assert.equal(html.includes("project-tags"), false);
});

test("prerendered project metadata does not expand $& replacement patterns", () => {
  const html = prerender(loadShell("project.html"), {
    id: "alpha",
    title: "A $& B $` $'",
    summary: "Keep $& intact",
    type: "Tool",
    year: "2026",
  });

  assert.match(html, /<title>A \$&amp; B \$` \$&#039; · Bahar Yüksel<\/title>/);
  assert.match(html, /content="Keep \$&amp; intact"/);
  assert.match(html, /<link rel="canonical" href="https:\/\/baharyuksel\.dev\/projects\/alpha\/">/);
  assert.equal(html.includes("__PROJECT_TITLE__"), false);
  assert.equal(html.includes("__PROJECT_SUMMARY__"), false);
  assert.equal(html.includes("__PROJECT_URL__"), false);
});

test("project and documentation shells mark Work as the active nav parent", () => {
  const project = prerender(loadShell("project.html"), findProject("motus"));
  const docs = prerender(loadShell("documentation.html"));

  assert.match(project, /<a class="active" href="work.html">Work<\/a>/);
  assert.match(docs, /<a class="active" href="work.html">Work<\/a>/);
  assert.equal(project.includes("Visit site"), false);
  assert.match(project, /<h1>Motus<\/h1>/);
});

test("live project logos keep escaped CSS vars and documentation index thumbs", () => {
  const casparel = prerender(loadShell("project.html"), findProject("casparel"));
  const iter = prerender(loadShell("project.html"), findProject("iter"));
  const docs = prerender(loadShell("documentation.html"));

  assert.match(casparel, /class="project-page-logo"/);
  assert.match(casparel, /--logo-bg:#ffffff/);
  assert.match(casparel, /--logo-size:88%/);
  assert.match(casparel, /src="Casparel-logo\.png"/);
  assert.match(casparel, /href="\/casparel-logs\.html"/);

  assert.match(iter, /--logo-bg:#ffffff/);
  assert.match(iter, /--logo-size:88%/);
  assert.match(iter, /src="assets\/projects\/iter\.png"/);

  assert.match(docs, /style="--logo-bg:#ffffff"/);
  assert.match(docs, /src="Casparel-logo\.png"/);
  assert.match(docs, /src="assets\/projects\/iter\.png"/);
});

test("every live project id is a unique slug the /projects/:id/ route can match", () => {
  const vm = require("vm");
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, "content.js"), "utf8"), sandbox, { timeout: 5000 });
  const projects = sandbox.window.portfolio.projects;
  const ids = projects.map((project) => project.id);
  const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, PROJECT_IDS.length);
  for (const project of projects) {
    assert.match(project.id, slug, project.id);
    assert.equal(PROJECT_IDS.includes(project.id), true, project.id);
    assert.equal(Array.isArray(project.documentation), true, project.id);
    assert.ok(findProject(project.id), project.id);
  }
});

