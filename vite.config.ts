import legacy from '@vitejs/plugin-legacy';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, Plugin} from 'vite';

const TW_COLOR_RGB: Record<string, [number, number, number]> = {
  '--color-white': [255, 255, 255],
  '--color-black': [0, 0, 0],
  '--color-slate-100': [241, 245, 249],
  '--color-slate-200': [226, 232, 240],
  '--color-slate-300': [203, 213, 225],
  '--color-slate-400': [148, 163, 184],
  '--color-slate-500': [100, 116, 139],
  '--color-slate-600': [71, 85, 105],
  '--color-slate-700': [51, 65, 85],
  '--color-slate-800': [30, 41, 59],
  '--color-slate-900': [15, 23, 42],
  '--color-slate-950': [2, 6, 23],
  '--color-amber-100': [254, 243, 199],
  '--color-amber-200': [253, 230, 138],
  '--color-amber-300': [252, 211, 77],
  '--color-amber-400': [251, 191, 36],
  '--color-amber-500': [245, 158, 11],
  '--color-amber-600': [217, 119, 6],
  '--color-amber-950': [69, 26, 3],
  '--color-emerald-100': [209, 250, 229],
  '--color-emerald-200': [167, 243, 208],
  '--color-emerald-300': [110, 231, 183],
  '--color-emerald-400': [52, 211, 153],
  '--color-emerald-500': [16, 185, 129],
  '--color-emerald-950': [2, 44, 34],
  '--color-rose-100': [255, 228, 230],
  '--color-rose-200': [254, 205, 211],
  '--color-rose-300': [253, 164, 175],
  '--color-rose-400': [251, 113, 133],
  '--color-rose-500': [244, 63, 94],
  '--color-rose-600': [225, 29, 72],
  '--color-rose-950': [76, 5, 25],
  '--color-cyan-200': [165, 243, 252],
  '--color-cyan-300': [103, 232, 249],
  '--color-cyan-400': [34, 211, 238],
  '--color-cyan-500': [6, 182, 212],
  '--color-cyan-950': [8, 51, 68],
  '--color-sky-200': [186, 230, 253],
  '--color-sky-300': [125, 211, 252],
  '--color-sky-400': [56, 189, 248],
  '--color-sky-500': [14, 165, 233],
  '--color-orange-100': [255, 237, 213],
  '--color-orange-200': [254, 215, 170],
  '--color-orange-300': [253, 186, 116],
  '--color-orange-400': [251, 146, 60],
  '--color-orange-500': [249, 115, 22],
  '--color-orange-600': [234, 88, 12],
  '--color-teal-400': [45, 212, 191],
  '--color-teal-500': [20, 184, 166],
  '--color-indigo-200': [199, 210, 254],
  '--color-indigo-500': [99, 102, 241],
};

function findMatchingBrace(css: string, openIdx: number): number {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  for (let i = openIdx; i < css.length; i++) {
    const ch = css[i];
    const prev = i > 0 ? css[i - 1] : '';
    if (ch === "'" && !inDouble && prev !== '\\') {
      inSingle = !inSingle;
      continue;
    }
    if (ch === '"' && !inSingle && prev !== '\\') {
      inDouble = !inDouble;
      continue;
    }
    if (inSingle || inDouble) continue;
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function unwrapAtRule(css: string, ruleRegex: RegExp, stripCompletely = false): string {
  let out = '';
  let cursor = 0;
  while (cursor < css.length) {
    ruleRegex.lastIndex = cursor;
    const match = ruleRegex.exec(css);
    if (!match) {
      out += css.slice(cursor);
      break;
    }
    out += css.slice(cursor, match.index);
    const openBrace = css.indexOf('{', match.index);
    const semicolon = css.indexOf(';', match.index);
    if (semicolon !== -1 && (openBrace === -1 || semicolon < openBrace)) {
      // Forward statement like `@layer theme, base, components, utilities;`
      cursor = semicolon + 1;
      continue;
    }
    if (openBrace === -1) {
      out += css.slice(match.index);
      break;
    }
    const closeBrace = findMatchingBrace(css, openBrace);
    if (closeBrace === -1) {
      out += css.slice(match.index);
      break;
    }
    if (!stripCompletely) {
      const inner = css.slice(openBrace + 1, closeBrace);
      out += unwrapAtRule(inner, ruleRegex, stripCompletely);
    }
    cursor = closeBrace + 1;
  }
  return out;
}

function parseHexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3 || clean.length === 4) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  } else if (clean.length === 6 || clean.length === 8) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  }
  return null;
}

