// Запуск из командной строки — для Sprite-автоматизаций и крона.
//   node src/cli.js digest
// Пишет Markdown в DIGEST_PATH и печатает его в stdout.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { collectDigest, renderMarkdown } from "./github.js";

function outPath() {
  return process.env.DIGEST_PATH || "/home/sprite/yolka/digest.md";
}

async function readPrevious(path) {
  try {
    return await readFile(path, "utf8");
  } catch {
    return null;
  }
}

export async function runDigest({ write = true } = {}) {
  const digest = await collectDigest();
  const markdown = renderMarkdown(digest);
  const path = outPath();

  if (write) {
    await mkdir(dirname(path), { recursive: true });
    const previous = await readPrevious(path);
    if (previous !== markdown) {
      await writeFile(path, markdown, "utf8");
    }
  }

  return { digest, markdown, path };
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const command = process.argv[2];
  if (command !== "digest") {
    console.error("usage: node src/cli.js digest");
    process.exit(2);
  }
  try {
    const { markdown, path } = await runDigest();
    console.log(markdown);
    console.error(`\nзаписано: ${path}`);
  } catch (err) {
    console.error(`ошибка: ${err.message}`);
    process.exit(1);
  }
}
