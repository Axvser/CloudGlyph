import type { ResolvedTheme } from './types';

interface Palette {
  bg: string;
  text: string;
  link: string;
  heading: string;
  code: string;
  border: string;
  bgSec: string;
  textSec: string;
  codeBg: string;
  preBg: string;
  tableBg: string;
  containerBg: string;
  plotAxis: string;
  blockquoteBg: string;
  scrollbarThumb: string;
  scrollbarHover: string;
}

// Ported from src/ava/CloudGlyph/Views/MarkdownThemeFactory.cs so the web document palette follows
// the same Surface / Text / Border / Accent tokens as the Avalonia workbench chrome.
const DARK: Palette = {
  bg: '#252526',
  text: '#E7E7E7',
  link: '#0078D4',
  heading: '#E7E7E7',
  code: '#CE9178',
  border: '#333333',
  bgSec: '#2D2D2D',
  textSec: '#A0A0A0',
  codeBg: '#2D2D2D',
  preBg: '#1E1E1E',
  tableBg: '#2D2D2D',
  containerBg: '#2D2D2D',
  plotAxis: '#A0A0A0',
  blockquoteBg: 'rgba(0, 120, 212, 0.08)',
  scrollbarThumb: '#424242',
  scrollbarHover: '#555555',
};

const LIGHT: Palette = {
  bg: '#F3F3F3',
  text: '#333333',
  link: '#0078D4',
  heading: '#333333',
  code: '#A31515',
  border: '#CECECE',
  bgSec: '#DDDDDD',
  textSec: '#6F6F6F',
  codeBg: '#E8E8E8',
  preBg: '#FFFFFF',
  tableBg: '#DDDDDD',
  containerBg: '#FFFFFF',
  plotAxis: '#6F6F6F',
  blockquoteBg: 'rgba(0, 0, 0, 0.04)',
  scrollbarThumb: '#C1C1C1',
  scrollbarHover: '#A1A1A1',
};

/**
 * Custom CSS for AvalonMarkdown's `setCustomCss`. The renderer installs it after renderer.css,
 * so these values override the built-in light/dark defaults. It is regenerated for every theme
 * change because the renderer reads one shared variable block for both theme classes.
 */
export function createPreviewCss(theme: ResolvedTheme): string {
  const p = theme === 'dark' ? DARK : LIGHT;
  return `/* CloudGlyph preview palette (${theme}) */
html.theme-dark, html.theme-light {
  --bg-primary: ${p.bg};
  --bg-secondary: ${p.bgSec};
  --text-primary: ${p.text};
  --text-secondary: ${p.textSec};
  --border-color: ${p.border};
  --link-color: ${p.link};
  --inline-code-bg: ${p.codeBg};
  --inline-code-color: ${p.code};
  --blockquote-border: ${p.link};
  --blockquote-bg: ${p.blockquoteBg};
  --heading-color: ${p.heading};
  --pre-bg: ${p.preBg};
  --table-header-bg: ${p.tableBg};
  --scrollbar-thumb: ${p.scrollbarThumb};
  --scrollbar-hover: ${p.scrollbarHover};
  --chat-bg: ${p.containerBg};
}

html.theme-dark h1, html.theme-light h1,
html.theme-dark h2, html.theme-light h2,
html.theme-dark h3, html.theme-light h3 {
  margin-top: 20px;
  margin-bottom: 10px;
}

html.theme-dark pre, html.theme-light pre,
html.theme-dark .code-block-wrapper, html.theme-light .code-block-wrapper {
  border-radius: 8px;
}

html.theme-dark code, html.theme-light code {
  font-size: 12.5px;
}

html.theme-dark .puml-container, html.theme-light .puml-container {
  background: ${p.containerBg};
  border-radius: 8px;
}
`;
}
