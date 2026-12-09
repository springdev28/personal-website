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

function loadLiveProjects() {
  const vm = require("vm");
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, "content.js"), "utf8"), sandbox, { timeout: 5000 });
  return sandbox.window.portfolio.projects;
}

function esc(value) {
  return String(value == null ? "" : value).replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]
  );
}

test("findProject resolves live hyphenated ids and rejects unknown ids", () => {
  assert.equal(findProject("casparel").title, "Casparel");
  assert.equal(findProject("phantom-os").id, "phantom-os");
  assert.equal(findProject("nsosyal-5n1k").id, "nsosyal-5n1k");
  assert.equal(findProject("missing"), undefined);
  assert.equal(findProject("CASPAREL"), undefined);
  assert.equal(findProject("casparel/"), undefined);
  assert.equal(findProject(""), undefined);
  assert.equal(findProject(undefined), undefined);
  assert.equal(findProject(null), undefined);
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

test("renderDocumentation escapes titles, types, and logo attributes", () => {
  const html = renderDocumentation({
    projects: [
      {
        id: 'alpha"><img src=x>',
        title: 'Safe <title>',
        type: "<Tool>",
        image: 'x" onerror="alert(1)',
        imageBg: 'red" onmouseover="alert(1)',
      },
    ],
  });

  assert.equal(html.includes("<script>"), false);
  assert.equal(html.includes("<img src=x>"), false);
  assert.equal(html.includes('onerror="alert(1)'), false);
  assert.equal(html.includes('onmouseover="alert(1)'), false);
  assert.match(html, /href="\/projects\/alpha&quot;&gt;&lt;img src=x&gt;\/#documentation"/);
  assert.match(html, /<strong>Safe &lt;title&gt;<\/strong>/);
  assert.match(html, /<small>&lt;Tool&gt;<\/small>/);
  assert.match(html, /src="x&quot; onerror=&quot;alert\(1\)"/);
  assert.match(html, /--logo-bg:red&quot; onmouseover=&quot;alert\(1\)/);
});

test("renderWork escapes copy and keeps javascript visits on-site", () => {
  const html = renderWork({
    projects: [
      {
        id: 'alpha"><img src=x>',
        title: 'Safe <title>',
        type: "<Tool>",
        category: "Tools",
        year: "2026",
        summary: 'a & b <c>',
        href: "javascript:alert(1)",
      },
    ],
  });

  assert.equal(html.includes("<img src=x>"), false);
  assert.match(html, /id="project-alpha&quot;&gt;&lt;img src=x&gt;"/);
  assert.match(html, /href="\/projects\/alpha&quot;&gt;&lt;img src=x&gt;\/"/);
  assert.match(html, /Safe &lt;title&gt;/);
  assert.match(html, /a &amp; b &lt;c&gt;/);
  assert.match(html, /href="javascript:alert\(1\)">Visit site<\/a>/);
  assert.equal(html.includes('href="javascript:alert(1)" target="_blank"'), false);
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
  assert.equal(html.includes('href="/casparel-logs.html" target="_blank"'), false);
  assert.match(html, /href="https:\/\/example\.com" target="_blank" rel="noopener noreferrer">Visit site/);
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
  assert.equal(html.includes('href="javascript:alert(1)" target="_blank"'), false);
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
  const projects = loadLiveProjects();
  const ids = projects.map((project) => project.id);
  const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, PROJECT_IDS.length);
  for (const project of projects) {
    assert.match(project.id, slug, project.id);
    assert.equal(PROJECT_IDS.includes(project.id), true, project.id);
    assert.equal(Array.isArray(project.documentation), true, project.id);
    assert.equal(Array.isArray(project.tags), true, project.id);
    assert.ok(project.documentation.length, `${project.id} has no documentation`);
    assert.ok(findProject(project.id), project.id);
    if (project.href) {
      assert.match(project.href, /^https:\/\//, project.id);
    }
    for (const ref of project.documentationLinks || []) {
      assert.match(
        ref.href,
        /^(https:\/\/|\/|[A-Za-z0-9][\w./-]*\.html$)/,
        `${project.id}:${ref.label}`
      );
    }
  }
});

test("project and documentation shells keep the slots prerender and nested URLs need", () => {
  const project = loadShell("project.html");
  const docs = loadShell("documentation.html");

  assert.match(project, /<base href="\/">/);
  assert.match(project, /data-page="project"/);
  assert.match(project, /data-shell/);
  assert.match(project, /id="pageRoot"/);
  assert.match(project, /__PROJECT_TITLE__/);
  assert.match(project, /__PROJECT_SUMMARY__/);
  assert.match(project, /__PROJECT_URL__/);
  assert.match(project, /content\.js/);
  assert.match(project, /app\.js/);

  assert.match(docs, /data-page="documentation"/);
  assert.match(docs, /data-shell/);
  assert.match(docs, /id="pageRoot"/);
  assert.match(docs, /content\.js/);
  assert.match(docs, /app\.js/);
});

test("renderWork marks off-site visits as external and skips empty hrefs", () => {
  const html = renderWork({
    projects: [
      {
        id: "alpha",
        title: "Alpha",
        type: "Tool",
        category: "Tools",
        year: "2026",
        summary: "A summary.",
        href: "https://alpha.example",
      },
      {
        id: "beta",
        title: "Beta",
        type: "Tool",
        category: "Tools",
        year: "2026",
        summary: "A summary.",
        href: "",
      },
      {
        id: "gamma",
        title: "Gamma",
        type: "Tool",
        category: "Tools",
        year: "2026",
        summary: "A summary.",
      },
    ],
  });

  assert.match(html, /href="https:\/\/alpha\.example" target="_blank" rel="noopener noreferrer">Visit site/);
  assert.equal((html.match(/Visit site/g) || []).length, 1);
  assert.match(html, /href="\/projects\/beta\/"/);
  assert.match(html, /href="\/projects\/gamma\/"/);
});

test("renderProject keeps items-only chapters and omits empty bullet lists", () => {
  const html = renderProject({
    id: "alpha",
    title: "Alpha",
    type: "Tool",
    year: "2026",
    documentation: [
      { title: "Steps only", items: ["Do the first thing.", "Then the second."] },
      { title: "Text only", text: "A paragraph with no list." },
    ],
  });

  assert.match(html, /<h3>Steps only<\/h3>\s*<ul>/);
  assert.match(html, /<li>Do the first thing\.<\/li>/);
  assert.match(html, /<li>Then the second\.<\/li>/);
  assert.match(html, /<h3>Text only<\/h3>\s*<p>A paragraph with no list\.<\/p>\s*<\/section>/);
});

test("every live project prerenders its docs, on-disk logo, and crawler exit paths", () => {
  const shell = loadShell("project.html");

  for (const project of loadLiveProjects()) {
    const html = prerender(shell, project);
    assert.equal(html.includes(`<h1>${esc(project.title)}</h1>`), true, project.id);
    assert.match(html, /<base href="\/">/, project.id);
    assert.match(html, /id="documentation"/, project.id);
    assert.match(html, /class="sitefoot"/, project.id);
    assert.match(html, /<a class="active" href="work.html">Work<\/a>/, project.id);
    assert.match(html, new RegExp(`canonical" href="https://baharyuksel\\.dev/projects/${project.id}/"`), project.id);
    assert.equal(html.includes("__PROJECT_TITLE__"), false, project.id);
    assert.equal(html.includes("__PROJECT_SUMMARY__"), false, project.id);
    assert.equal(html.includes("__PROJECT_URL__"), false, project.id);
    assert.ok(project.documentation.length, `${project.id} has no documentation`);

    for (const chapter of project.documentation) {
      assert.equal(html.includes(`<h3>${esc(chapter.title)}</h3>`), true, `${project.id}:${chapter.title}`);
      if (chapter.text) {
        assert.equal(html.includes(`<p>${esc(chapter.text)}</p>`), true, `${project.id}:${chapter.title}:text`);
      }
      for (const item of chapter.items || []) {
        assert.equal(html.includes(`<li>${esc(item)}</li>`), true, `${project.id}:${item}`);
      }
    }

    if (project.image) {
      assert.match(html, /class="project-page-logo"/, project.id);
      assert.equal(fs.existsSync(path.join(ROOT, project.image)), true, project.image);
    } else {
      assert.equal(html.includes("project-page-logo"), false, project.id);
    }

    if (project.href) {
      assert.match(html, /Visit site/, project.id);
      assert.match(html, /rel="noopener noreferrer"/, project.id);
    } else {
      assert.equal(html.includes("Visit site"), false, project.id);
    }
  }
});

test("live documentation links keep internal logs on-site and mark off-site guides", () => {
  const casparel = renderProject(findProject("casparel"));
  const noktava = renderProject(findProject("noktava"));

  assert.match(casparel, /href="\/casparel-logs.html">Casparel development log<\/a>/);
  assert.equal(casparel.includes('href="/casparel-logs.html" target="_blank"'), false);
  assert.match(
    noktava,
    /href="https:\/\/devoted-darkseagreen-snake-20\.hostingersite\.com\/guide" target="_blank" rel="noopener noreferrer">Noktava user guide<\/a>/
  );
});

test("documentationLinks only mark http(s) and mailto as external", () => {
  const html = renderProject({
    id: "alpha",
    title: "Alpha",
    type: "Tool",
    year: "2026",
    documentationLinks: [
      { label: "Guide", href: "https://example.com/guide" },
      { label: "Mail", href: "mailto:a@b.c" },
      { label: "Log", href: "/casparel-logs.html" },
      { label: "Proto", href: "//evil.example/path" },
      { label: "Script", href: "javascript:alert(1)" },
    ],
  });

  assert.match(
    html,
    /href="https:\/\/example\.com\/guide" target="_blank" rel="noopener noreferrer">Guide<\/a>/
  );
  assert.match(html, /href="mailto:a@b\.c" target="_blank" rel="noopener noreferrer">Mail<\/a>/);
  assert.match(html, /href="\/casparel-logs.html">Log<\/a>/);
  assert.equal(html.includes('href="/casparel-logs.html" target="_blank"'), false);
  assert.match(html, /href="\/\/evil\.example\/path">Proto<\/a>/);
  assert.equal(html.includes('href="//evil.example/path" target="_blank"'), false);
  assert.match(html, /href="javascript:alert\(1\)">Script<\/a>/);
  assert.equal(html.includes('href="javascript:alert(1)" target="_blank"'), false);
});

test("every live documentation link prerenders with the matching rel", () => {
  for (const project of loadLiveProjects()) {
    const html = renderProject(project);
    for (const ref of project.documentationLinks || []) {
      const href = esc(ref.href);
      const label = esc(ref.label);
      assert.equal(html.includes(`href="${href}">${label}</a>`) || html.includes(`href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`), true, `${project.id}:${ref.label}`);
      if (/^(https?:|mailto:)/i.test(ref.href)) {
        assert.equal(html.includes(`href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`), true, `${project.id}:${ref.label}:external`);
      } else {
        assert.equal(html.includes(`href="${href}" target="_blank"`), false, `${project.id}:${ref.label}:internal`);
      }
    }
  }
});

test("prerendered logs send Iter and E-Donation to project pages, not work hashes", () => {
  const html = prerender(loadShell("logs.html"));

  assert.match(html, /href="\/projects\/iter\/"/);
  assert.match(html, /href="\/projects\/e-donation\/"/);
  assert.equal(html.includes("work.html#project-"), false);
  assert.match(html, /href="https:\/\/github\.com\/springdev28\/personal-website" target="_blank" rel="noopener noreferrer"/);
  assert.equal(html.includes('href="/projects/iter/" target="_blank"'), false);
});

