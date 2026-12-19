import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type PatternRule = {
  pattern: string;
  replacement: string;
  flags?: string;
};

export type ZhDict = {
  meta?: Record<string, unknown>;
  texts?: Record<string, string>;
  patterns?: PatternRule[];
  attrs?: Record<string, Record<string, string>>;
  attrPatterns?: Record<string, Array<[string, string]>>;
  wholeTexts?: Record<string, string>;
  selectorTexts?: Record<string, Record<string, string>>;
  skipSelectors?: string[];
  [key: string]: unknown;
};

export type MergeConflict = {
  kind: string;
  key: string;
  existing: unknown;
  incoming: unknown;
};

export type MergeOptions = {
  prefer?: 'existing' | 'incoming';
  flatAttrTargets?: string[];
  normalizePlaceholders?: boolean;
  updateMeta?: boolean;
  meta?: Record<string, unknown>;
  now?: string;
};

export type MergeStats = {
  addedTexts: number;
  updatedTexts: number;
  addedPatterns: number;
  updatedPatterns: number;
  addedAttrs: number;
  updatedAttrs: number;
  addedAttrPatterns: number;
  updatedAttrPatterns: number;
  addedWholeTexts: number;
  updatedWholeTexts: number;
  addedSelectorTexts: number;
  updatedSelectorTexts: number;
  addedSkipSelectors: number;
  conflicts: number;
};

export type MergeResult = {
  dict: ZhDict;
  conflicts: MergeConflict[];
  stats: MergeStats;
};

export const ATTR_NAMES = ['placeholder', 'aria-label', 'title', 'alt', 'data-tooltip-content'];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export function normalizeReplacement(replacement: string): string {
  return replacement.replace(/\{\{(\d+)\}\}/g, (_match, index: string) => `$${index}`);
}

function normalizePatternRule(
  rule: unknown,
  normalizePlaceholders: boolean,
): PatternRule | null {
  if (Array.isArray(rule)) {
    const pattern = rule[0];
    const replacement = rule[1];
    const flags = rule[2];
    if (typeof pattern !== 'string' || typeof replacement !== 'string') return null;
    const out: PatternRule = {
      pattern,
      replacement: normalizePlaceholders ? normalizeReplacement(replacement) : replacement,
    };
    if (typeof flags === 'string' && flags.length > 0) out.flags = flags;
    return out;
  }
  if (isRecord(rule)) {
    const pattern = rule.pattern;
    const replacement = rule.replacement;
    if (typeof pattern !== 'string' || typeof replacement !== 'string') return null;
    const out: PatternRule = {
      pattern,
      replacement: normalizePlaceholders ? normalizeReplacement(replacement) : replacement,
    };
    if (typeof rule.flags === 'string' && rule.flags.length > 0) out.flags = rule.flags;
    return out;
  }
  return null;
}

