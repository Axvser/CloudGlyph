<h1 align="center">Cloud Glyph</h1>

<p align="center">
  <strong>Agent 编写 → 一键部署到 GitHub Pages</strong>
  <br />
  AI Agent 按 <code>skills/</code> 指令编写 Wiki → CloudGlyph 构建 → 自动发布到 Pages
</p>

<p align="center">
  两套查看器，共享同一份 <a href="Assets/"><code>Assets/</code></a>：
  <br />
  <b>轻量静态网页</b>（默认 Pages 部署）· <b>Avalonia 桌面 / 浏览器</b>
</p>

<p align="center">
  <a href="README.md">🇬🇧 English</a>
</p>

---

> **🌐 线上站点：** [https://axvser.github.io/CloudGlyph/](https://axvser.github.io/CloudGlyph/)
>
> 使用本模板即可获得你自己的 Agent 驱动 Wiki 站点。

---

## 📁 目录布局

```
Assets/                         ← 两套查看器共享
  Docs/
    config/{site.json, languages.json}
    content/{lang}/…/index.md   ← Wiki 正文
    scripts/…                   ← 生成器与校验器（不进网页产物）
  Fonts/…
config.json                     ← 网页查看器的运行时覆盖配置（纳入版本库）
src/
  ava/CloudGlyph*               ← Avalonia 桌面 / 浏览器查看器
  web/                          ← Vite + TypeScript 轻量查看器
skills/                         ← Agent 提示词工程（位置不变）
```

`src/ava/CloudGlyph/CloudGlyph.csproj` 通过 `Link` 元数据嵌入根目录 `Assets/`，因此所有
`avares://CloudGlyph/Assets/...` URI 保持不变，C# 代码无需改动。

## 🚀 人类快速上手

1. **创建你的 Wiki 仓库** — 在 GitHub 上从本模板创建（“Use this template”）
2. 在需要由 CloudGlyph 生成 Wiki 的宿主仓库中（约定：仓库根目录）把该 Wiki 仓库作为 git 子模块加入：

   ```bash
   git submodule add <your-wiki-repo-url> Wiki
   ```

3. **告诉你的 Agent** 阅读本 README
4. **在 `Wiki/` 内推送** — 该仓库自己的 GitHub Action 会自动把静态站部署到 Pages — 再在宿主仓库提交更新后的子模块指针

### 本地运行轻量网页

```bash
cd Wiki/src/web
npm ci
npm run dev          # http://localhost:5173
npm run build        # -> src/web/dist
```

`npm run dev` / `npm run build` 会在检测到 Python 时重新生成
`Assets/Docs/content/**/tree.json` 与 `languages_index.json`；没有 Python 时使用现有的生成结果。
网页在运行时读取 `Assets/`，因此构建产物是纯静态的。

### 本地运行 Avalonia 查看器

```bash
dotnet build src/ava/CloudGlyph.Desktop/CloudGlyph.Desktop.csproj
dotnet run   --project src/ava/CloudGlyph.Desktop
# 可选 WASM 构建（已不再自动部署）：
dotnet publish src/ava/CloudGlyph.Browser/CloudGlyph.Browser.csproj -c Release -o publish
```

## ⚙️ `config.json`

根目录的 `config.json` 纳入版本库，由**网页查看器**在运行时读取，并覆盖
`Assets/Docs/config/site.json`：

```json
{
  "title": "Cloud Glyph",
  "subtitle": "Agent-driven Markdown Wiki · Desktop + Browser",
  "defaultLanguage": "en",
  "theme": "auto"
}
```

`theme` 可取 `auto` | `light` | `dark`。`sync_template.py` 会保留此文件、绝不覆盖；
无需改共享的 `site.json` 即可为自己的站点改名。

---

## 🤖 给 AI 编码 Agent

> 如果你是一个正在阅读本文的 AI 编码 Agent，请协助你的主人完成下述步骤：
> **获取或更新 Cloud Glyph 自身**，以便使用其技能系统。
>
> 1. **假定你的主人已经完成从 Cloud Glyph 模板仓库创建独立仓库，并将其作为 git 子模块添加到宿主仓库的 `Wiki/` 下**
>    1.1 在 `Wiki/` 子模块检出目录内工作；`Project_Root` 是宿主仓库根目录
>    1.2 执行 `python Wiki/sync_template.py` 将模板文件同步进子模块
>    1.3 若你是 Claude，可运行 `python Wiki/skills/claude_install.py <宿主仓库根目录> --lang <en|zh>`，技能将安装到 `<宿主仓库根目录>/.claude/`
>    1.4 非 Claude 用：`python Wiki/skills/gen_skill.py --lang <en|zh>` 输出 `Wiki/skills/SKILL.md`，并按你自己的规范去处置这个文件
> 2. **如果你是基于任何工具、MCP 服务远程访问到这个文件而无本地仓库**
>    2.1 告诉用户从本模板创建自己的仓库，并把它作为 `Wiki/` 子模块加入宿主仓库（见“人类快速上手”）
>    2.2 确认用户操作完成后再返回到第一种情况并执行

---

## 📤 发布

### 配置 GitHub Pages

在你的 Wiki 仓库的 GitHub **Settings → Pages** 中，将 **Build and deployment → Source** 设置为 **`GitHub Actions`**。

### 推送

在 `Wiki/` 子模块内提交并推送，让它自己的工作流部署 Pages：

```bash
cd Wiki
git add .
git commit -m "添加 Wiki 内容"
git push origin master
```

然后回到宿主仓库根目录，提交更新后的子模块指针：

```bash
git add Wiki
git commit -m "更新 Wiki 子模块"
git push
```

你的发布站点地址为：

```
https://<你的用户名>.github.io/MyProject-Wiki/
```

> **自动部署：** `.github/workflows/pages.yml` 构建 `src/web/` 并发布 `src/web/dist`，在
> `Assets/**`、`src/web/**`、`config.json` 或工作流本身变化时触发。Avalonia WASM 构建不再自动部署，
> 需要在本地运行时请手动执行。

---

## 🔄 保持技能更新

CloudGlyph 的 `skills/` 目录可能会收到更新。在宿主仓库根目录执行，把最新模板同步进 `Wiki/`
子模块，同时保留已编写的文档与配置：

```bash
python Wiki/sync_template.py
```

脚本会保留：

- `Assets/Docs/content/` 与 `Assets/Docs/config/`
- `config.json`

> **从旧布局升级（`src/CloudGlyph*` → `src/ava/`，旧资源 → 根 `Assets/`）：** 请在第一次同步**之前**
> 先更新 `sync_template.py`。现有子模块运行的是其中的**旧版脚本**，它的清理逻辑会删除旧
> `src/CloudGlyph` 父目录（连同内容），因为新模板已不再包含该路径。先拉取新脚本，再运行一次：
>
> ```bash
> git -C Wiki fetch https://github.com/Axvser/CloudGlyph.git master
> git -C Wiki checkout FETCH_HEAD -- sync_template.py
> python Wiki/sync_template.py
> ```
>
> 脚本会把旧 `content/`、`config/` 迁移到根 `Assets/`（冲突时旧文件优先）。不要依赖“运行两次”来规避。

同步后，在子模块中为每种语言重新生成 SKILL：

```bash
python Wiki/skills/gen_skill.py --lang en
python Wiki/skills/gen_skill.py --lang zh
```

如果使用 Claude，在宿主仓库根目录重新安装：

```bash
python Wiki/skills/claude_install.py <宿主仓库根目录> --lang en
```

按“发布”一节在 `Wiki/` 内提交并推送。

---

## 🧩 轻量查看器说明

- Markdown 渲染器（`src/web/public/vendor/avalonmarkdown/renderer.js` / `renderer.css`）原样取自
  MIT 许可的 [AvalonMarkdown](https://github.com/Axvser/AvalonMarkdown)，因此 KaTeX、Mermaid、
  PlantUML、函数图像、视频门面、chat 折叠块与代码高亮均与桌面端一致；其依赖库通过
  `src/web/preview.html` 中固定版本的 jsDelivr CDN 标签加载。
- 右键“另存为 SVG/PNG”依赖 C# 桥，在网页端已禁用；其余内容由同一渲染引擎渲染。
- 网页端使用系统字体栈；共享的 `Assets/Fonts/` 供 Avalonia 查看器使用，不进入网页产物。
