#!/usr/bin/env node
// 从 github.exe 内嵌资源中提取 UI 文案候选，供词典 diff 与 LLM 翻译使用。
// 原理：Tauri 将 Vite 构建的 JS chunk 以 brotli 压缩后嵌入 exe，内嵌路径形如
// /assets/xxx.js，紧跟 brotli 流。解压后提取字符串字面量并按启发式过滤噪声。

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliDecompressSync } from 'node:zlib';

/** 这些 bundle 是第三方库、语法高亮或图表引擎资源，其字符串基本不是产品 UI。 */
export const LIB_BUNDLE =
  /vendor-|monaco|shiki|mermaid|elk|katex|tree-sitter|univer|dompurify|codemirror|prism|highlight|worker|wasm|emmet|lang-|theme-|gemoji|rfb-|interactive-|unavailableChartEngine|InlineChartImpl-|projectVisualIdentityIcons-|^\/assets\/dist-/i;

const KEY_NAME =
  /^(?:Ctrl|Control|Alt|AltGraph|AltLeft|AltRight|Shift|Meta|Cmd|Command|Option|Enter|Space|Tab|Esc|Escape|Backspace|Delete|Insert|Home|End|Page(?:Up|Down)|Arrow(?:Up|Down|Left|Right)|F\d{1,2}|CapsLock|NumLock|ScrollLock|PrintScreen|Pause|Unidentified)$/;

