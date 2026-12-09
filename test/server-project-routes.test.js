"use strict";

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const http = require("http");
const path = require("path");
const vm = require("vm");
const { server } = require("../server");
const { contentStamp, findProject } = require("../prerender");

let port;

function request(path, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path,
        method: "GET",
        headers,
      },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      }
    );
    req.on("error", reject);
    req.end();
  });
}

function loadLiveProjects() {
  const sandbox = { window: {} };
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, "../content.js"), "utf8"),
    sandbox,
    { timeout: 5000 }
  );
  return sandbox.window.portfolio.projects;
}

function esc(value) {
  return String(value == null ? "" : value).replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]
  );
}

before(async () => {
  await new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      port = server.address().port;
      resolve();
    });
  });
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

test("known project URLs serve prerendered pages and canonicalize the trailing slash", async () => {
  const page = await request("/projects/casparel/");
  assert.equal(page.status, 200);
  assert.match(page.headers["content-type"], /text\/html/);
  assert.match(page.body, /<h1>Casparel<\/h1>/);
  assert.match(page.body, /<h3>Student workspace<\/h3>/);
  assert.equal(page.body.includes("Page not found"), false);

  const redirect = await request("/projects/casparel");
  assert.equal(redirect.status, 301);
  assert.equal(redirect.headers.location, "/projects/casparel/");

  const hyphenated = await request("/projects/nsosyal-5n1k/");
  assert.equal(hyphenated.status, 200);
  assert.match(hyphenated.body, /id="documentation"/);
});

test("unknown or malformed project URLs are real 404s, not empty project pages", async () => {
  for (const path of [
    "/projects/missing-project/",
    "/projects/CASPAREL/",
    "/projects/casparel_id/",
    "/projects/casparel/extra",
  ]) {
    const res = await request(path);
    assert.equal(res.status, 404, path);
    assert.match(res.body, /Page not found/);
    assert.equal(res.body.includes("__PROJECT_TITLE__"), false, path);
    assert.equal(res.body.includes("<h1>Casparel</h1>"), false, path);
    assert.match(res.headers["content-type"], /text\/html/);
  }
});

test("documentation and work routes stay crawlable through the static server", async () => {
  const docs = await request("/documentation");
  assert.equal(docs.status, 200);
  assert.match(docs.body, /<h1>Project documentation<\/h1>/);
  assert.match(docs.body, /href="\/projects\/casparel\/#documentation"/);

  const work = await request("/work");
  assert.equal(work.status, 200);
  assert.match(work.body, /href="\/projects\/casparel\/"/);
  assert.equal(work.body.includes("Student workspace"), false);
});

test("www hosts redirect to the apex and path traversal is forbidden", async () => {
  const www = await request("/projects/casparel/", { host: "www.baharyuksel.dev" });
  assert.equal(www.status, 301);
  assert.equal(www.headers.location, "https://baharyuksel.dev/projects/casparel/");

  const unsashed = await request("/projects/casparel", { host: "www.baharyuksel.dev" });
  assert.equal(unsashed.status, 301);
  assert.equal(unsashed.headers.location, "https://baharyuksel.dev/projects/casparel");

  const traversal = await request("/../package.json");
  assert.equal(traversal.status, 403);
  assert.equal(traversal.body, "Forbidden");
});

test("empty and extra project paths are 404s, not project shells", async () => {
  for (const path of ["/projects", "/projects/", "/projects/casparel/index.html", "/projects/casparel/%2e%2e/"]) {
    const res = await request(path);
    assert.equal(res.status, 404, path);
    assert.match(res.body, /Page not found/);
    assert.equal(res.body.includes("__PROJECT_TITLE__"), false, path);
    assert.equal(res.body.includes("<h1>Casparel</h1>"), false, path);
  }
});

