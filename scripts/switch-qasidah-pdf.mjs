#!/usr/bin/env node
// Session 20 (Alfian's request, 5 December 2026): point the app at a NEW bundled Qasidah master PDF.
// Steps around it are in docs/QASIDAH.md. Run from the repository root:
//
//     node scripts/switch-qasidah-pdf.mjs <new file name in assets/qasidah/>
//
// It replaces the current file name with the new one in every file that names the bundled PDF
// (NAMED_IN), and nothing else: it does not delete the old PDF, regenerate the index or the checksum
// file (the next steps in docs/QASIDAH.md do). Nothing is written unless every check passes.
// `--root <dir>` runs it on another folder (tests).
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Every file that names the bundled PDF's file name (kept complete by tests/repo/s20-qasidah-switch.test.ts). */
export const NAMED_IN = [
  "src/qasidah/source.ts",
  "src-tauri/src/bundled_pdf.rs",
  "src-tauri/tauri.conf.json",
  "src-tauri/tests/s17_resources_surface.rs",
  "scripts/gen_qasidah_index.py",
];

const SOURCE = "src/qasidah/source.ts";
const DIR = "assets/qasidah";
const PLAIN_PDF_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*\.pdf$/;

function fail(message) {
  process.stderr.write(`switch-qasidah-pdf: ${message}\n`);
  process.exit(1);
}

function main(argv) {
  let root = process.cwd();
  const args = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--root") root = resolve(argv[++i] ?? "");
    else args.push(argv[i]);
  }
  if (args.length !== 1) fail("give the new PDF's file name, for example: node scripts/switch-qasidah-pdf.mjs Mawlid_MASTER_2027.pdf");
  const name = args[0];
  if (!PLAIN_PDF_NAME.test(name)) fail(`"${name}" is not a plain file name ending in .pdf (letters, digits, dot, dash, underscore; no folders)`);
  const current = /path: "assets\/qasidah\/([^"]+\.pdf)"/.exec(readFileSync(join(root, SOURCE), "utf8"))?.[1];
  if (!current) fail(`cannot find the current PDF's path in ${SOURCE}`);
  if (current === name) fail(`${name} is already the bundled PDF; a new qasidah needs a NEW file name`);
  const file = join(root, DIR, name);
  if (!existsSync(file) || !statSync(file).isFile()) fail(`${DIR}/${name} does not exist; copy the new PDF there first`);
  const head = readFileSync(file).subarray(0, 5).toString("latin1");
  if (head !== "%PDF-") fail(`${DIR}/${name} is not a PDF file`);

  const texts = NAMED_IN.map((f) => {
    const text = readFileSync(join(root, f), "utf8");
    if (!text.includes(current)) fail(`${f} does not name ${current}; nothing was changed`);
    return text;
  });
  NAMED_IN.forEach((f, i) => writeFileSync(join(root, f), texts[i].split(current).join(name)));
  process.stdout.write(`The app now names ${DIR}/${name} (was ${current}) in:\n${NAMED_IN.map((f) => `  ${f}\n`).join("")}Next: docs/QASIDAH.md step 3.\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