function normalizeAttrPatternRule(rule: unknown): [string, string] | null {
  if (Array.isArray(rule)) {
    if (typeof rule[0] !== 'string' || typeof rule[1] !== 'string') return null;
    return [rule[0], rule[1]];
  }
  if (isRecord(rule)) {
    if (typeof rule.pattern !== 'string' || typeof rule.replacement !== 'string') return null;
    return [rule.pattern, rule.replacement];
  }
  return null;
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function defaultAttrs(): Record<string, Record<string, string>> {
  return Object.fromEntries(ATTR_NAMES.map((name) => [name, {}]));
}

export function normalizePatch(
  patch: unknown,
  options: MergeOptions = {},
): Partial<ZhDict> {
  if (!isRecord(patch)) throw new Error('patch must be a JSON object');
  const normalizePlaceholders = options.normalizePlaceholders ?? true;
  const flatAttrTargets = options.flatAttrTargets ?? ATTR_NAMES;
  const entries: Record<string, unknown> =
    isRecord(patch.entries) ? patch.entries : (patch as Record<string, unknown>);

  const out: Partial<ZhDict> = {};

  if (isRecord(entries.texts)) {
    const texts: Record<string, string> = {};
    for (const [key, value] of Object.entries(entries.texts)) {
      if (typeof value === 'string') texts[key] = value;
    }
    out.texts = texts;
  }

  if (Array.isArray(entries.patterns)) {
    const patterns: PatternRule[] = [];
    for (const raw of entries.patterns) {
      const rule = normalizePatternRule(raw, normalizePlaceholders);
      if (rule) patterns.push(rule);
    }
    out.patterns = patterns;
  }

  if (isRecord(entries.attrs)) {
    const values = Object.values(entries.attrs);
    const flat = values.length > 0 && values.some((value) => typeof value === 'string');
    if (flat) {
      const attrs = defaultAttrs();
      for (const [source, target] of Object.entries(entries.attrs)) {
        if (typeof target !== 'string') continue;
        for (const attrName of flatAttrTargets) {
          if (!attrs[attrName]) attrs[attrName] = {};
          attrs[attrName][source] = target;
        }
      }
      out.attrs = attrs;
    } else {
      const attrs: Record<string, Record<string, string>> = {};
      for (const [attrName, map] of Object.entries(entries.attrs)) {
        if (!isRecord(map)) continue;
        const targetMap: Record<string, string> = {};
        for (const [source, target] of Object.entries(map)) {
          if (typeof target === 'string') targetMap[source] = target;
        }
        attrs[attrName] = targetMap;
      }
      out.attrs = attrs;
    }
  }

  if (entries.attrPatterns !== undefined) {
    const attrPatterns: Record<string, Array<[string, string]>> = {};
    if (Array.isArray(entries.attrPatterns)) {
      for (const raw of entries.attrPatterns) {
        const rule = normalizeAttrPatternRule(raw);
        if (!rule) continue;
        const normalized: [string, string] = [
          rule[0],
          normalizePlaceholders ? normalizeReplacement(rule[1]) : rule[1],
        ];
        for (const attrName of flatAttrTargets) {
          if (!attrPatterns[attrName]) attrPatterns[attrName] = [];
          attrPatterns[attrName].push(normalized);
        }
      }
    } else if (isRecord(entries.attrPatterns)) {
      for (const [attrName, rules] of Object.entries(entries.attrPatterns)) {
        if (!Array.isArray(rules)) continue;
        attrPatterns[attrName] = [];
        for (const raw of rules) {
          const rule = normalizeAttrPatternRule(raw);
          if (!rule) continue;
          attrPatterns[attrName].push([
            rule[0],
            normalizePlaceholders ? normalizeReplacement(rule[1]) : rule[1],
          ]);
        }
      }
    }
    out.attrPatterns = attrPatterns;
  }

  if (isRecord(entries.wholeTexts)) {
    const wholeTexts: Record<string, string> = {};
    for (const [key, value] of Object.entries(entries.wholeTexts)) {
      if (typeof value === 'string') wholeTexts[key] = value;
    }
    out.wholeTexts = wholeTexts;
  }

  if (isRecord(entries.selectorTexts)) {
    const selectorTexts: Record<string, Record<string, string>> = {};
    for (const [selector, map] of Object.entries(entries.selectorTexts)) {
      if (!isRecord(map)) continue;
      const targetMap: Record<string, string> = {};
      for (const [source, target] of Object.entries(map)) {
        if (typeof target === 'string') targetMap[source] = target;
      }
      selectorTexts[selector] = targetMap;
    }
    out.selectorTexts = selectorTexts;
  }

  if (Array.isArray(entries.skipSelectors)) {
    out.skipSelectors = entries.skipSelectors.filter(
      (item): item is string => typeof item === 'string' && item.trim().length > 0,
    );
  }

  return out;
}

function mergeTextMap(
  target: Record<string, string>,
  incoming: Record<string, string>,
  kind: string,
  prefer: 'existing' | 'incoming',
  conflicts: MergeConflict[],
): { added: number; updated: number } {
  let added = 0;
  let updated = 0;
  const lowerIndex = new Map<string, string>();
  for (const key of Object.keys(target)) lowerIndex.set(key.toLowerCase(), key);

  for (const [key, value] of Object.entries(incoming)) {
    const lower = key.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(target, key)) {
      if (target[key] === value) continue;
      conflicts.push({ kind, key, existing: target[key], incoming: value });
      if (prefer === 'incoming') {
        target[key] = value;
        updated++;
      }
      continue;
    }
    const existingCaseKey = lowerIndex.get(lower);
    if (existingCaseKey && existingCaseKey !== key) {
      conflicts.push({
        kind: `${kind}-case`,
        key,
        existing: { key: existingCaseKey, value: target[existingCaseKey] },
        incoming: value,
      });
      continue;
    }
    target[key] = value;
    lowerIndex.set(lower, key);
    added++;
  }
  return { added, updated };
}

