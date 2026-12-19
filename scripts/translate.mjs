#!/usr/bin/env node
// 词典增量翻译：对比提取候选与现有词典，调用 OpenAI 兼容 API 生成译文并二次校对，
// 合并写回 dict/zh-CN.json。缺少 Secrets 或 LLM 请求失败时只告警，不阻塞发布。

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BRAND_TOKENS, computeCounts, extractPlaceholders, KEEP_AS_IS } from './validate-dict.mjs';

const ATTR_NAMES = ['placeholder', 'aria-label', 'title', 'alt', 'data-tooltip-content'];
const STYLE_GUIDE_PATH = fileURLToPath(new URL('../docs/translation-style-guide.md', import.meta.url));
const DEFAULT_DICT_PATH = fileURLToPath(new URL('../dict/zh-CN.json', import.meta.url));

export function parseArgs(argv) {
  const args = {
    dict: DEFAULT_DICT_PATH,
    candidates: path.join(process.cwd(), 'dist', 'candidates.json'),
    appVersion: '',
    batchSize: 40,
    summary: path.join(process.cwd(), 'dist', 'llm-summary.json'),
    maxItems: 0,
    dryRun: false,
    noProofread: false,
    merge: true,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dict') args.dict = path.resolve(argv[++i] ?? '');
    else if (arg === '--candidates') args.candidates = path.resolve(argv[++i] ?? '');
    else if (arg === '--app-version') args.appVersion = argv[++i] ?? '';
    else if (arg === '--batch-size') args.batchSize = Math.max(1, Number(argv[++i]) || 40);
    else if (arg === '--summary') args.summary = path.resolve(argv[++i] ?? '');
    else if (arg === '--max-items') args.maxItems = Math.max(0, Number(argv[++i]) || 0);
    else if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--no-proofread') args.noProofread = true;
    else if (arg === '--no-merge') args.merge = false;
    else if (arg === '--help' || arg === '-h') {
      console.log(
        'usage: node scripts/translate.mjs --dict dict/zh-CN.json --candidates dist/candidates.json --app-version <version> [--batch-size 40] [--max-items N] [--summary dist/llm-summary.json] [--dry-run] [--no-proofread]',
      );
      process.exit(0);
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  return args;
}

export function resolveEndpoints(baseUrl) {
  const base = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!base) return [];
  if (base.endsWith('/chat/completions')) return [base];
  if (base.endsWith('/v1')) return [`${base}/chat/completions`];
  return [`${base}/v1/chat/completions`, `${base}/chat/completions`];
}

export function extractJson(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return null;
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function diffCandidates(dict, candidates, options = {}) {
  const texts = dict.texts ?? {};
  const textLower = new Map(Object.keys(texts).map((key) => [key.toLowerCase(), key]));
  const attrs = dict.attrs ?? {};
  const attrLower = Object.fromEntries(
    ATTR_NAMES.map((name) => [
      name,
      new Map(Object.keys(attrs[name] ?? {}).map((key) => [key.toLowerCase(), key])),
    ]),
  );

  const pending = new Map();
  const directAdds = [];

  const consider = (source, target, context, count) => {
    if (typeof source !== 'string') return;
    const s = source.trim();
    if (!s || s.length < 2 || s.length > 200) return;
    if (/[\u3400-\u9fff]/.test(s)) return;
    if (KEEP_AS_IS.has(s)) return;

    if (target === 'texts') {
      if (Object.prototype.hasOwnProperty.call(texts, s) || textLower.has(s.toLowerCase())) return;
    } else {
      const attrName = target.slice('attrs.'.length);
      const map = attrs[attrName] ?? {};
      if (
        Object.prototype.hasOwnProperty.call(map, s) ||
        attrLower[attrName]?.has(s.toLowerCase())
      ) {
        return;
      }
      if (Object.prototype.hasOwnProperty.call(texts, s)) {
        directAdds.push({ source: s, translation: texts[s], target });
        return;
      }
      if (textLower.has(s.toLowerCase())) {
        directAdds.push({ source: s, translation: texts[textLower.get(s.toLowerCase())], target });
        return;
      }
    }

    let item = pending.get(s);
    if (!item) {
      item = { source: s, targets: new Set(), context: '', count: 0 };
      pending.set(s, item);
    }
    item.targets.add(target);
    item.count += Number.isFinite(count) ? count : 1;
    if (!item.context && typeof context === 'string') item.context = context.slice(0, 160);
  };

  for (const candidate of candidates.strings ?? []) {
    if (!candidate || typeof candidate.text !== 'string') continue;
    consider(candidate.text, 'texts', candidate.context, candidate.count);
  }
  if (options.includeAttrs !== false) {
    for (const candidate of candidates.attrs ?? []) {
      if (!candidate || typeof candidate.text !== 'string') continue;
      if (!ATTR_NAMES.includes(candidate.name)) continue;
      consider(candidate.text, `attrs.${candidate.name}`, candidate.context, candidate.count);
    }
  }

  const allItems = [...pending.values()]
    .sort((a, b) => b.count - a.count || a.source.localeCompare(b.source))
    .map((item, index) => ({
      id: index + 1,
      source: item.source,
      targets: [...item.targets].sort(),
      context: item.context,
      count: item.count,
    }));

  const items = options.maxItems > 0 ? allItems.slice(0, options.maxItems) : allItems;
  return { items, directAdds, totalPending: allItems.length };
}

const SYSTEM_PROMPT_BASE = `你是 GitHub Copilot 桌面版（Windows x64）简体中文界面的专业本地化翻译。
请把输入 JSON 中的每条英文界面文案翻译为简体中文，严格遵守给定风格指南。
你只能输出一个 JSON 对象，不要输出 Markdown 或解释文字。格式如下：
{"items":[{"id":1,"translation":"中文译文","skip":false,"reason":""}]}
要求：
- 逐条返回输入中的每个 id，一个都不能漏；不确定或不应翻译为 UI 文案时 skip=true、translation=""，并在 reason 里简短说明。
- 保留所有占位符（如 {0}、{name}、{{x}}、%s、%1$s、\${name}）的数量、名称与位置关系。
- 保留品牌与产品名（GitHub、GitHub Copilot、Copilot、MCP、Markdown、VS Code 等）。
- 译文简洁自然，符合中文桌面软件界面习惯，不要直译腔，不要添加原文没有的内容。
- 不要翻译代码、路径、CSS 类名、图标名、键盘按键名、库内部报错或用户内容。`;

const PROOFREAD_PROMPT_BASE = `你是 GitHub Copilot 桌面版简体中文词典的资深校对员。
请逐条复核下面的源文与初译，依据风格指南修正误译、术语不一致、直译腔、标点/空格不当、占位符或品牌名问题；必要时改为 skip=true。
你只能输出一个 JSON 对象，不要输出 Markdown 或解释文字。格式如下：
{"items":[{"id":1,"final":"最终译文","skip":false,"issues":""}]}
要求：
- 逐条返回输入中的每个 id，一个都不能漏。
- 若初译正确，final 原样返回；若需修改，给出最终译文并在 issues 中简述原因。
- 不确定是否 UI 文案时 skip=true、final=""。
- 保持占位符与品牌名不变。`;

async function requestCompletion(options) {
  const {
    baseUrl,
    apiKey,
    model,
    messages,
    temperature = 0.2,
    fetchImpl = fetch,
    timeoutMs = 120000,
    retries = 3,
    log = () => {},
  } = options;
  const endpoints = resolveEndpoints(baseUrl);
  if (endpoints.length === 0) throw new Error('LLM_BASE_URL is empty');
  if (!apiKey) throw new Error('LLM_API_KEY is empty');
  if (!model) throw new Error('LLM_MODEL is empty');

  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const endpoint = endpoints[Math.min(attempt, endpoints.length - 1)];
    try {
      const body = {
        model,
        messages,
        temperature,
      };
      let response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ ...body, response_format: { type: 'json_object' } }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.status === 400 || response.status === 422) {
        const text = await response.text();
        if (/response_format|json_object/i.test(text)) {
          response = await fetchImpl(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(timeoutMs),
          });
        } else {
          throw new Error(`LLM HTTP ${response.status}: ${text.slice(0, 300)}`);
        }
      }
      if (!response.ok) {
        const text = await response.text();
        const retryable = response.status === 429 || response.status >= 500;
        if (!retryable) throw new Error(`LLM HTTP ${response.status}: ${text.slice(0, 300)}`);
        throw new Error(`LLM HTTP ${response.status}: ${text.slice(0, 200)}`);
      }
      const data = await response.json();
      const content = data?.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) {
        throw new Error('LLM response has no message content');
      }
      return content;
    } catch (error) {
      lastError = error;
      log(`LLM attempt ${attempt + 1} failed: ${error instanceof Error ? error.message : String(error)}`);
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, Math.min(15000, 1000 * 2 ** attempt)));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

