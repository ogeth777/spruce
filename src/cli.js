// Command-line entry point — for Sprite automations and cron.
//   node src/cli.js digest      single-repository digest (with triage + diff)
//   node src/cli.js portfolio   briefing across the owner's repositories
// Writes Markdown to DIGEST_PATH (or portfolio.md next to it), keeps a JSON
// copy for change detection and timestamped snapshots in history/ —
// the Sprite's disk is the agent's memory between runs.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  collectDigest,
  renderMarkdown,
  collectPortfolio,
  renderPortfolioMarkdown,
} from "./github.js";

function baseDir() {
  return dirname(process.env.DIGEST_PATH || "/home/sprite/spruce/digest.md");
}

function outPath(mode) {
  if (mode === "portfolio") return join(baseDir(), "portfolio.md");
  return process.env.DIGEST_PATH || "/home/sprite/spruce/digest.md";
}

function jsonSibling(mdPath) {
  return mdPath.replace(/\.md$/i, ".json");
}

async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return null;
  }
}

async function readText(path) {
  try {
    return await readFile(path, "utf8");
  } catch {
    return null;
  }
}

export async function runDigest({ write = true, mode = "repo" } = {}) {
  const path = outPath(mode);
  let digest;
  let markdown;

  if (mode === "portfolio") {
    digest = await collectPortfolio();
    markdown = renderPortfolioMarkdown(digest);
  } else {
    digest = await collectDigest();
    const previous = await readJson(jsonSibling(path));
    markdown = renderMarkdown(digest, previous);
  }

  if (write) {
    await mkdir(dirname(path), { recursive: true });
    const previousText = await readText(path);
    if (previousText !== markdown) {
      await writeFile(path, markdown, "utf8");
    }
    await writeFile(jsonSibling(path), JSON.stringify(digest, null, 2), "utf8");
    const historyDir = join(dirname(path), "history");
    await mkdir(historyDir, { recursive: true });
    const stamp = String(digest.at || new Date().toISOString()).replace(/[:.]/g, "-");
    await writeFile(
      join(historyDir, `${mode}-${stamp}.json`),
      JSON.stringify(digest, null, 2),
      "utf8",
    );
  }

  return { digest, markdown, path };
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const command = process.argv[2];
  if (command !== "digest" && command !== "portfolio") {
    console.error("usage: node src/cli.js digest|portfolio");
    process.exit(2);
  }
  try {
    const { markdown, path } = await runDigest({
      mode: command === "portfolio" ? "portfolio" : "repo",
    });
    console.log(markdown);
    console.error(`\nwrote: ${path}`);
  } catch (err) {
    console.error(`error: ${err.message}`);
    process.exit(1);
  }
}