function mergePatternList(
  target: PatternRule[],
  incoming: PatternRule[],
  kind: string,
  prefer: 'existing' | 'incoming',
  conflicts: MergeConflict[],
): { added: number; updated: number } {
  let added = 0;
  let updated = 0;
  const index = new Map<string, number>();
  target.forEach((rule, i) => {
    if (rule && typeof rule.pattern === 'string') index.set(rule.pattern, i);
  });

  for (const rule of incoming) {
    const existingIndex = index.get(rule.pattern);
    if (existingIndex === undefined) {
      index.set(rule.pattern, target.length);
      target.push({ ...rule });
      added++;
      continue;
    }
    const existing = target[existingIndex];
    if (existing.replacement === rule.replacement && (existing.flags ?? '') === (rule.flags ?? '')) {
      continue;
    }
    conflicts.push({
      kind,
      key: rule.pattern,
      existing: { replacement: existing.replacement, flags: existing.flags ?? '' },
      incoming: { replacement: rule.replacement, flags: rule.flags ?? '' },
    });
    if (prefer === 'incoming') {
      target[existingIndex] = { ...rule };
      updated++;
    }
  }
  return { added, updated };
}

function mergeAttrPatternList(
  target: Array<[string, string]>,
  incoming: Array<[string, string]>,
  kind: string,
  prefer: 'existing' | 'incoming',
  conflicts: MergeConflict[],
): { added: number; updated: number } {
  let added = 0;
  let updated = 0;
  const index = new Map<string, number>();
  target.forEach((rule, i) => {
    if (Array.isArray(rule) && typeof rule[0] === 'string') index.set(rule[0], i);
  });

  for (const rule of incoming) {
    const existingIndex = index.get(rule[0]);
    if (existingIndex === undefined) {
      index.set(rule[0], target.length);
      target.push([rule[0], rule[1]]);
      added++;
      continue;
    }
    const existing = target[existingIndex];
    if (existing[1] === rule[1]) continue;
    conflicts.push({
      kind,
      key: rule[0],
      existing: existing[1],
      incoming: rule[1],
    });
    if (prefer === 'incoming') {
      target[existingIndex] = [rule[0], rule[1]];
      updated++;
    }
  }
  return { added, updated };
}

