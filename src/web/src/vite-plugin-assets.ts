import { createReadStream, cpSync, existsSync, mkdirSync, statSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import type { Plugin } from 'vite';

/**
 * Serves the repo-root Assets/ directory and config.json from the Vite dev server, and copies
 * only the runtime subset (content, config, logo, root config) into dist on build.
 *
 * Fonts and Docs/scripts are deliberately not shipped to the web artifact: the browser uses
 * the system font stack and never needs the validators or plantuml.jar.
 */
export interface CloudGlyphAssetsOptions {
  repoRoot: string;
}

const MIME: Record<string, string> = {
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function sendFile(file: string, res: ServerResponse): void {
  res.setHeader('Content-Type', MIME[extname(file).toLowerCase()] ?? 'application/octet-stream');
  res.setHeader('Cache-Control', 'no-cache');
  const stream = createReadStream(file);
  stream.on('error', () => {
    if (!res.headersSent) res.statusCode = 500;
    res.end();
  });
  stream.pipe(res);
}

function copyDir(from: string, to: string): void {
  if (!existsSync(from)) return;
  mkdirSync(dirname(to), { recursive: true });
  cpSync(from, to, { recursive: true });
}

function copyFile(from: string, to: string): void {
  if (!existsSync(from)) return;
  mkdirSync(dirname(to), { recursive: true });
  cpSync(from, to);
}

export function cloudGlyphAssets({ repoRoot }: CloudGlyphAssetsOptions): Plugin {
  const assetsRoot = resolve(repoRoot, 'Assets');
  const rootConfig = resolve(repoRoot, 'config.json');
  let outDir = resolve(repoRoot, 'src', 'web', 'dist');

  return {
    name: 'cloudglyph-assets',

    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },

    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = (req.url ?? '').split('?')[0];
        if (pathname === undefined) return next();

        if (pathname === '/config.json') {
          if (!existsSync(rootConfig)) return next();
          sendFile(rootConfig, res);
          return;
        }

        if (!pathname.startsWith('/Assets/')) return next();

        let decoded: string;
        try {
          decoded = decodeURIComponent(pathname);
        } catch {
          res.statusCode = 400;
          res.end('Bad request');
          return;
        }

        const file = normalize(join(assetsRoot, decoded.slice('/Assets/'.length)));
        if (file !== assetsRoot && !file.startsWith(assetsRoot + sep)) {
          res.statusCode = 403;
          res.end('Forbidden');
          return;
        }
        if (!existsSync(file) || !statSync(file).isFile()) return next();
        sendFile(file, res);
      });
    },

    closeBundle() {
      copyDir(join(assetsRoot, 'Docs', 'content'), join(outDir, 'Assets', 'Docs', 'content'));
      copyDir(join(assetsRoot, 'Docs', 'config'), join(outDir, 'Assets', 'Docs', 'config'));
      copyFile(join(assetsRoot, 'avalonia-logo.ico'), join(outDir, 'Assets', 'avalonia-logo.ico'));
      copyFile(rootConfig, join(outDir, 'config.json'));
    },
  };
}
