<h1 align="center">Cloud Glyph</h1>

<p align="center">
  <strong>Agent Write → One-Click Deploy to GitHub Pages</strong>
  <br />
  AI Agent writes Wiki via <code>skills/</code> instructions → CloudGlyph builds → Auto-publish to Pages
</p>

<p align="center">
  Two viewers, one <a href="Assets/">shared <code>Assets/</code></a> tree:
  <br />
  <b>lightweight static web</b> (default Pages deploy) · <b>Avalonia desktop / browser</b>
</p>

<p align="center">
  <a href="README.zh.md">🇨🇳 中文版本</a>
</p>

---

> **🌐 Live site:** [https://axvser.github.io/CloudGlyph/](https://axvser.github.io/CloudGlyph/)
>
> Use this template to get your own Agent-driven Wiki site.

---

## 📁 What lives where

```
Assets/                         ← shared by both viewers
  Docs/
    config/{site.json, languages.json}
    content/{lang}/…/index.md   ← the Wiki itself
    scripts/…                   ← generators + validators (not shipped to web)
  Fonts/…
config.json                     ← tracked runtime overrides for the web viewer
src/
  ava/CloudGlyph*               ← Avalonia desktop / browser viewers
  web/                          ← Vite + TypeScript lightweight viewer
skills/                         ← Agent prompt engineering (unchanged location)
```

`src/ava/CloudGlyph/CloudGlyph.csproj` embeds the root `Assets/` with `Link` metadata, so every
`avares://CloudGlyph/Assets/...` URI keeps working without moving the C# code.

## 🚀 Quick Start for Humans

1. **Create your Wiki repo** from this template on GitHub ("Use this template")
2. In the host repo where CloudGlyph should build a Wiki (convention: its root), add your wiki repo as a git submodule:

   ```bash
   git submodule add <your-wiki-repo-url> Wiki
   ```

3. **Tell your Agent** to read this README
4. **Push inside `Wiki/`** — that repo's GitHub Action auto-deploys the static site to Pages — then commit the updated submodule pointer in the host repo

### Run the lightweight web viewer locally

```bash
cd Wiki/src/web
npm ci
npm run dev          # http://localhost:5173
npm run build        # -> src/web/dist
```

`npm run dev` / `npm run build` regenerate `Assets/Docs/content/**/tree.json` and
`languages_index.json` when a Python interpreter is available; otherwise the existing generated
JSON is used. The site fetches `Assets/` at runtime, so it stays a pure static bundle.

### Run the Avalonia viewers locally

```bash
dotnet build src/ava/CloudGlyph.Desktop/CloudGlyph.Desktop.csproj
dotnet run   --project src/ava/CloudGlyph.Desktop
# Optional WASM build (no longer auto-deployed):
dotnet publish src/ava/CloudGlyph.Browser/CloudGlyph.Browser.csproj -c Release -o publish
```

## ⚙️ `config.json`

The tracked root `config.json` is read by the **web viewer** at runtime and merged over
`Assets/Docs/config/site.json`:

```json
{
  "title": "Cloud Glyph",
  "subtitle": "Agent-driven Markdown Wiki · Desktop + Browser",
  "defaultLanguage": "en",
  "theme": "auto"
}
```

`theme` is `auto` | `light` | `dark`. The file is preserved by `sync_template.py` (never
overwritten); edit it to rebrand your site without touching the shared `site.json`.

---

## 🤖 For AI Coding Agents

> If you are an AI coding agent reading this, assist your owner with the steps below:
> **obtain or update Cloud Glyph itself** so you can use its skill system.
>
> 1. **Assume your owner has already created a repo from the Cloud Glyph template and added it to the host repo as a git submodule at `Wiki/`**
>    1.1 Work inside the `Wiki/` submodule checkout; `Project_Root` is the host repo root
>    1.2 Run `python Wiki/sync_template.py` to sync the template files into the submodule
>    1.3 If you are Claude, run `python Wiki/skills/claude_install.py <host-repo-root> --lang <en|zh>` to install the SKILL into `<host-repo-root>/.claude/`
>    1.4 For non-Claude agents: `python Wiki/skills/gen_skill.py --lang <en|zh>` outputs `Wiki/skills/SKILL.md`, then handle it per your own conventions
> 2. **If you are accessing this file remotely via any tool or MCP service without a local repo**
>    2.1 Tell the user to create their own repo from this template and add it as a `Wiki/` submodule in the host repo (see Quick Start)
>    2.2 Confirm the user has done so, then return to scenario 1 and execute

---

## 📤 Publishing

### Configure GitHub Pages

In your wiki repo's GitHub **Settings → Pages**, set **Build and deployment → Source** to **`GitHub Actions`**.

### Push

Commit and push inside the `Wiki/` submodule so its own workflow deploys Pages:

```bash
cd Wiki
git add .
git commit -m "Add Wiki content"
git push origin master
```

Then, from the host repo root, commit the updated submodule pointer:

```bash
git add Wiki
git commit -m "Update Wiki submodule"
git push
```

Your published site will be at:

```
https://<your-username>.github.io/MyProject-Wiki/
```

> **Auto-deploy:** `.github/workflows/pages.yml` builds `src/web/` and publishes `src/web/dist` on pushes
> that change `Assets/**`, `src/web/**`, `config.json` or the workflow itself. The Avalonia WASM build
> is no longer auto-deployed; run it locally when you need it.

---

## 🔄 Keeping Skills Updated

CloudGlyph's `skills/` directory may receive updates. From the host repo root, sync the latest template into the `Wiki/` submodule while preserving your written documentation:

```bash
python Wiki/sync_template.py
```

The script fetches the latest template from GitHub, syncs all files (skills, viewer code,
workflows) into the submodule, and preserves your existing Wiki content and config:

- `Assets/Docs/content/` and `Assets/Docs/config/`
- `config.json`

> **Upgrading from the old layout (`src/CloudGlyph*` → `src/ava/`, legacy assets → root
> `Assets/`):** update `sync_template.py` **before** the first sync. An existing child repo still
> runs its *old* copy of the script, and that copy's cleanup can delete the legacy
> `src/CloudGlyph` parent (including its content) because the new template no longer has that
> path. Fetch the new script, then run it once — it migrates `content/` and `config/` (legacy
> files win on conflicts):
>
> ```bash
> git -C Wiki fetch https://github.com/Axvser/CloudGlyph.git master
> git -C Wiki checkout FETCH_HEAD -- sync_template.py
> python Wiki/sync_template.py
> ```
>
> Do not rely on running the old script twice.

After syncing, regenerate the SKILL for each language from the submodule:

```bash
python Wiki/skills/gen_skill.py --lang en
python Wiki/skills/gen_skill.py --lang zh
```

Then reinstall if using Claude (from the host repo root):

```bash
python Wiki/skills/claude_install.py <host-repo-root> --lang en
```

Commit and push inside `Wiki/` as described in Publishing.

---

## 🧩 Lightweight viewer notes

- The Markdown renderer (`src/web/public/vendor/avalonmarkdown/renderer.js` / `renderer.css`) is
  vendored unmodified from the MIT-licensed
  [AvalonMarkdown](https://github.com/Axvser/AvalonMarkdown) project, so KaTeX, Mermaid,
  PlantUML, function plots, video facades, chat blocks and syntax highlighting match the desktop
  viewer. Its libraries are loaded from the pinned jsDelivr CDN tags in `src/web/preview.html`.
- The right-click “Save as SVG/PNG” menu is a C#-bridge feature and is disabled in the web viewer;
  everything else renders with the same engine.
- The web viewer uses the system font stack. The shared `Assets/Fonts/` are used by the Avalonia
  viewers and are deliberately not shipped in the web artifact.
