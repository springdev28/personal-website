"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { prerender, renderWork } = require("../prerender");

const ROOT = path.join(__dirname, "..");

function loadPortfolio() {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, "content.js"), "utf8"), sandbox, {
    timeout: 5000,
  });
  return sandbox.window.portfolio;
}

test("renderWork uses project ids as anchors and renders documentation", () => {
  const html = renderWork({
    projects: [
      {
        id: "alpha",
        title: "Alpha",
        type: "Tool",
        category: "Tools",
        year: "2026",
        summary: "A summary.",
        documentation: [
          { title: "How it works", text: "Plain text.", items: ["Step one."] },
        ],
      },
    ],
  });

  assert.match(html, /<article id="project-alpha">/);
  assert.match(html, /<h3>Project documentation<\/h3>/);
  assert.match(html, /<h4>How it works<\/h4>/);
  assert.match(html, /<p>Plain text\.<\/p>/);
  assert.match(html, /<li>Step one\.<\/li>/);
});

test("renderWork escapes HTML in ids, copy, and documentation", () => {
  const html = renderWork({
    projects: [
      {
        id: 'x"><img src=x onerror=alert(1)>',
        title: "Safe <title>",
        summary: "a & b",
        documentation: [
          {
            title: "<script>alert(1)</script>",
            text: 'click "here" & now',
            items: ["<img src=x onerror=alert(1)>", "it's $& $` $'"],
          },
        ],
      },
    ],
  });

  assert.equal(html.includes("<script>"), false);
  assert.equal(html.includes("<img src=x"), false);
  assert.match(html, /id="project-x&quot;&gt;&lt;img src=x onerror=alert\(1\)&gt;"/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /click &quot;here&quot; &amp; now/);
  assert.match(html, /it&#039;s \$&amp; \$` \$&#039;/);
});

test("renderWork omits documentation and visit links when they are absent", () => {
  const html = renderWork({
    projects: [
      { id: "beta", title: "Beta", summary: "No extras." },
      { id: "gamma", title: "Gamma", href: "https://example.com", documentation: [] },
    ],
  });

  assert.equal(html.includes("Project documentation"), false);
  const beta = html.match(/<article id="project-beta">[\s\S]*?<\/article>/)[0];
  const gamma = html.match(/<article id="project-gamma">[\s\S]*?<\/article>/)[0];
  assert.match(beta, /<h2>Beta<\/h2>/);
  assert.equal(beta.includes("<a href="), false);
  assert.match(gamma, /<a href="https:\/\/example\.com"[^>]*>Gamma<\/a>/);
});

test("renderWork skips non-array documentation instead of crashing", () => {
  const html = renderWork({
    projects: [{ id: "delta", title: "Delta", documentation: "not-a-list" }],
  });

  assert.match(html, /<article id="project-delta">/);
  assert.equal(html.includes("Project documentation"), false);
});

test("prerendered work page keeps live project anchors and documentation", () => {
  const shell = fs.readFileSync(path.join(ROOT, "work.html"), "utf8");
  const html = prerender(shell);
  const data = loadPortfolio();

  assert.ok(html.includes("<h1>Work</h1>"));
  assert.match(html, /href="about\.html"/);
  assert.notEqual(html, shell);

  const documented = [];
  for (const project of data.projects) {
    assert.ok(project.id, `${project.title} is missing a stable id`);
    assert.match(html, new RegExp(`id="project-${project.id}"`));
    if (project.documentation?.length) {
      documented.push(project);
      assert.ok(
        html.includes(project.documentation[0].title),
        `${project.id} documentation title is missing from prerendered HTML`
      );
    }
  }

  assert.ok(documented.length >= 1, "live content should include at least one documented project");
  assert.match(html, /<h3>Project documentation<\/h3>/);
  assert.ok(
    data.projects.some((project) => project.id === "noktava" && !project.documentation?.length)
  );
});