test("query strings still resolve the project and keep the slash canonical", async () => {
  const page = await request("/projects/casparel/?utm=1");
  assert.equal(page.status, 200);
  assert.match(page.body, /<h1>Casparel<\/h1>/);

  const redirect = await request("/projects/casparel?utm=1");
  assert.equal(redirect.status, 301);
  assert.equal(redirect.headers.location, "/projects/casparel/");
});

test("dot-dot under /projects never becomes a project page", async () => {
  for (const path of ["/projects/%2e%2e/", "/projects/../server.js", "/projects/%2e%2e/server.js"]) {
    const res = await request(path);
    assert.equal(res.body.includes("__PROJECT_TITLE__"), false, path);
    assert.equal(res.body.includes("<h1>Casparel</h1>"), false, path);
    assert.equal(res.headers["content-type"]?.includes("text/html") && res.body.includes('data-page="project"'), false, path);
  }
});

test("collapsed /projects/../ paths serve static files, not a project shell", async () => {
  const source = await request("/projects/../server.js");
  assert.equal(source.status, 200);
  assert.match(source.headers["content-type"], /javascript/);
  assert.match(source.body, /createServer/);
  assert.equal(source.body.includes('data-page="project"'), false);

  const work = await request("/projects/../work");
  assert.equal(work.status, 200);
  assert.match(work.body, /<h1>Work<\/h1>/);
  assert.equal(work.body.includes('data-page="project"'), false);
  assert.equal(work.body.includes("__PROJECT_TITLE__"), false);
});

test("dot-dot cannot walk from one project URL onto another project page", async () => {
  const sibling = await request("/projects/casparel/../iter/");
  assert.equal(sibling.status, 404);
  assert.match(sibling.body, /Page not found/);
  assert.equal(sibling.body.includes("<h1>Iter</h1>"), false);
  assert.equal(sibling.body.includes("<h1>Casparel</h1>"), false);
  assert.equal(sibling.body.includes("__PROJECT_TITLE__"), false);
});

test("ids that miss the project slug pattern are 404s, not project shells", async () => {
  for (const path of ["/projects/-casparel/", "/projects/casparel-/", "/projects/a--b/", "/projects/1/"]) {
    const res = await request(path);
    assert.equal(res.status, 404, path);
    assert.match(res.body, /Page not found/);
    assert.equal(res.body.includes("__PROJECT_TITLE__"), false, path);
    assert.equal(res.body.includes("<h1>Casparel</h1>"), false, path);
  }
});

test("the empty project.html shell cannot be fetched as a public URL", async () => {
  for (const path of ["/project.html", "/project"]) {
    const res = await request(path);
    assert.equal(res.status, 404, path);
    assert.match(res.body, /Page not found/);
    assert.equal(res.body.includes("__PROJECT_TITLE__"), false, path);
    assert.equal(res.body.includes("<h1>Casparel</h1>"), false, path);
    assert.equal(res.body.includes('data-page="project"'), false, path);
  }
});

test("project ETags are per-id and revalidate to 304", async () => {
  const casparel = await request("/projects/casparel/");
  const iter = await request("/projects/iter/");
  assert.equal(casparel.status, 200);
  assert.equal(iter.status, 200);
  assert.match(casparel.headers.etag, /casparel/);
  assert.match(iter.headers.etag, /iter/);
  assert.notEqual(casparel.headers.etag, iter.headers.etag);

  const cached = await request("/projects/casparel/", { "if-none-match": casparel.headers.etag });
  assert.equal(cached.status, 304);
  assert.equal(cached.body, "");

  const stale = await request("/projects/casparel/", { "if-none-match": iter.headers.etag });
  assert.equal(stale.status, 200);
  assert.match(stale.body, /<h1>Casparel<\/h1>/);
});

