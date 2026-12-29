// Repository digest via the Sprites connector.
// The path sent to the gateway is a plain GitHub REST API path.
// The gateway injects the token and forwards the request to api.github.com.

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
      "Connector is not configured. Open organization -> Connectors in the Fly.io dashboard, " +
        "add a connection (e.g. GitHub) and grant the Sprite access to it.",
    );
  }
  if (!owner || !repo) {
    throw new Error("GITHUB_OWNER and GITHUB_REPO are not set");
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
      .filter((i) => !i.pull_request) // GitHub also returns PRs from /issues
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

// --- Agent extras: triage, memory (diff vs previous run), portfolio ---

function triageLines(digest) {
  const lines = [];
  for (const p of digest.pulls || []) {
    const flags = [];
    if (/\[?draft\]?/i.test(p.title)) flags.push("draft — not ready to merge");
    const dep = p.title.match(/(?:stacked on|depends on|based on|blocked by)\s+(?:PR\s*)?#(\d+)/i);
    if (dep) flags.push(`stacked on / depends on #${dep[1]}`);
    if (/(deploy|production|prod\b|\bci\b|secret|auth|security|dns|token|credential)/i.test(p.title)) {
      flags.push("touches a deployment/security-sensitive area — review carefully");
    }
    if (flags.length) {
      lines.push(`- [PR #${p.number} ${p.title}](${p.url}) — ${flags.join("; ")}`);
    }
  }
  const today = String(digest.at || "").slice(0, 10);
  const fresh = (digest.commits || []).filter((c) => String(c.date || "").startsWith(today)).length;
  if (fresh) lines.push(`- ${fresh} commit(s) landed today — active development.`);
  return lines;
}

function whatsNewLines(digest, previous) {
  if (
    !previous ||
    !previous.repo ||
    previous.repo.owner !== digest.repo.owner ||
    previous.repo.name !== digest.repo.name
  ) {
    return [
      "_First recorded run — the agent stores this digest on the Sprite and will diff the next one against it._",
    ];
  }
  const lines = [];
  const prevPRs = new Set((previous.pulls || []).map((p) => p.number));
  const currPRs = digest.pulls || [];
  for (const p of currPRs.filter((p) => !prevPRs.has(p.number))) {
    lines.push(`- New PR #${p.number}: ${p.title}`);
  }
  for (const p of previous.pulls || []) {
    if (!currPRs.some((c) => c.number === p.number)) {
      lines.push(`- PR #${p.number} closed or merged since last run: ${p.title}`);
    }
  }
  const prevSHAs = new Set((previous.commits || []).map((c) => c.sha));
  for (const c of (digest.commits || []).filter((c) => !prevSHAs.has(c.sha))) {
    lines.push(`- New commit \`${c.sha}\` ${c.message}`);
  }
  if (lines.length === 0) lines.push("_No changes since the last recorded run._");
  return lines;
}

export async function collectPortfolio(limit = 5) {
  const { provider, connectionId, owner } = cfg();
  if (!connectionId) {
    throw new Error(
      "Connector is not configured. Open organization -> Connectors in the Fly.io dashboard, " +
        "add a connection (e.g. GitHub) and grant the Sprite access to it.",
    );
  }
  if (!owner) throw new Error("GITHUB_OWNER is not set");

  const failures = [];
  const listRes = await callConnector(
    provider,
    connectionId,
    `/users/${owner}/repos?sort=updated&per_page=20&type=owner`,
  );
  if (!listRes.ok) {
    return {
      ok: false,
      failures: [`repos: HTTP ${listRes.status} ${String(listRes.text).slice(0, 200)}`],
      at: new Date().toISOString(),
      owner,
      repos: [],
    };
  }

  const all = (Array.isArray(listRes.json) ? listRes.json : []).filter((r) => !r.fork);
  const picked = all.slice(0, limit);

  const repos = await Promise.all(
    picked.map(async (r) => {
      const [pullsRes, issuesRes, commitsRes] = await Promise.all([
        callConnector(provider, connectionId, `/repos/${owner}/${r.name}/pulls?state=open&per_page=100`),
        callConnector(provider, connectionId, `/repos/${owner}/${r.name}/issues?state=open&per_page=100`),
        callConnector(provider, connectionId, `/repos/${owner}/${r.name}/commits?per_page=1`),
      ]);
      for (const [name, res] of [["pulls", pullsRes], ["issues", issuesRes], ["commits", commitsRes]]) {
        if (!res.ok) failures.push(`${r.name}/${name}: HTTP ${res.status} ${String(res.text).slice(0, 160)}`);
      }
      const plainIssues = Array.isArray(issuesRes.json)
        ? issuesRes.json.filter((i) => !i.pull_request)
        : [];
      const latest = Array.isArray(commitsRes.json) ? commitsRes.json[0] : null;
      return {
        name: r.name,
        url: r.html_url || `https://github.com/${owner}/${r.name}`,
        description: r.description || "",
        language: r.language || "",
        stars: r.stargazers_count ?? null,
        updatedAt: r.updated_at || "",
        openPRs: Array.isArray(pullsRes.json) ? pullsRes.json.length : null,
        openIssues: plainIssues.length,
        latestCommit: latest
          ? {
              sha: String(latest.sha || "").slice(0, 7),
              message: (latest.commit?.message || "").split("\n")[0],
              date: latest.commit?.author?.date || "",
            }
          : null,
      };
    }),
  );

  return { ok: failures.length === 0, failures, at: new Date().toISOString(), owner, repos };
}

export function renderPortfolioMarkdown(pf) {
  const lines = [];
  lines.push(`# Portfolio briefing: @${pf.owner}`);
  lines.push("");
  lines.push(`_Collected: ${pf.at}_`);
  lines.push("");
  if (!pf.ok) {
    lines.push("> ⚠️ Some requests failed:");
    for (const f of pf.failures) lines.push(`> - ${f}`);
    lines.push("");
  }
  if (!pf.repos || pf.repos.length === 0) lines.push("_No repositories found._");
  for (const r of pf.repos) {
    lines.push(`## [${r.name}](${r.url})`);
    lines.push("");
    lines.push(
      `**${r.description || "No description"}**${r.language ? ` · ${r.language}` : ""} · ⭐ ${r.stars ?? "?"}`,
    );
    lines.push(
      `Open PRs: ${r.openPRs ?? "?"} · Open issues: ${r.openIssues ?? "?"} · Updated: ${
        String(r.updatedAt || "?").slice(0, 10)
      }`,
    );
    if (r.latestCommit) {
      lines.push(`Latest: \`${r.latestCommit.sha}\` ${r.latestCommit.message}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

export function renderMarkdown(digest, previous = null) {
  const { repo, issues, pulls, commits, at, ok, failures } = digest;
  const lines = [];
  lines.push(`# Summary: ${repo.owner}/${repo.name}`);
  lines.push("");
  lines.push(`_Collected: ${at}_`);
  lines.push("");
  if (!ok) {
    lines.push("> ⚠️ Some requests failed:");
    for (const f of failures) lines.push(`> - ${f}`);
    lines.push("");
  }
  lines.push(`**${repo.description || "No description"}**`);
  lines.push("");
  lines.push(
    `Open issues & PRs: ${repo.openIssues ?? "?"} · ⭐ ${repo.stars ?? "?"} · ${repo.url}`,
  );
  lines.push("");
  lines.push(`## What's new since the last run`);
  lines.push("");
  for (const l of whatsNewLines(digest, previous)) lines.push(l);
  lines.push("");
  const triage = triageLines(digest);
  lines.push(`## Triage — needs attention`);
  lines.push("");
  if (triage.length === 0) lines.push("_Nothing flagged._");
  for (const t of triage) lines.push(t);
  lines.push("");
  lines.push(`## Open issues (${issues.length})`);
  lines.push("");
  if (issues.length === 0) lines.push("_none_");
  for (const i of issues) lines.push(`- [#${i.number} ${i.title}](${i.url}) — @${i.user}`);
  lines.push("");
  lines.push(`## Open pull requests (${pulls.length})`);
  lines.push("");
  if (pulls.length === 0) lines.push("_none_");
  for (const p of pulls) lines.push(`- [#${p.number} ${p.title}](${p.url}) — @${p.user}`);
  lines.push("");
  lines.push(`## Latest commits (${commits.length})`);
  lines.push("");
  if (commits.length === 0) lines.push("_none_");
  for (const c of commits) lines.push(`- \`${c.sha}\` ${c.message} — ${c.author}`);
  lines.push("");
  return lines.join("\n");
}
