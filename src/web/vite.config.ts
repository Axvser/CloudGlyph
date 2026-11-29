import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { cloudGlyphAssets } from './src/vite-plugin-assets.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig({
  // The site is deployed under https://<user>.github.io/<repo>/; every emitted URL must be
  // relative. Hash routing means index.html is the only entry the server ever sees.
  base: './',
  publicDir: 'public',
  build: {
    // `static`, not Vite's default `assets`: the shared content is copied to dist/Assets,
    // and dist/assets vs dist/Assets collide on case-insensitive filesystems (Windows/macOS).
    assetsDir: 'static',
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        preview: fileURLToPath(new URL('./preview.html', import.meta.url)),
      },
    },
  },
  plugins: [cloudGlyphAssets({ repoRoot })],
});
