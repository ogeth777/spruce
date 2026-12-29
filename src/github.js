// Сводка по GitHub через коннектор.
// Путь, который уходит в gateway, — это обычный путь GitHub REST API.
// Gateway подставляет токен и пересылает запрос в api.github.com.

import { callConnector } from "./connector.js";

function cfg() {
  return {
    provider: process.env.CONNECTOR_PROVIDER || "github",
    connectionId: process.env.CONNECTOR_ID || "",
    owner: process.env.GITHUB_OWNER || "",
    repo: process.env.GITHUB_REPO || "",
  };
}

export function repoConfigured() {
  const { owner, repo } = cfg();
  return Boolean(owner && repo);
}

export async function collectDigest() {
  const { provider, connectionId, owner, repo } = cfg();
  if (!connectionId) {
    throw new Error(
      "Коннектор не настроен. Открой organization -> Connectors в дашборде Fly.io, " +
        "добавь соединение (например GitHub) и выдай доступ Sprite.",
    );
  }
  if (!owner || !repo) {
    throw new Error("Не заданы GITHUB_OWNER и GITHUB_REPO");
  }

  const [issues, pulls, commits, repoMeta] = await Promise.all([
    callConnector(provider, connectionId, `/repos/${owner}/${repo}/issues?state=open&per_page=10`),
    callConnector(provider, connectionId, `/repos/${owner}/${repo}/pulls?state=open&per_page=10`),
    callConnector(provider, connectionId, `/repos/${owner}/${repo}/commits?per_page=5`),
    callConnector(provider, connectionId, `/repos/${owner}/${repo}`),
  ]);

  const failures = [
    ["repo", repoMeta],
    ["issues", issues],
    ["pulls", pulls],
    ["commits", commits],
  ]
    .filter(([, r]) => !r.ok)
    .map(([name, r]) => `${name}: HTTP ${r.status} ${String(r.text).slice(0, 200)}`);

  const repoInfo = repoMeta.json || {};
  const issueList = Array.isArray(issues.json) ? issues.json : [];
  const pullList = Array.isArray(pulls.json) ? pulls.json : [];
  const commitList = Array.isArray(commits.json) ? commits.json : [];

  return {
    ok: failures.length === 0,
    failures,
    at: new Date().toISOString(),
    repo: {
      owner,
      name: repo,
      url: repoInfo.html_url || `https://github.com/${owner}/${repo}`,
      description: repoInfo.description || "",
      stars: repoInfo.stargazers_count ?? null,
      openIssues: repoInfo.open_issues_count ?? null,
    },
    issues: issueList
      .filter((i) => !i.pull_request) // GitHub отдаёт PR в том числе в /issues
      .slice(0, 10)
      .map((i) => ({ number: i.number, title: i.title, url: i.html_url, user: i.user?.login })),
    pulls: pullList.slice(0, 10).map((p) => ({
      number: p.number,
      title: p.title,
      url: p.html_url,
      user: p.user?.login,
    })),
    commits: commitList.slice(0, 5).map((c) => ({
      sha: String(c.sha || "").slice(0, 7),
      message: (c.commit?.message || "").split("\n")[0],
      author: c.commit?.author?.name || c.author?.login || "",
      date: c.commit?.author?.date || "",
    })),
  };
}

export function renderMarkdown(digest) {
  const { repo, issues, pulls, commits, at, ok, failures } = digest;
  const lines = [];
  lines.push(`# Сводка: ${repo.owner}/${repo.name}`);
  lines.push("");
  lines.push(`_Собрано: ${at}_`);
  lines.push("");
  if (!ok) {
    lines.push("> ⚠️ Часть запросов не прошла:");
    for (const f of failures) lines.push(`> - ${f}`);
    lines.push("");
  }
  lines.push(`**${repo.description || "Без описания"}**`);
  lines.push("");
  lines.push(
    `Открытых issue: ${repo.openIssues ?? "?"} · ⭐ ${repo.stars ?? "?"} · ${repo.url}`,
  );
  lines.push("");
  lines.push(`## Открытые issue (${issues.length})`);
  lines.push("");
  if (issues.length === 0) lines.push("_нет_");
  for (const i of issues) lines.push(`- [#${i.number} ${i.title}](${i.url}) — @${i.user}`);
  lines.push("");
  lines.push(`## Открытые pull request (${pulls.length})`);
  lines.push("");
  if (pulls.length === 0) lines.push("_нет_");
  for (const p of pulls) lines.push(`- [#${p.number} ${p.title}](${p.url}) — @${p.user}`);
  lines.push("");
  lines.push(`## Последние коммиты (${commits.length})`);
  lines.push("");
  if (commits.length === 0) lines.push("_нет_");
  for (const c of commits) lines.push(`- \`${c.sha}\` ${c.message} — ${c.author}`);
  lines.push("");
  return lines.join("\n");
}