test("HTML ETags include the content.js stamp so project pages revalidate after copy edits", async () => {
  const stamp = contentStamp();
  const stampRe = new RegExp(stamp.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const page = await request("/projects/casparel/");
  const docs = await request("/documentation");
  const script = await request("/app.js");
  const sitemap = await request("/sitemap.xml");

  assert.equal(page.status, 200);
  assert.equal(docs.status, 200);
  assert.equal(script.status, 200);
  assert.match(page.headers.etag, stampRe);
  assert.match(docs.headers.etag, stampRe);
  assert.equal(script.headers.etag.includes(stamp), false);
  assert.equal(sitemap.headers.etag.includes(stamp), false);
});

test("projects without a visit URL still prerender and omit the button", async () => {
  const motus = await request("/projects/motus/");
  const donation = await request("/projects/e-donation/");

  assert.equal(motus.status, 200);
  assert.match(motus.body, /<h1>Motus<\/h1>/);
  assert.equal(motus.body.includes("Visit site"), false);

  assert.equal(donation.status, 200);
  assert.match(donation.body, /<h1>E-Donation<\/h1>/);
  assert.equal(donation.body.includes("Visit site"), false);
});

test("malformed percent-encoding is not served as a project page", async () => {
  const res = await request("/%zz");
  assert.notEqual(res.status, 200);
  assert.equal(res.body.includes("__PROJECT_TITLE__"), false);
  assert.equal(res.body.includes("<h1>Casparel</h1>"), false);
});

test("every live project route serves its prerendered page under a nested URL", async () => {
  for (const project of loadLiveProjects()) {
    const res = await request(`/projects/${project.id}/`);
    assert.equal(res.status, 200, project.id);
    assert.match(res.headers["content-type"], /text\/html/, project.id);
    assert.equal(res.body.includes(`<h1>${esc(project.title)}</h1>`), true, project.id);
    assert.match(res.body, /<base href="\/">/, project.id);
    assert.match(
      res.body,
      new RegExp(`canonical" href="https://baharyuksel\\.dev/projects/${project.id}/"`),
      project.id
    );
    assert.match(res.body, /id="documentation"/, project.id);
    assert.equal(res.body.includes("__PROJECT_TITLE__"), false, project.id);
    assert.equal(res.body.includes("__PROJECT_URL__"), false, project.id);
    assert.ok(findProject(project.id), project.id);
  }
});

test("percent-encoded hyphens still resolve a live project slug", async () => {
  const res = await request("/projects/phantom%2Dos/");
  assert.equal(res.status, 200);
  assert.match(res.body, /<h1>Phantom OS<\/h1>/);
  assert.match(res.body, /canonical" href="https:\/\/baharyuksel\.dev\/projects\/phantom-os\/"/);
  assert.equal(res.body.includes("__PROJECT_TITLE__"), false);
});

test("percent-encoded letters still resolve a live project slug", async () => {
  const res = await request("/projects/%63asparel/");
  assert.equal(res.status, 200);
  assert.match(res.body, /<h1>Casparel<\/h1>/);
  assert.match(res.body, /canonical" href="https:\/\/baharyuksel\.dev\/projects\/casparel\/"/);
  assert.equal(res.body.includes("__PROJECT_TITLE__"), false);
});

test("the sitemap documentation URL is a real page, not a project shell", async () => {
  const pretty = await request("/documentation");
  const html = await request("/documentation.html");

  assert.equal(pretty.status, 200);
  assert.equal(html.status, 200);
  assert.match(pretty.body, /<h1>Project documentation<\/h1>/);
  assert.match(html.body, /<h1>Project documentation<\/h1>/);
  assert.match(html.body, /href="\/projects\/casparel\/#documentation"/);
  assert.equal(html.body.includes('data-page="project"'), false);
  assert.equal(html.body.includes("__PROJECT_TITLE__"), false);
});

test("a project without a logo still 200s and does not invent visit or media markup", async () => {
  const res = await request("/projects/phaseward/");
  assert.equal(res.status, 200);
  assert.match(res.body, /<h1>Phaseward<\/h1>/);
  assert.match(res.body, /<h3>Model and outputs<\/h3>/);
  assert.equal(res.body.includes("Visit site"), false);
  assert.equal(res.body.includes("project-page-logo"), false);
  assert.equal(res.body.includes("__PROJECT_TITLE__"), false);
});

test("the documentation index lists every live project documentation anchor", async () => {
  const res = await request("/documentation");
  assert.equal(res.status, 200);
  assert.match(res.headers["content-type"], /text\/html/);
  assert.equal(res.headers["cache-control"], "no-cache");
  assert.equal(res.body.includes('data-page="project"'), false);
  for (const project of loadLiveProjects()) {
    assert.match(
      res.body,
      new RegExp(`href="/projects/${project.id}/#documentation"`),
      project.id
    );
    assert.equal(res.body.includes(`<strong>${esc(project.title)}</strong>`), true, project.id);
  }
});

test("logs keep Iter and E-Donation on project pages instead of work hashes", async () => {
  const res = await request("/logs");
  assert.equal(res.status, 200);
  assert.match(res.body, /href="\/projects\/iter\/"/);
  assert.match(res.body, /href="\/projects\/e-donation\/"/);
  assert.equal(res.body.includes("work.html#project-"), false);
  assert.equal(res.body.includes("__PROJECT_TITLE__"), false);
});

test("live mixed documentation links keep logs internal and mark the off-site guide", async () => {
  const casparel = await request("/projects/casparel/");
  const noktava = await request("/projects/noktava/");

  assert.equal(casparel.status, 200);
  assert.match(casparel.body, /href="\/casparel-logs.html">Casparel development log<\/a>/);
  assert.equal(casparel.body.includes('href="/casparel-logs.html" target="_blank"'), false);
  assert.equal(casparel.headers["cache-control"], "no-cache");

  assert.equal(noktava.status, 200);
  assert.match(
    noktava.body,
    /href="https:\/\/devoted-darkseagreen-snake-20\.hostingersite\.com\/guide" target="_blank" rel="noopener noreferrer">Noktava user guide<\/a>/
  );
});

test("project paths with a file extension are 404s, not project shells", async () => {
  for (const path of ["/projects/casparel.html", "/projects/casparel.json", "/projects/casparel.html/"]) {
    const res = await request(path);
    assert.equal(res.status, 404, path);
    assert.match(res.body, /Page not found/);
    assert.match(res.body, /name="robots" content="noindex"/);
    assert.equal(res.body.includes("__PROJECT_TITLE__"), false, path);
    assert.equal(res.body.includes("<h1>Casparel</h1>"), false, path);
    assert.equal(res.body.includes('data-page="project"'), false, path);
  }
});

test("a trailing slash on /documentation does not invent a docs index", async () => {
  const res = await request("/documentation/");
  assert.equal(res.status, 404);
  assert.match(res.body, /Page not found/);
  assert.match(res.body, /name="robots" content="noindex"/);
  assert.equal(res.body.includes("<h1>Project documentation</h1>"), false);
  assert.equal(res.body.includes('data-page="documentation"'), false);
  assert.equal(res.body.includes("__PROJECT_TITLE__"), false);
});

test("sitemap and robots advertise every live project URL as crawlable XML/text", async () => {
  const sitemap = await request("/sitemap.xml");
  const robots = await request("/robots.txt");

  assert.equal(sitemap.status, 200);
  assert.match(sitemap.headers["content-type"], /xml/);
  assert.equal(sitemap.headers["cache-control"], "no-cache");
  assert.match(sitemap.body, /https:\/\/baharyuksel\.dev\/documentation\.html/);
  for (const project of loadLiveProjects()) {
    assert.match(
      sitemap.body,
      new RegExp(`https://baharyuksel\\.dev/projects/${project.id}/`),
      project.id
    );
  }

  assert.equal(robots.status, 200);
  assert.match(robots.headers["content-type"], /text\/plain/);
  assert.match(robots.body, /Sitemap: https:\/\/baharyuksel\.dev\/sitemap\.xml/);
  assert.match(robots.body, /Allow: \//);
});

