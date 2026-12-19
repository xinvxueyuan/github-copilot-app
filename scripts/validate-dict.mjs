#!/usr/bin/env node
// 校验 dict/zh-CN.json 的结构、占位符、品牌保留项、正则与 CSS 选择器。
// 也可作为模块导入 validateDict 用于单元测试。

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';

export const ATTR_NAMES = ['placeholder', 'aria-label', 'title', 'alt', 'data-tooltip-content'];

export const KEEP_AS_IS = new Set(
  [
    // Shimizu233/copilot-zh 1.8.0 种子中的品牌 / 产品 / 技能 / 标识符保留项
    'GitHub Security',
    'Azure DevOps',
    'Microsoft Foundry',
    'Slack',
    'Azure SRE Agent',
    'MCP',
    'Playwright',
    'Web Design Guidelines',
    'Grill Me by Matt Pocock',
    'Jira',
    'Sentry',
    'Azure',
    'Power BI',
    'Algolia',
    'Amplitude',
    'Apify',
    'Atlassian Rovo',
    'Attio',
    'Axiom',
    'Azure Data Explorer',
    'Bitly',
    'Box',
    'BrowserStack',
    'Buildkite',
    'Calendly',
    'Canva',
    'ClickHouse',
    'GitHub CLI',
    'Git',
    'PID',
    'COPILOT_HOME',
    'COPILOT_CLI_PATH',
    'PATH',
    // a19353433291/copilot-zh 1.6.0 补充种子中的保留项
    "Universe ’26",
    'Alt',
    'Ctrl',
    'Shift',
    'PlanetScale',
    'Supabase',
    'Work IQ',
    'WorkIQ',
    'Windows PowerShell',
    // 常见品牌与产品名
    'GitHub',
    'GitHub Copilot',
    'Copilot',
    'VS Code',
    'Visual Studio Code',
    'Markdown',
    'JSON',
    'YAML',
    // 主题名与功能名保留英文原样（风格指南：不翻译主题名）
    'GitHub Dimmed',
    'Fox',
    'IC Orange PPL',
    'Monochrome',
    'Noctis Azureus',
    'Notionish',
    'Polychrome',
    'Selene Selenized',
    'Tokyo Night',
    'A cup of coffee',
    'Aurora',
    'Base16 Flat',
    'Base16 Mocha',
    'Blue Dolphin',
    'Calm Days, Sober Nights Sky',
    'Catppuccin Frappé',
    'Catppuccin Macchiato',
    'Catppuccin Mocha',
    'Chai',
    'Desert',
    'Django Reborn Again',
    'Espresso',
    'EyeHealth',
    'Garbage Oracle',
    'Gruvbox Material',
    'Homebrew',
    'Kanso Ink',
    'Kary Pro Colors',
    'Light purple',
    'Mondrian',
    'Monochrome Stone',
    'Monokai Pro Spectrum',
    'Monospace',
    'Noctis Hibernus',
    'Noir Essence',
    'Nord Midnight',
    'Phonebook',
    'Rainglow Codecourse',
    'Rainglow Crisp',
    'Rainglow Lavender',
    'Remedy Tilted',
    'Rosé Pine',
    'Shades of Purple',
    'Soft Color',
    'Tearout',
    'Tomorrow Night Eighties',
    'Vaporizer Turquoise',
    'Zenbones Rosebones',
    'Cloud Computer',
  ],
);

export const BRAND_TOKENS = [
  'GitHub',
  'Copilot',
  'Markdown',
  'MCP',
  'JSON',
  'YAML',
  'VS Code',
  'Visual Studio Code',
];

const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const hasCjk = (value) => /[\u3400-\u9fff]/.test(value);

let cachedDocument = null;
function getDocument() {
  if (!cachedDocument) {
    const window = new Window();
    cachedDocument = window.document;
  }
  return cachedDocument;
}

function isValidCssSelector(selector) {
  try {
    getDocument().querySelectorAll(selector);
    return true;
  } catch {
    return false;
  }
}

export function extractPlaceholders(text) {
  const found = [];
  let rest = String(text);
  rest = rest.replace(/\{\{[^{}]+\}\}/g, (match) => {
    found.push(match);
    return '';
  });
  rest = rest.replace(/\{[A-Za-z0-9_.:-]+\}/g, (match) => {
    found.push(match);
    return '';
  });
  for (const match of String(text).matchAll(/%(?:\d+\$)?[sdif@]/g)) found.push(match[0]);
  for (const match of String(text).matchAll(/\$\{[A-Za-z0-9_.:-]+\}/g)) found.push(match[0]);
  return found.sort();
}

