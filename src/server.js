// SPRUCE — HTTP front-end for the agent. The same process runs on
// Fly Machines (via fly.toml) and on a Sprite (via sprite-env services):
// listen on 0.0.0.0 on the port from the environment.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { collectDigest, renderMarkdown, repoConfigured } from "./github.js";
import { connectorStatus } from "./connector.js";
import { runDigest } from "./cli.js";

const PORT = Number(process.env.PORT || 8080);
const HOST = "0.0.0.0";

function json(res, code, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(code, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 1e6) reject(new Error("body too large"));
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

async function cachedMarkdown() {
  try {
    return await readFile(process.env.DIGEST_PATH || "/home/sprite/spruce/digest.md", "utf8");
  } catch {
    return null;
  }
}

async function cachedPortfolio() {
  try {
    const base = process.env.DIGEST_PATH || "/home/sprite/spruce/digest.md";
    return await readFile(join(dirname(base), "portfolio.md"), "utf8");
  } catch {
    return null;
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const path = url.pathname;

  try {
    if (req.method === "GET" && path === "/health") {
      return json(res, 200, { ok: true, at: new Date().toISOString() });
    }

    if (req.method === "GET" && path === "/api/status") {
      return json(res, 200, {
        agent: "spruce",
        connector: connectorStatus(),
        repo: {
          configured: repoConfigured(),
          owner: process.env.GITHUB_OWNER || null,
          name: process.env.GITHUB_REPO || null,
        },
        digestPath: process.env.DIGEST_PATH || "/home/sprite/spruce/digest.md",
      });
    }

    if (req.method === "GET" && path === "/api/digest") {
      const markdown = await cachedMarkdown();
      if (!markdown) return json(res, 404, { ok: false, error: "digest has not been built yet" });
      return json(res, 200, { ok: true, markdown });
    }

    if (req.method === "POST" && path === "/api/digest") {
      const { digest, markdown, path: writtenTo } = await runDigest();
      return json(res, digest.ok ? 200 : 502, { ok: digest.ok, digest, markdown, writtenTo });
    }

    if (req.method === "POST" && path === "/api/digest/preview") {
      // Build a digest without overwriting the file.
      const body = await readBody(req);
      const { owner, repo } = JSON.parse(body || "{}");
      if (owner) process.env.GITHUB_OWNER = owner;
      if (repo) process.env.GITHUB_REPO = repo;
      const { digest, markdown } = await runDigest({ write: false });
      return json(res, digest.ok ? 200 : 502, { ok: digest.ok, digest, markdown });
    }

    if (req.method === "GET" && path === "/api/portfolio") {
      const markdown = await cachedPortfolio();
      if (!markdown) return json(res, 404, { ok: false, error: "portfolio briefing has not been built yet" });
      return json(res, 200, { ok: true, markdown });
    }

    if (req.method === "POST" && path === "/api/portfolio") {
      const { digest, markdown, path: writtenTo } = await runDigest({ mode: "portfolio" });
      return json(res, digest.ok ? 200 : 502, { ok: digest.ok, digest, markdown, writtenTo });
    }

    if (req.method === "GET" && (path === "/" || path === "/index.html")) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(await page());
    }

    return json(res, 404, { ok: false, error: "not found" });
  } catch (err) {
    return json(res, 500, { ok: false, error: String(err.message || err) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`spruce listening on http://${HOST}:${PORT}`);
  console.log(`connector: ${JSON.stringify(connectorStatus())}`);
});

// Deliberately garish New Year UI: lime tree, Comic Sans, tinsel.
// Hackmas even has a nomination for the ugliest sweater — we are ready.
async function page() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>SPRUCE · agent on a Sprite</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; padding: 32px 20px 64px;
    font-family: "Comic Sans MS", "Trebuchet MS", system-ui, sans-serif;
    color: #eaffea; background: #0b1f12;
    background-image:
      radial-gradient(circle at 12% 18%, rgba(255,0,80,.18), transparent 40%),
      radial-gradient(circle at 88% 12%, rgba(0,255,180,.14), transparent 45%),
      radial-gradient(circle at 50% 100%, rgba(255,215,0,.10), transparent 55%);
  }
  .card { max-width: 900px; margin: 0 auto; }
  h1 { font-size: clamp(34px, 6vw, 64px); margin: 0 0 4px; letter-spacing: 2px;
       color: #ff2d55; text-shadow: 0 0 18px rgba(255,45,85,.55), 3px 3px 0 #08240f; }
  h1 span { color: #39ff88; }
  .sub { opacity: .85; margin: 0 0 22px; font-size: 15px; }
  .badge { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 12px;
           background: #173a24; border: 1px solid #2f7a4a; margin-right: 6px; }
  .panel { background: rgba(9,28,16,.85); border: 2px dashed #2f7a4a; border-radius: 14px;
           padding: 18px; margin: 14px 0; }
  .row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
  button { font: inherit; font-weight: 700; cursor: pointer; color: #08240f;
           background: linear-gradient(180deg,#ffe27a,#ffb03a); border: 0;
           padding: 12px 20px; border-radius: 12px; box-shadow: 0 4px 0 #a35c00; }
  button:active { transform: translateY(3px); box-shadow: 0 1px 0 #a35c00; }
  button.ghost { background: transparent; color: #9ff5c3; border: 2px solid #2f7a4a;
                 box-shadow: none; padding: 10px 16px; }
  pre { white-space: pre-wrap; word-break: break-word; background: #06170d;
        border: 1px solid #1f5c39; border-radius: 10px; padding: 14px;
        font-family: ui-monospace, Menlo, monospace; font-size: 13px; line-height: 1.5; }
  .muted { opacity: .7; font-size: 13px; }
  .ok { color: #39ff88; } .bad { color: #ff6b6b; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px,1fr)); gap: 10px; }
  .k { font-size: 12px; opacity: .7; text-transform: uppercase; letter-spacing: 1px; }
  input { font: inherit; background: #06170d; color: #eaffea; border: 1px solid #2f7a4a;
          border-radius: 8px; padding: 9px 11px; width: 200px; }
</style>
</head>
<body>
<div class="card">
  <h1>SPRU<span>CE</span> 🎄</h1>
  <p class="sub">A personal agent running on a Fly.io Sprite. It inspects a repository through
     a <strong>Sprites connector</strong> — the GitHub key never lives inside the Sprite.</p>
  <div>
    <span class="badge">Hackmas 2026</span>
    <span class="badge">Sprites 2</span>
    <span class="badge">connector: github</span>
  </div>

  <div class="panel">
    <div class="k">Status</div>
    <div class="row" id="status"><span class="muted">loading…</span></div>
  </div>

  <div class="panel">
    <div class="k">Build a digest</div>
    <div class="row">
      <input id="owner" placeholder="owner" value="ogeth777">
      <input id="repo" placeholder="repo" value="spruce">
      <button id="run">🎁 Build</button>
      <button class="ghost" id="preview">Preview (don't write)</button>
      <button class="ghost" id="portfolio">📚 Portfolio briefing</button>
    </div>
    <p class="muted">After building, the Markdown lands in <code>DIGEST_PATH</code> — a Sprite
      schedule picks it up and forwards it.</p>
  </div>

  <div class="panel">
    <div class="k">Result</div>
    <pre id="out">The digest will appear here…</pre>
  </div>

  <p class="muted">Spruce is an agent that lives on a Sprite, wakes up on request, and
     stores nobody's tokens. Built for Hackmas 2026.</p>
</div>

<script>
const $ = (id) => document.getElementById(id);

async function status() {
  try {
    const s = await (await fetch('/api/status')).json();
    const c = s.connector;
    $('status').innerHTML = [
      '<span>' + (c.configured
        ? '<span class="ok">●</span> connector: <b>' + c.provider + '</b> / ' + c.connectionId
        : '<span class="bad">●</span> connector is not configured') + '</span>',
      '<span>' + (s.repo.configured
        ? '<span class="ok">●</span> repository: <b>' + s.repo.owner + '/' + s.repo.name + '</b>'
        : '<span class="bad">●</span> repository is not set') + '</span>',
      '<span class="muted">gateway: ' + c.base + '</span>',
      '<span class="muted">digest: ' + s.digestPath + '</span>',
    ].join('');
  } catch (e) {
    $('status').innerHTML = '<span class="bad">could not load status: ' + e + '</span>';
  }
}

async function run(write) {
  $('out').textContent = 'working…';
  try {
    const res = await fetch(write ? '/api/digest' : '/api/digest/preview', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ owner: $('owner').value.trim(), repo: $('repo').value.trim() }),
    });
    const data = await res.json();
    if (data.ok) {
      $('out').textContent = data.markdown;
    } else {
      $('out').textContent = 'Error: ' + JSON.stringify(data.digest?.failures || data.error, null, 2);
    }
  } catch (e) {
    $('out').textContent = 'Network error: ' + e;
  }
}

async function runPortfolio() {
  $('out').textContent = 'scanning all repositories…';
  try {
    const res = await fetch('/api/portfolio', { method: 'POST' });
    const data = await res.json();
    if (data.ok) {
      $('out').textContent = data.markdown;
    } else {
      $('out').textContent = 'Error: ' + JSON.stringify(data.digest?.failures || data.error, null, 2);
    }
  } catch (e) {
    $('out').textContent = 'Network error: ' + e;
  }
}

$('run').onclick = () => run(true);
$('preview').onclick = () => run(false);
$('portfolio').onclick = () => runPortfolio();
status();
</script>
</body>
</html>`;
}