export function mergeDictionaries(
  existing: ZhDict,
  patch: unknown,
  options: MergeOptions = {},
): MergeResult {
  const prefer = options.prefer ?? 'existing';
  const normalized = normalizePatch(patch, {
    ...options,
    normalizePlaceholders: options.normalizePlaceholders ?? true,
  });
  const base = cloneJson(existing) as ZhDict;
  const result: ZhDict = {
    ...base,
    meta: { ...(base.meta ?? {}) },
    texts: { ...(base.texts ?? {}) },
    patterns: [...(base.patterns ?? [])],
    attrs: base.attrs ? cloneJson(base.attrs) : defaultAttrs(),
    attrPatterns: base.attrPatterns ? cloneJson(base.attrPatterns) : {},
    wholeTexts: { ...(base.wholeTexts ?? {}) },
    selectorTexts: base.selectorTexts ? cloneJson(base.selectorTexts) : {},
    skipSelectors: [...(base.skipSelectors ?? [])],
  };

  const conflicts: MergeConflict[] = [];
  const stats: MergeStats = {
    addedTexts: 0,
    updatedTexts: 0,
    addedPatterns: 0,
    updatedPatterns: 0,
    addedAttrs: 0,
    updatedAttrs: 0,
    addedAttrPatterns: 0,
    updatedAttrPatterns: 0,
    addedWholeTexts: 0,
    updatedWholeTexts: 0,
    addedSelectorTexts: 0,
    updatedSelectorTexts: 0,
    addedSkipSelectors: 0,
    conflicts: 0,
  };

  if (normalized.texts) {
    const r = mergeTextMap(result.texts!, normalized.texts, 'texts', prefer, conflicts);
    stats.addedTexts += r.added;
    stats.updatedTexts += r.updated;
  }

  if (normalized.patterns) {
    const r = mergePatternList(
      result.patterns!,
      normalized.patterns,
      'patterns',
      prefer,
      conflicts,
    );
    stats.addedPatterns += r.added;
    stats.updatedPatterns += r.updated;
  }

  if (normalized.attrs) {
    for (const [attrName, incomingMap] of Object.entries(normalized.attrs)) {
      if (!result.attrs![attrName]) result.attrs![attrName] = {};
      const r = mergeTextMap(
        result.attrs![attrName],
        incomingMap,
        `attrs.${attrName}`,
        prefer,
        conflicts,
      );
      stats.addedAttrs += r.added;
      stats.updatedAttrs += r.updated;
    }
  }

  if (normalized.attrPatterns) {
    for (const [attrName, incomingRules] of Object.entries(normalized.attrPatterns)) {
      if (!result.attrPatterns![attrName]) result.attrPatterns![attrName] = [];
      const r = mergeAttrPatternList(
        result.attrPatterns![attrName],
        incomingRules,
        `attrPatterns.${attrName}`,
        prefer,
        conflicts,
      );
      stats.addedAttrPatterns += r.added;
      stats.updatedAttrPatterns += r.updated;
    }
  }

  if (normalized.wholeTexts) {
    const r = mergeTextMap(
      result.wholeTexts!,
      normalized.wholeTexts,
      'wholeTexts',
      prefer,
      conflicts,
    );
    stats.addedWholeTexts += r.added;
    stats.updatedWholeTexts += r.updated;
  }

  if (normalized.selectorTexts) {
    for (const [selector, incomingMap] of Object.entries(normalized.selectorTexts)) {
      if (!result.selectorTexts![selector]) result.selectorTexts![selector] = {};
      const r = mergeTextMap(
        result.selectorTexts![selector],
        incomingMap,
        `selectorTexts[${selector}]`,
        prefer,
        conflicts,
      );
      stats.addedSelectorTexts += r.added;
      stats.updatedSelectorTexts += r.updated;
    }
  }

  if (normalized.skipSelectors) {
    const seen = new Set(result.skipSelectors);
    for (const selector of normalized.skipSelectors) {
      if (seen.has(selector)) continue;
      result.skipSelectors!.push(selector);
      seen.add(selector);
      stats.addedSkipSelectors++;
    }
  }

  stats.conflicts = conflicts.length;

  if (options.updateMeta !== false) {
    const counts = {
      texts: Object.keys(result.texts ?? {}).length,
      patterns: (result.patterns ?? []).length,
      attrs: Object.values(result.attrs ?? {}).reduce(
        (sum, map) => sum + Object.keys(map ?? {}).length,
        0,
      ),
      attrPatterns: Object.values(result.attrPatterns ?? {}).reduce(
        (sum, rules) => sum + (rules?.length ?? 0),
        0,
      ),
      wholeTexts: Object.keys(result.wholeTexts ?? {}).length,
      selectorTexts: Object.keys(result.selectorTexts ?? {}).length,
      skipSelectors: (result.skipSelectors ?? []).length,
    };
    result.meta = {
      ...(result.meta ?? {}),
      ...(options.meta ?? {}),
      updatedAt: options.now ?? new Date().toISOString(),
      counts,
    };
  }

  return { dict: result, conflicts, stats };
}