function patternRefs(replacement) {
  const normalized = replacement.replace(/\{\{(\d+)\}\}/g, (_match, index) => `$${index}`);
  const refs = [];
  for (const match of normalized.matchAll(/\$(\d+)/g)) refs.push(Number(match[1]));
  return refs;
}

function captureGroupCount(pattern) {
  const probe = new RegExp(`(?:${pattern})|`);
  const result = probe.exec('');
  return result ? result.length - 1 : 0;
}

function tokenRegex(token) {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^A-Za-z0-9_])${escaped}(?=$|[^A-Za-z0-9_])`);
}

const BRAND_MATCHERS = BRAND_TOKENS.map((token) => ({ token, re: tokenRegex(token) }));

function validateRegexRule(rule, label, errors, options = {}) {
  if (!isRecord(rule)) {
    errors.push(`${label}: rule must be an object`);
    return;
  }
  if (typeof rule.pattern !== 'string' || rule.pattern.length === 0) {
    errors.push(`${label}: pattern must be a non-empty string`);
    return;
  }
  if (typeof rule.replacement !== 'string' || rule.replacement.length === 0) {
    errors.push(`${label}: replacement must be a non-empty string`);
    return;
  }
  const flags = rule.flags ?? '';
  if (typeof flags !== 'string') {
    errors.push(`${label}: flags must be a string`);
    return;
  }
  let regex;
  try {
    regex = new RegExp(rule.pattern, flags);
  } catch (error) {
    errors.push(`${label}: invalid regex: ${error.message}`);
    return;
  }
  const groups = captureGroupCount(rule.pattern);
  for (const ref of patternRefs(rule.replacement)) {
    if (ref < 1 || ref > groups) {
      errors.push(
        `${label}: replacement references $${ref} but pattern has ${groups} capture group(s)`,
      );
      break;
    }
  }
  if (options.checkDuplicates) options.checkDuplicates(rule.pattern, flags, regex);
}

function validateAttrPattern(rule, label, errors) {
  if (!Array.isArray(rule) || rule.length !== 2) {
    errors.push(`${label}: rule must be a [pattern, replacement] tuple`);
    return;
  }
  validateRegexRule({ pattern: rule[0], replacement: rule[1] }, label, errors);
}

function validateTextMap(map, prefix, errors, warnings, options = {}) {
  if (!isRecord(map)) {
    errors.push(`${prefix}: must be an object`);
    return;
  }
  const lowerIndex = new Map();
  let count = 0;
  for (const [key, value] of Object.entries(map)) {
    const label = `${prefix}[${JSON.stringify(key)}]`;
    count++;
    if (typeof key !== 'string' || key.trim().length === 0) {
      errors.push(`${label}: source key must be non-empty`);
      continue;
    }
    if (key !== key.trim()) errors.push(`${label}: source key must not have leading/trailing whitespace`);
    if (hasCjk(key)) errors.push(`${label}: source key must not contain CJK characters`);
    if (typeof value !== 'string' || value.trim().length === 0) {
      errors.push(`${label}: translation must be a non-empty string`);
      continue;
    }
    if (value !== value.trim()) {
      errors.push(`${label}: translation must not have leading/trailing whitespace`);
    }
    const lower = key.toLowerCase();
    const previous = lowerIndex.get(lower);
    if (previous !== undefined && previous !== key) {
      errors.push(`${label}: duplicate key (case-insensitive) with ${JSON.stringify(previous)}`);
    } else {
      lowerIndex.set(lower, key);
    }

    const sourcePlaceholders = extractPlaceholders(key).join('|');
    const targetPlaceholders = extractPlaceholders(value).join('|');
    if (sourcePlaceholders !== targetPlaceholders) {
      errors.push(
        `${label}: placeholder mismatch: source=[${sourcePlaceholders}] translation=[${targetPlaceholders}]`,
      );
    }

    const keepAsIs = KEEP_AS_IS.has(key);
    if (keepAsIs) {
      if (value !== key) {
        errors.push(`${label}: keep-as-is/brand term must not be translated (expected ${JSON.stringify(key)})`);
      }
    } else if (value === key) {
      errors.push(`${label}: translation is identical to source but not in keep-as-is list`);
    }

    if (options.checkBrands !== false) {
      for (const { token, re } of BRAND_MATCHERS) {
        if (re.test(key) && !re.test(value)) {
          errors.push(`${label}: brand/product term ${JSON.stringify(token)} missing from translation`);
        }
      }
    }

    if (!hasCjk(value) && !keepAsIs) {
      warnings.push(`${label}: translation contains no CJK characters`);
    }
  }
  return count;
}

function validateSelector(selector, label, errors) {
  if (typeof selector !== 'string' || selector.trim().length === 0) {
    errors.push(`${label}: selector must be a non-empty string`);
    return;
  }
  if (!isValidCssSelector(selector)) {
    errors.push(`${label}: invalid CSS selector ${JSON.stringify(selector)}`);
  }
}

export function computeCounts(dict) {
  const attrs = isRecord(dict.attrs) ? dict.attrs : {};
  const attrPatterns = isRecord(dict.attrPatterns) ? dict.attrPatterns : {};
  return {
    texts: isRecord(dict.texts) ? Object.keys(dict.texts).length : 0,
    patterns: Array.isArray(dict.patterns) ? dict.patterns.length : 0,
    attrs: Object.values(attrs).reduce(
      (sum, map) => sum + (isRecord(map) ? Object.keys(map).length : 0),
      0,
    ),
    attrPatterns: Object.values(attrPatterns).reduce(
      (sum, rules) => sum + (Array.isArray(rules) ? rules.length : 0),
      0,
    ),
    wholeTexts: isRecord(dict.wholeTexts) ? Object.keys(dict.wholeTexts).length : 0,
    selectorTexts: isRecord(dict.selectorTexts) ? Object.keys(dict.selectorTexts).length : 0,
    skipSelectors: Array.isArray(dict.skipSelectors) ? dict.skipSelectors.length : 0,
  };
}

export function validateDict(dict, options = {}) {
  const errors = [];
  const warnings = [];
  const requireMeta = options.requireMeta ?? true;

  if (!isRecord(dict)) {
    return {
      ok: false,
      errors: ['dictionary must be a JSON object'],
      warnings,
      stats: {},
    };
  }

  if (requireMeta) {
    if (!isRecord(dict.meta)) {
      errors.push('meta: must be an object');
    } else {
      const meta = dict.meta;
      if (meta.locale !== 'zh-CN') errors.push('meta.locale: must be "zh-CN"');
      if (typeof meta.appVersion !== 'string' || meta.appVersion.trim().length === 0) {
        errors.push('meta.appVersion: must be a non-empty string');
      }
      if (typeof meta.updatedAt !== 'string' || Number.isNaN(Date.parse(meta.updatedAt))) {
        errors.push('meta.updatedAt: must be a valid ISO date string');
      }
      if (typeof meta.source !== 'string' || meta.source.trim().length === 0) {
        errors.push('meta.source: must be a non-empty string');
      }
      if (!Array.isArray(meta.seeds) || meta.seeds.length === 0) {
        errors.push('meta.seeds: must be a non-empty array recording seed provenance');
      } else {
        meta.seeds.forEach((seed, index) => {
          if (!isRecord(seed)) {
            errors.push(`meta.seeds[${index}]: must be an object`);
            return;
          }
          for (const field of ['project', 'url', 'license', 'commit']) {
            if (typeof seed[field] !== 'string' || seed[field].trim().length === 0) {
              errors.push(`meta.seeds[${index}].${field}: must be a non-empty string`);
            }
          }
        });
      }
    }
  }

  if (!isRecord(dict.texts)) {
    errors.push('texts: must be an object');
  } else {
    validateTextMap(dict.texts, 'texts', errors, warnings);
  }

  if (dict.patterns !== undefined) {
    if (!Array.isArray(dict.patterns)) {
      errors.push('patterns: must be an array');
    } else {
      const seenPatterns = new Map();
      dict.patterns.forEach((rule, index) => {
        validateRegexRule(rule, `patterns[${index}]`, errors, {
          checkDuplicates: (pattern, flags) => {
            const key = `${flags}\u0000${pattern}`;
            if (seenPatterns.has(key)) {
              errors.push(`patterns[${index}]: duplicate pattern ${JSON.stringify(pattern)}`);
            }
            seenPatterns.set(key, index);
          },
        });
      });
    }
  }

  if (dict.attrs !== undefined) {
    if (!isRecord(dict.attrs)) {
      errors.push('attrs: must be an object');
    } else {
      for (const [attrName, map] of Object.entries(dict.attrs)) {
        if (!ATTR_NAMES.includes(attrName)) {
          errors.push(`attrs: unknown attribute name ${JSON.stringify(attrName)}`);
          continue;
        }
        validateTextMap(map, `attrs.${attrName}`, errors, warnings);
      }
    }
  }

  if (dict.attrPatterns !== undefined) {
    if (!isRecord(dict.attrPatterns)) {
      errors.push('attrPatterns: must be an object');
    } else {
      for (const [attrName, rules] of Object.entries(dict.attrPatterns)) {
        if (!ATTR_NAMES.includes(attrName)) {
          errors.push(`attrPatterns: unknown attribute name ${JSON.stringify(attrName)}`);
          continue;
        }
        if (!Array.isArray(rules)) {
          errors.push(`attrPatterns.${attrName}: must be an array`);
          continue;
        }
        const seen = new Set();
        rules.forEach((rule, index) => {
          const label = `attrPatterns.${attrName}[${index}]`;
          validateAttrPattern(rule, label, errors);
          if (Array.isArray(rule) && typeof rule[0] === 'string') {
            if (seen.has(rule[0])) errors.push(`${label}: duplicate pattern ${JSON.stringify(rule[0])}`);
            seen.add(rule[0]);
          }
        });
      }
    }
  }

  if (dict.wholeTexts !== undefined) {
    validateTextMap(dict.wholeTexts, 'wholeTexts', errors, warnings);
  }

  if (dict.selectorTexts !== undefined) {
    if (!isRecord(dict.selectorTexts)) {
      errors.push('selectorTexts: must be an object');
    } else {
      for (const [selector, map] of Object.entries(dict.selectorTexts)) {
        validateSelector(selector, `selectorTexts selector ${JSON.stringify(selector)}`, errors);
        validateTextMap(map, `selectorTexts[${JSON.stringify(selector)}]`, errors, warnings);
      }
    }
  }

  if (dict.skipSelectors !== undefined) {
    if (!Array.isArray(dict.skipSelectors)) {
      errors.push('skipSelectors: must be an array');
    } else {
      const seen = new Set();
      dict.skipSelectors.forEach((selector, index) => {
        const label = `skipSelectors[${index}]`;
        validateSelector(selector, label, errors);
        if (typeof selector === 'string') {
          if (seen.has(selector)) errors.push(`${label}: duplicate selector ${JSON.stringify(selector)}`);
          seen.add(selector);
        }
      });
    }
  }

  const stats = computeCounts(dict);
  if (isRecord(dict.meta) && isRecord(dict.meta.counts)) {
    for (const key of Object.keys(stats)) {
      const recorded = dict.meta.counts[key];
      if (recorded !== undefined && recorded !== stats[key]) {
        errors.push(`meta.counts.${key}: recorded ${recorded} but actual ${stats[key]}`);
      }
    }
  }

  return { ok: errors.length === 0, errors, warnings, stats };
}

const isMain =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  try {
    const target = path.resolve(
      process.argv[2] ?? fileURLToPath(new URL('../dict/zh-CN.json', import.meta.url)),
    );
    const dict = JSON.parse(readFileSync(target, 'utf8'));
    const result = validateDict(dict);
    console.log(`[validate-dict] ${target}`);
    console.log(`[validate-dict] stats ${JSON.stringify(result.stats)}`);
    if (result.warnings.length > 0) {
      console.log(`[validate-dict] warnings: ${result.warnings.length}`);
      for (const warning of result.warnings.slice(0, 30)) console.log(`  warn: ${warning}`);
    }
    if (result.errors.length > 0) {
      console.error(`[validate-dict] errors: ${result.errors.length}`);
      for (const error of result.errors.slice(0, 100)) console.error(`  error: ${error}`);
      if (result.errors.length > 100) console.error(`  ... and ${result.errors.length - 100} more`);
      process.exit(1);
    }
    console.log('[validate-dict] OK');
  } catch (error) {
    console.error(`[validate-dict] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
