// YOLKA — HTTP-обвязка агента. Один и тот же процесс работает и на
// Fly Machines (через fly.toml), и на Sprite (через sprite-env services):
// слушаем 0.0.0.0 на порту из окружения.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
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
    return await readFile(process.env.DIGEST_PATH || "/home/sprite/yolka/digest.md", "utf8");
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
        agent: "yolka",
        connector: connectorStatus(),
        repo: {
          configured: repoConfigured(),
          owner: process.env.GITHUB_OWNER || null,
          name: process.env.GITHUB_REPO || null,
        },
        digestPath: process.env.DIGEST_PATH || "/home/sprite/yolka/digest.md",
      });
    }

    if (req.method === "GET" && path === "/api/digest") {
      const markdown = await cachedMarkdown();
      if (!markdown) return json(res, 404, { ok: false, error: "сводка ещё не собиралась" });
      return json(res, 200, { ok: true, markdown });
    }

    if (req.method === "POST" && path === "/api/digest") {
      const { digest, markdown, path: writtenTo } = await runDigest();
      return json(res, digest.ok ? 200 : 502, { ok: digest.ok, digest, markdown, writtenTo });
    }

    if (req.method === "POST" && path === "/api/digest/preview") {
      // Собрать сводку, но не перезаписывать файл.
      const body = await readBody(req);
      const { owner, repo } = JSON.parse(body || "{}");
      if (owner) process.env.GITHUB_OWNER = owner;
      if (repo) process.env.GITHUB_REPO = repo;
      const { digest, markdown } = await runDigest({ write: false });
      return json(res, digest.ok ? 200 : 502, { ok: digest.ok, digest, markdown });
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
  console.log(`yolka listening on http://${HOST}:${PORT}`);
  console.log(`connector: ${JSON.stringify(connectorStatus())}`);
});

// Новогодний UI: салатовая ёлка, мулльтоп, чулок. Сделано нарочно по-колхозному —
// на Hackmas есть номинация «самый безвкусный свитер».
async function page() {
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ЁЛКА · агент на Sprite</title>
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
  <h1>ЁЛ<span>КА</span> 🎄</h1>
  <p class="sub">Персональный агент на Fly.io Sprite. Смотрит репозиторий через
     <strong>Sprites-коннектор</strong> — ключ к GitHub не лежит в Sprite.</p>
  <div>
    <span class="badge">Hackmas 2026</span>
    <span class="badge">Sprites 2</span>
    <span class="badge">connector: github</span>
  </div>

  <div class="panel">
    <div class="k">Состояние</div>
    <div class="row" id="status"><span class="muted">загружаю…</span></div>
  </div>

  <div class="panel">
    <div class="k">Собрать сводку</div>
    <div class="row">
      <input id="owner" placeholder="owner" value="ogeth777">
      <input id="repo" placeholder="repo" value="DOMACATCHER">
      <button id="run">🎁 Собрать</button>
      <button class="ghost" id="preview">Предпросмотр (без записи)</button>
    </div>
    <p class="muted">После сбора Markdown падает в <code>DIGEST_PATH</code> — его подхватывает
      расписание Sprite и шлёт дальше.</p>
  </div>

  <div class="panel">
    <div class="k">Результат</div>
    <pre id="out">Здесь появится сводка…</pre>
  </div>

  <p class="muted">Ёлка — это агент, который живёт на Sprite, просыпается по запросу и
     не хранит чужие токены. Собрана на Hackmas 2026.</p>
</div>

<script>
const $ = (id) => document.getElementById(id);

async function status() {
  try {
    const s = await (await fetch('/api/status')).json();
    const c = s.connector;
    $('status').innerHTML = [
      '<span>' + (c.configured
        ? '<span class="ok">●</span> коннектор: <b>' + c.provider + '</b> / ' + c.connectionId
        : '<span class="bad">●</span> коннектор не настроен') + '</span>',
      '<span>' + (s.repo.configured
        ? '<span class="ok">●</span> репозиторий: <b>' + s.repo.owner + '/' + s.repo.name + '</b>'
        : '<span class="bad">●</span> репозиторий не задан') + '</span>',
      '<span class="muted">gateway: ' + c.base + '</span>',
      '<span class="muted">digest: ' + s.digestPath + '</span>',
    ].join('');
  } catch (e) {
    $('status').innerHTML = '<span class="bad">не удалось получить статус: ' + e + '</span>';
  }
}

async function run(write) {
  $('out').textContent = 'работаю…';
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
      $('out').textContent = 'Ошибка: ' + JSON.stringify(data.digest?.failures || data.error, null, 2);
    }
  } catch (e) {
    $('out').textContent = 'Ошибка сети: ' + e;
  }
}

$('run').onclick = () => run(true);
$('preview').onclick = () => run(false);
status();
</script>
</body>
</html>`;
}
