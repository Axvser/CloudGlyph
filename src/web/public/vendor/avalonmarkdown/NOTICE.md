# Vendored AvalonMarkdown renderer

`renderer.js` and `renderer.css` are copied **unmodified** from:

- Project: https://github.com/Axvser/AvalonMarkdown
- Commit: `16a9a74daf9926bbeea73e293244841483b02fb4` (the commit behind the
  `AvalonMarkdown` 12.0.0 NuGet package)
- Path: `src/AvalonMarkdown/Assets/AvalonMarkdown/WebView/`
- License: MIT (see `LICENSE.txt` in this directory)

The files are loaded as classic scripts by `web/preview.html`, exactly as the package's
embedded page does. The CloudGlyph shell lives in `web/src/` and communicates with this page
through `web/src/preview-bridge.ts`. Do not import `renderer.js` as an ES module: it is an IIFE
that expects the pinned CDN globals and the classic-script execution order.

When `AvalonMarkdown` is upgraded, re-copy both files from the new pinned commit and verify the
CDN versions in `preview.html` against that commit's `index.html`.