const LITERAL_RE = /`([^`\\$]{2,200})`|"([^"\\\n]{2,200})"|'([^'\\\n]{2,200})'/g;
const ATTR_RE =
  /(placeholder|aria-label|title|alt|data-tooltip-content)\s*["']?\s*[:=]\s*(?:"([^"\n]{2,200})"|'([^'\n]{2,200})'|`([^`$\\]{2,200})`)/g;

export function looksLikeNoise(text) {
  const s = text.trim();
  if (!s || s.length < 2 || s.length > 200) return true;
  if (!/[A-Za-z]{2,}/.test(s)) return true;
  if (/[\u3400-\u9fff]/.test(s)) return true;
  if (/^https?:|^\/|^[a-z]:\\|\.(js|css|png|svg|json|woff2?|ttf|wasm|map|html?)$/i.test(s)) return true;
  if (/^\d+(\.\d+)?(px|em|rem|%|vh|vw|deg|s|ms)$/i.test(s)) return true;
  if (/^(rgb|rgba|hsl|var|calc)\(/i.test(s)) return true;
  if (/,/.test(s) && /sans-serif|serif|monospace|Helvetica|Arial|Consolas/i.test(s)) return true;
  if (/^[A-Z][A-Z0-9_]{3,}$/.test(s)) return true;
  if (/^(aria|data|role)-|^(true|false|null|undefined|this|self)$/i.test(s)) return true;
  if (/\\[dswbSWB]|\[\^|\(\?:/.test(s)) return true;
  if (/^[0-9a-f]{8,}$/i.test(s)) return true;
  if (/^(application|text|image|audio|video)\//i.test(s)) return true;
  if (/^(?:[a-z0-9]+[-_.]){1,}[a-z0-9]+$/i.test(s) && !/\s/.test(s)) return true;
  if (/^[A-Za-z]+Error$|^Error:|^TypeError|^AbortError/.test(s)) return true;
  if (/%c\b|\[object |\bundefined\b|\bNaN\b/.test(s)) return true;
  if (/[#^~`]/.test(s)) return true;
  // 单 token PascalCase/camelCase（图标、组件、品牌等），如 LayoutDashboard。
  if (/^[A-Z][a-z0-9]+(?:[A-Z][a-z0-9]*)+$/.test(s) && s.length <= 28) return true;
  const stripped = s.replace(/\{\{[^{}]*\}\}|\{[^{}\s]+\}/g, '');
  if (/<[a-zA-Z/][^>]*>|\{\}|\[\]|=>|\bfunction\b|\breturn\b|\$\(/.test(stripped)) return true;
  if (/\b(?:const|let|var|import|export|window|document)\b/.test(s) && /[=();{}]/.test(s)) return true;
  if (/^[\w./\\:-]+$/.test(s) && /[\\/]/.test(s)) return true;
  if (/^[a-z]+$/.test(s)) return true;
  return false;
}

export function isLikelyUiText(text) {
  const s = text.trim();
  if (looksLikeNoise(s)) return false;
  if (KEY_NAME.test(s)) return false;
  if (/^[A-Z]/.test(s) && /[a-z]/.test(s)) return true;
  // 允许以标点结尾的小写句子/片段（例如配置说明后缀）。
  if (/^[a-z]/.test(s) && /\s/.test(s) && /[.!?…]$/.test(s) && s.length >= 8) return true;
  return false;
}

export function isVendorBundle(name, text) {
  if (LIB_BUNDLE.test(name)) return true;
  if (/JSON\.parse\(`\{"displayName":/.test(text)) return true;
  if (text.includes('"scopeName"') && text.includes('"displayName"') && text.includes('"patterns"')) {
    return true;
  }
  if (
    /vega(?:-|\.|_)(?:interpreter|embed|parser|view|scale|dataflow|loader|encode|expression|scenegraph|transforms|util)|vega_id|observablehq/.test(
      text,
    )
  ) {
    return true;
  }
  if (/bippy-|reactjs\.org\/link\/perf-use-production-build/.test(text)) return true;
  if (text.startsWith('var e=[{emoji:')) return true;
  return false;
}

export function extractBundlesFromBuffer(buffer, options = {}) {
  const marker = Buffer.from('/assets/', 'utf8');
  const seen = new Set();
  const bundles = [];
  const maxBytes = options.maxBundleBytes ?? 32 * 1024 * 1024;
  const maxDelta = options.maxDelta ?? 8;
  let idx = 0;

  while ((idx = buffer.indexOf(marker, idx)) !== -1) {
    let end = idx;
    while (end < buffer.length && end - idx < 200) {
      const c = buffer[end];
      if (
        (c >= 48 && c <= 57) ||
        (c >= 65 && c <= 90) ||
        (c >= 97 && c <= 122) ||
        c === 47 ||
        c === 45 ||
        c === 95 ||
        c === 46
      ) {
        end++;
      } else {
        break;
      }
    }
    const name = buffer.subarray(idx, end).toString('utf8');
    if (name.endsWith('.js') && !seen.has(name)) {
      let decoded = false;
      for (let delta = 0; delta <= maxDelta; delta++) {
        const start = end + delta;
        if (start >= buffer.length) break;
        const len = Math.min(maxBytes, buffer.length - start);
        try {
          const text = brotliDecompressSync(buffer.subarray(start, start + len)).toString('utf8');
          if (text.length > 0) {
            bundles.push({ name, text });
            seen.add(name);
            decoded = true;
            break;
          }
        } catch {
          // 继续尝试下一个偏移
        }
      }
      if (!decoded) seen.add(name);
    }
    idx += 1;
  }
  return bundles;
}

function collectMatches(source, regex, transform) {
  const out = [];
  regex.lastIndex = 0;
  let match;
  while ((match = regex.exec(source)) !== null) {
    const text = match[1] || match[2] || match[3];
    if (!text) continue;
    out.push({ text: text.trim(), index: match.index, length: match[0].length });
    if (match[0].length === 0) regex.lastIndex++;
  }
  return out;
}

export function extractLiterals(source) {
  return collectMatches(source, LITERAL_RE);
}

function makeContext(source, index, length) {
  const start = Math.max(0, index - 60);
  const end = Math.min(source.length, index + length + 80);
  return source.slice(start, end).replace(/\s+/g, ' ').trim();
}

export function extractCandidatesFromBundles(bundles, options = {}) {
  const includeAttrs = options.includeAttrs ?? false;
  const stringMap = new Map();
  const attrMap = new Map();
  let vendorBundles = 0;
  let grammarBundles = 0;
  const bundleStats = [];

  const addEntry = (map, key, text, bundle, context, attrName) => {
    let entry = map.get(key);
    if (!entry) {
      entry = { text, count: 0, bundles: [], contexts: [] };
      if (attrName) entry.name = attrName;
      map.set(key, entry);
    }
    entry.count++;
    if (entry.bundles.length < 6 && !entry.bundles.includes(bundle)) entry.bundles.push(bundle);
    if (entry.contexts.length < 3 && context && !entry.contexts.includes(context)) {
      entry.contexts.push(context);
    }
  };

  for (const bundle of bundles) {
    if (isVendorBundle(bundle.name, bundle.text)) {
      vendorBundles++;
      continue;
    }

    let kept = 0;
    for (const match of extractLiterals(bundle.text)) {
      const text = match.text;
      if (!isLikelyUiText(text)) continue;
      addEntry(stringMap, text, text, bundle.name, makeContext(bundle.text, match.index, match.length));
      kept++;
    }

    if (includeAttrs) {
      ATTR_RE.lastIndex = 0;
      let match;
      while ((match = ATTR_RE.exec(bundle.text)) !== null) {
        const attrName = match[1];
        const text = (match[2] || match[3] || match[4] || '').trim();
        if (!text || looksLikeNoise(text)) continue;
        if (!/[A-Za-z]{2,}/.test(text)) continue;
        addEntry(
          attrMap,
          `${attrName}\u0000${text}`,
          text,
          bundle.name,
          makeContext(bundle.text, match.index, match[0].length),
          attrName,
        );
        if (match[0].length === 0) ATTR_RE.lastIndex++;
      }
    }

    bundleStats.push({ name: bundle.name, bytes: bundle.text.length, kept });
  }

  const toEntries = (map) =>
    [...map.values()]
      .map((entry) => ({
        ...(entry.name ? { name: entry.name } : {}),
        text: entry.text,
        count: entry.count,
        bundles: entry.bundles,
        context: entry.contexts[0] ?? '',
        ...(entry.contexts.length > 1 ? { contexts: entry.contexts } : {}),
      }))
      .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));

  return {
    bundles: bundleStats,
    vendorBundles,
    grammarBundles,
    strings: toEntries(stringMap),
    attrs: includeAttrs ? toEntries(attrMap) : [],
  };
}

export function extractCandidates(buffer, options = {}) {
  const extracted = extractBundlesFromBuffer(buffer, options);
  const { bundles, vendorBundles, grammarBundles, strings, attrs } =
    extractCandidatesFromBundles(extracted, options);
  return {
    generatedAt: new Date().toISOString(),
    exeSize: buffer.length,
    exeSha256: createHash('sha256').update(buffer).digest('hex'),
    bundleCount: extracted.length,
    analyzedBundles: bundles.length,
    vendorBundles,
    grammarBundles,
    count: strings.length,
    attrCount: attrs.length,
    bundles,
    strings,
    attrs,
  };
}

function parseArgs(argv) {
  const args = {
    exe: null,
    out: null,
    includeAttrs: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--exe') args.exe = argv[++i] ?? null;
    else if (arg === '--out') args.out = argv[++i] ?? null;
    else if (arg === '--include-attrs') args.includeAttrs = true;
    else if (arg === '--help' || arg === '-h') {
      console.log(
        'usage: node scripts/extract-strings.mjs [--exe <github.exe>] [--out dist/candidates.json] [--include-attrs]',
      );
      process.exit(0);
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  return args;
}

function findDefaultExe() {
  const localAppData = process.env.LOCALAPPDATA ?? '';
  return path.join(localAppData, 'Programs', 'GitHub Copilot', 'github.exe');
}

const isMain =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  try {
    const args = parseArgs(process.argv.slice(2));
    const exePath = path.resolve(args.exe ?? findDefaultExe());
    console.log(`[extract] reading ${exePath}`);
    const buffer = readFileSync(exePath);
    console.log(`[extract] ${(buffer.length / 1024 / 1024).toFixed(1)} MB`);
    const result = extractCandidates(buffer, { includeAttrs: args.includeAttrs });
    const outPath = path.resolve(args.out ?? path.join(process.cwd(), 'dist', 'candidates.json'));
    mkdirSync(path.dirname(outPath), { recursive: true });
    writeFileSync(outPath, JSON.stringify(result, null, 1) + '\n', 'utf8');
    console.log(
      `[extract] bundles=${result.bundleCount} vendor=${result.vendorBundles} grammar=${result.grammarBundles} strings=${result.count} attrs=${result.attrCount}`,
    );
    console.log(`[extract] wrote ${outPath}`);
    for (const [i, item] of result.strings.slice(0, 20).entries()) {
      console.log(`  ${String(i + 1).padStart(3)}. [${item.count}x] ${item.text.slice(0, 90)}`);
    }
  } catch (error) {
    console.error(`[extract] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
