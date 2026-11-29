#!/usr/bin/env node
/**
 * Regenerate the navigation indexes consumed by both viewers.
 *
 * The two generated files are gitignored, so a fresh checkout has no tree.json /
 * languages_index.json until this runs. The CI workflow invokes the same two Python scripts;
 * this helper only exists so `npm run dev` / `npm run build` cannot silently ship a stale nav.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const contentDir = resolve(repoRoot, 'Assets', 'Docs', 'content');
const scripts = [
  resolve(repoRoot, 'Assets', 'Docs', 'scripts', 'gen_lang_index.py'),
  resolve(repoRoot, 'Assets', 'Docs', 'scripts', 'gen_tree.py'),
];

function generatedFiles() {
  const files = [resolve(contentDir, 'languages_index.json')];
  if (existsSync(contentDir)) {
    for (const entry of readdirSync(contentDir, { withFileTypes: true })) {
      if (entry.isDirectory() && !entry.name.startsWith('.')) {
        files.push(resolve(contentDir, entry.name, 'tree.json'));
      }
    }
  }
  return files;
}

function findPython() {
  const candidates = process.platform === 'win32'
    ? ['python', 'python3', 'py']
    : ['python3', 'python'];
  for (const command of candidates) {
    const probe = spawnSync(command, ['--version'], { stdio: 'ignore' });
    if (probe.status === 0) return command;
  }
  return null;
}

const python = findPython();
if (!python) {
  const missing = generatedFiles().filter((file) => !existsSync(file));
  if (missing.length > 0) {
    console.error('[gen-content] Python not found, and these generated files are missing:');
    for (const file of missing) console.error(`  ${file}`);
    console.error('[gen-content] Install Python 3, or commit/generate those files first.');
    process.exit(1);
  }
  console.warn('[gen-content] Python not found; using the existing generated JSON.');
  process.exit(0);
}

for (const script of scripts) {
  const result = spawnSync(python, [script], { cwd: repoRoot, stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