function resolveColorMixFallback(val: string): string {
  const pctMatch = val.match(/(\d+(?:\.\d+)?)%/);
  const alpha = pctMatch ? Math.max(0, Math.min(1, Number(pctMatch[1]) / 100)) : 0.85;

  const varMatch = val.match(/var\((--color-[a-z0-9-]+)\)/i);
  if (varMatch && TW_COLOR_RGB[varMatch[1]]) {
    const [r, g, b] = TW_COLOR_RGB[varMatch[1]];
    return alpha >= 0.999 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${Number(alpha.toFixed(3))})`;
  }

  const hexMatch = val.match(/#[0-9a-fA-F]{3,8}/);
  if (hexMatch) {
    const rgb = parseHexToRgb(hexMatch[0]);
    if (rgb) {
      return alpha >= 0.999
        ? `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`
        : `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${Number(alpha.toFixed(3))})`;
    }
  }

  const rgbMatch = val.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    return `rgba(${rgbMatch[1]},${rgbMatch[2]},${rgbMatch[3]},${Number(alpha.toFixed(3))})`;
  }

  return `rgba(15,23,42,${Number(alpha.toFixed(3))})`;
}

function transformCssForSafari10(rawCss: string): string {
  // 1. Unwrap @layer blocks & strip @layer forward declarations
  let css = unwrapAtRule(rawCss, /@layer\b/g, false);
  // 2. Strip @property blocks unsupported on Safari 10
  css = unwrapAtRule(css, /@property\b/g, true);
  // 3. Unwrap @supports blocks emitted by Tailwind v4 so universal defaults (--tw-border-style, shadows)
  // and color-mix rules (augmented with rgba fallbacks in step 5) apply in Safari 10 as well
  css = unwrapAtRule(css, /@supports\b/g, false);

  // 4. Expand CSS `inset:` shorthand to top/right/bottom/left for Safari < 14.1
  css = css.replace(/(^|[;{])\s*inset\s*:\s*([^;{}]+?)\s*(!important)?\s*(?=;|})/gi, (_m, prefix, rawVal, imp) => {
    const important = imp ? ' !important' : '';
    const parts = rawVal.trim().split(/\s+/);
    let top = parts[0] ?? '0';
    let right = top;
    let bottom = top;
    let left = top;
    if (parts.length === 2) {
      right = parts[1];
      left = parts[1];
    } else if (parts.length === 3) {
      right = parts[1];
      left = parts[1];
      bottom = parts[2];
    } else if (parts.length >= 4) {
      right = parts[1];
      bottom = parts[2];
      left = parts[3];
    }
    return `${prefix}top:${top}${important};right:${right}${important};bottom:${bottom}${important};left:${left}${important}`;
  });

  // 5. Prepend solid/rgba fallback before any property using color-mix(...)
  css = css.replace(/([;{])\s*([a-z-]+)\s*:\s*([^;{}]*color-mix\([^;{}]+)\s*(?=;|})/gi, (full, prefix, prop, val) => {
    if (prop.startsWith('--')) return full;
    const fallback = resolveColorMixFallback(val);
    return `${prefix}${prop}:${fallback};${prop}:${val}`;
  });

  return css;
}

function safari10CssCompatPlugin(): Plugin {
  return {
    name: 'safari10-css-compat',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const fileName of Object.keys(bundle)) {
        const chunk = bundle[fileName];
        if (fileName.endsWith('.css') && chunk.type === 'asset') {
          const sourceText =
            typeof chunk.source === 'string'
              ? chunk.source
              : Buffer.from(chunk.source).toString('utf8');
          chunk.source = transformCssForSafari10(sourceText);
        }
      }
    },
  };
}

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      safari10CssCompatPlugin(),
      legacy({
        targets: ['ios >= 10', 'safari >= 10'],
        renderLegacyChunks: true,
        modernPolyfills: true,
      }),
    ],
    build: {
      target: 'es2015',
      cssTarget: 'safari10',
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