function parseArgs(argv: string[]) {
  const args = {
    patch: null as string | null,
    dict: null as string | null,
    check: false,
    prefer: 'existing' as 'existing' | 'incoming',
    flatAttrTargets: null as string[] | null,
    report: null as string | null,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--check') args.check = true;
    else if (arg === '--dict') args.dict = argv[++i] ?? null;
    else if (arg === '--prefer') {
      const value = argv[++i];
      if (value === 'incoming' || value === 'existing') args.prefer = value;
      else throw new Error('--prefer must be existing or incoming');
    } else if (arg === '--patch-attr') {
      const value = argv[++i];
      if (!value) throw new Error('--patch-attr requires a value');
      if (!args.flatAttrTargets) args.flatAttrTargets = [];
      args.flatAttrTargets.push(value);
    } else if (arg === '--report') args.report = argv[++i] ?? null;
    else if (!arg.startsWith('--') && !args.patch) args.patch = arg;
    else throw new Error(`unknown argument: ${arg}`);
  }
  return args;
}

const isMain =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  try {
    const args = parseArgs(process.argv.slice(2));
    if (!args.patch) {
      console.error(
        'usage: node src/dict-merge.ts <patch.json> [--dict dict/zh-CN.json] [--check] [--prefer existing|incoming] [--patch-attr aria-label] [--report conflicts.json]',
      );
      process.exit(2);
    }
    const dictPath = args.dict
      ? path.resolve(args.dict)
      : fileURLToPath(new URL('../dict/zh-CN.json', import.meta.url));
    const patchPath = path.resolve(args.patch);
    const existing = JSON.parse(readFileSync(dictPath, 'utf8')) as ZhDict;
    const patch: unknown = JSON.parse(readFileSync(patchPath, 'utf8'));

    if (args.check) {
      const result = mergeDictionaries(existing, patch, {
        prefer: args.prefer,
        flatAttrTargets: args.flatAttrTargets ?? undefined,
        updateMeta: false,
      });
      console.log(`[dict-merge] conflicts: ${result.conflicts.length}`);
      const reportPath = args.report;
      if (reportPath) {
        writeFileSync(reportPath, JSON.stringify(result.conflicts, null, 2) + '\n', 'utf8');
      } else {
        for (const conflict of result.conflicts.slice(0, 50)) {
          console.log(
            `  ${conflict.kind}: ${JSON.stringify(conflict.key)} existing=${JSON.stringify(conflict.existing)} incoming=${JSON.stringify(conflict.incoming)}`,
          );
        }
        if (result.conflicts.length > 50) {
          console.log(`  ... and ${result.conflicts.length - 50} more (use --report for full list)`);
        }
      }
      process.exitCode = result.conflicts.length > 0 ? 1 : 0;
    } else {
      const result = mergeDictionaries(existing, patch, {
        prefer: args.prefer,
        flatAttrTargets: args.flatAttrTargets ?? undefined,
      });
      writeFileSync(dictPath, JSON.stringify(result.dict, null, 2) + '\n', 'utf8');
      const reportPath = args.report;
      if (reportPath) {
        writeFileSync(reportPath, JSON.stringify(result.conflicts, null, 2) + '\n', 'utf8');
      }
      console.log(`[dict-merge] merged ${patchPath} -> ${dictPath}`);
      console.log(`[dict-merge] ${JSON.stringify(result.stats)}`);
    }
  } catch (error) {
    console.error(`[dict-merge] ${(error as Error).message}`);
    process.exit(1);
  }
}