function parseItems(content) {
  const parsed = extractJson(content);
  if (!parsed || typeof parsed !== 'object') return null;
  const rawItems = Array.isArray(parsed.items)
    ? parsed.items
    : Array.isArray(parsed)
      ? parsed
      : null;
  if (!rawItems) return null;
  const map = new Map();
  for (const item of rawItems) {
    if (!item || typeof item !== 'object') continue;
    const id = Number(item.id);
    if (!Number.isFinite(id)) continue;
    map.set(id, item);
  }
  return map;
}

function chunk(items, size) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const baseUrl = process.env.LLM_BASE_URL ?? '';
  const apiKey = process.env.LLM_API_KEY ?? '';
  const model = process.env.LLM_MODEL ?? '';
  const missingSecrets = [
    !baseUrl ? 'LLM_BASE_URL' : '',
    !apiKey ? 'LLM_API_KEY' : '',
    !model ? 'LLM_MODEL' : '',
  ].filter(Boolean);

  if (missingSecrets.length > 0) {
    console.warn(
      `[translate] LLM secrets not configured (${missingSecrets.join(', ')}); skipping LLM translation, keeping existing dictionary.`,
    );
    try {
      mkdirSync(path.dirname(args.summary), { recursive: true });
      writeFileSync(
        args.summary,
        JSON.stringify(
          {
            appVersion: args.appVersion,
            generatedAt: new Date().toISOString(),
            skippedReason: `missing secrets: ${missingSecrets.join(', ')}`,
            pending: 0,
            added: 0,
            proofreadChanged: 0,
            skipped: 0,
            failedBatches: 0,
            batches: 0,
            proofreadBatches: 0,
          },
          null,
          2,
        ) + '\n',
        'utf8',
      );
    } catch {
      // summary is best-effort
    }
    return;
  }

  if (!existsSync(args.dict)) throw new Error(`dictionary not found: ${args.dict}`);
  if (!existsSync(args.candidates)) throw new Error(`candidates file not found: ${args.candidates}`);
  const dict = JSON.parse(readFileSync(args.dict, 'utf8'));
  const candidates = JSON.parse(readFileSync(args.candidates, 'utf8'));
  const appVersion = args.appVersion || dict?.meta?.appVersion || '';
  const styleGuide = existsSync(STYLE_GUIDE_PATH) ? readFileSync(STYLE_GUIDE_PATH, 'utf8') : '';

  const diff = diffCandidates(dict, candidates, {
    includeAttrs: true,
    maxItems: args.maxItems,
  });
  console.log(
    `[translate] pending=${diff.items.length} (total missing=${diff.totalPending}) directAttrAdds=${diff.directAdds.length}`,
  );

  const summary = {
    appVersion,
    model,
    generatedAt: new Date().toISOString(),
    pending: diff.items.length,
    added: 0,
    directAdded: 0,
    proofreadChanged: 0,
    skipped: 0,
    failedBatches: 0,
    batches: 0,
    proofreadBatches: 0,
  };

  const translations = new Map();
  const skipped = new Map();
  const batches = chunk(diff.items, args.batchSize);

  for (let b = 0; b < batches.length; b++) {
    const batch = batches[b];
    summary.batches++;
    const userPayload = JSON.stringify({
      appVersion,
      items: batch.map((item) => ({
        id: item.id,
        source: item.source,
        targets: item.targets,
        context: item.context,
      })),
    });
    let content;
    try {
      content = await requestCompletion({
        baseUrl,
        apiKey,
        model,
        messages: [
          { role: 'system', content: `${SYSTEM_PROMPT_BASE}\n\n${styleGuide}` },
          { role: 'user', content: userPayload },
        ],
        log: (line) => console.log(`[translate] ${line}`),
      });
    } catch (error) {
      summary.failedBatches++;
      console.warn(
        `[translate] batch ${b + 1}/${batches.length} generation failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      continue;
    }

    const parsed = parseItems(content);
    if (!parsed) {
      summary.failedBatches++;
      console.warn(`[translate] batch ${b + 1}/${batches.length} returned invalid JSON; skipped`);
      continue;
    }

    const drafts = [];
    for (const item of batch) {
      const result = parsed.get(item.id);
      if (!result) {
        skipped.set(item.source, 'missing from LLM response');
        continue;
      }
      if (result.skip === true || typeof result.translation !== 'string' || !result.translation.trim()) {
        skipped.set(item.source, String(result.reason ?? 'skipped by LLM'));
        continue;
      }
      drafts.push({
        ...item,
        draft: result.translation.trim(),
        reason: typeof result.reason === 'string' ? result.reason : '',
      });
    }

    if (drafts.length === 0) continue;

    if (args.noProofread) {
      for (const draft of drafts) translations.set(draft.source, draft.draft);
      continue;
    }

    summary.proofreadBatches++;
    const proofPayload = JSON.stringify({
      appVersion,
      items: drafts.map((item) => ({
        id: item.id,
        source: item.source,
        draft: item.draft,
        targets: item.targets,
        context: item.context,
      })),
    });

    let proofContent = null;
    try {
      proofContent = await requestCompletion({
        baseUrl,
        apiKey,
        model,
        messages: [
          { role: 'system', content: `${PROOFREAD_PROMPT_BASE}\n\n${styleGuide}` },
          { role: 'user', content: proofPayload },
        ],
        log: (line) => console.log(`[translate] proofread ${line}`),
      });
    } catch (error) {
      console.warn(
        `[translate] batch ${b + 1}/${batches.length} proofread failed; keeping drafts: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    const proofParsed = proofContent ? parseItems(proofContent) : null;
    for (const draft of drafts) {
      const original = draft.draft;
      let final = original;
      const proof = proofParsed?.get(draft.id);
      if (proof) {
        if (proof.skip === true) {
          skipped.set(draft.source, String(proof.issues ?? 'skipped by proofreader'));
          continue;
        }
        if (typeof proof.final === 'string' && proof.final.trim()) {
          final = proof.final.trim();
          if (final !== original) {
            summary.proofreadChanged++;
            console.log(
              `[translate] proofread changed: ${JSON.stringify(draft.source)} => ${JSON.stringify(final)}`,
            );
          }
        }
      }
      translations.set(draft.source, final);
    }
  }

  let added = 0;
  for (const add of diff.directAdds) {
    const attrName = add.target.slice('attrs.'.length);
    dict.attrs = dict.attrs ?? {};
    dict.attrs[attrName] = dict.attrs[attrName] ?? {};
    if (!Object.prototype.hasOwnProperty.call(dict.attrs[attrName], add.source)) {
      dict.attrs[attrName][add.source] = add.translation;
      added++;
      summary.directAdded++;
    }
  }

  for (const item of diff.items) {
    const translation = translations.get(item.source);
    if (!translation) continue;
    const lower = item.source.toLowerCase();
    if (KEEP_AS_IS.has(item.source)) continue;
    if (
      extractPlaceholders(item.source).join('|') !== extractPlaceholders(translation).join('|')
    ) {
      skipped.set(item.source, 'placeholder mismatch after translation');
      continue;
    }
    const missingBrand = BRAND_TOKENS.some((token) => {
      const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(?:^|[^A-Za-z0-9_])${escaped}(?=$|[^A-Za-z0-9_])`);
      return re.test(item.source) && !re.test(translation);
    });
    if (missingBrand) {
      skipped.set(item.source, 'brand/product term missing after translation');
      continue;
    }
    for (const target of item.targets) {
      if (target === 'texts') {
        dict.texts = dict.texts ?? {};
        const existingLower = Object.keys(dict.texts).some((key) => key.toLowerCase() === lower);
        if (!Object.prototype.hasOwnProperty.call(dict.texts, item.source) && !existingLower) {
          dict.texts[item.source] = translation;
          added++;
        }
      } else {
        const attrName = target.slice('attrs.'.length);
        if (!ATTR_NAMES.includes(attrName)) continue;
        dict.attrs = dict.attrs ?? {};
        dict.attrs[attrName] = dict.attrs[attrName] ?? {};
        const existingLower = Object.keys(dict.attrs[attrName]).some(
          (key) => key.toLowerCase() === lower,
        );
        if (
          !Object.prototype.hasOwnProperty.call(dict.attrs[attrName], item.source) &&
          !existingLower
        ) {
          dict.attrs[attrName][item.source] = translation;
          added++;
        }
      }
    }
  }

  summary.added = added;
  summary.skipped = skipped.size;

  const versionChanged = appVersion && dict.meta?.appVersion !== appVersion;
  const changed = added > 0 || versionChanged;
  if (changed && args.merge && !args.dryRun) {
    dict.meta = {
      ...(dict.meta ?? {}),
      appVersion: appVersion || dict.meta?.appVersion,
      updatedAt: new Date().toISOString(),
    };
    dict.meta.counts = computeCounts(dict);
    dict.meta.lastTranslate = {
      appVersion: summary.appVersion,
      updatedAt: summary.generatedAt,
      model: summary.model,
      pending: summary.pending,
      added: summary.added,
      proofreadChanged: summary.proofreadChanged,
      skipped: summary.skipped,
      failedBatches: summary.failedBatches,
      batches: summary.batches,
    };
    writeFileSync(args.dict, JSON.stringify(dict, null, 2) + '\n', 'utf8');
    console.log(`[translate] wrote dictionary: ${args.dict} (+${added})`);
  } else {
    console.log(`[translate] dictionary unchanged (added=${added}, versionChanged=${versionChanged})`);
  }

  try {
    mkdirSync(path.dirname(args.summary), { recursive: true });
    writeFileSync(args.summary, JSON.stringify(summary, null, 2) + '\n', 'utf8');
    console.log(`[translate] summary: ${args.summary}`);
  } catch (error) {
    console.warn(
      `[translate] failed to write summary: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

const isMain =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  main().catch((error) => {
    // 失败不阻塞发布：仅告警，不退出非零状态。
    console.warn(
      `[translate] warning: ${error instanceof Error ? error.message : String(error)}; continuing without LLM updates`,
    );
  });
}
