import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateDict, extractPlaceholders } from '../scripts/validate-dict.mjs';
import { mergeDictionaries } from '../src/dict-merge.ts';

const baseMeta = {
  locale: 'zh-CN',
  appVersion: '1.8.0',
  updatedAt: '2026-12-16T00:00:00.000Z',
  source: 'test',
  seeds: [
    {
      project: 'example/seed',
      url: 'https://github.com/example/seed',
      license: 'MIT',
      commit: '0123456789abcdef',
    },
  ],
};

const validDict = () => ({
  meta: baseMeta,
  texts: {
    Settings: '设置',
    'Try again.': '重试。',
    'Pull requests': '拉取请求',
  },
  patterns: [{ pattern: '^(\\d+) sessions?$', replacement: '$1 个会话' }],
  attrs: {
    placeholder: { 'Search...': '搜索…' },
    'aria-label': { 'Close dialog': '关闭对话框' },
  },
  attrPatterns: {
    'aria-label': [['^Open (.+)$', '打开 $1']],
  },
  wholeTexts: {},
  selectorTexts: {},
  skipSelectors: ['pre', 'code', '.cm-editor'],
});

test('valid minimal dictionary passes', () => {
  const result = validateDict(validDict());
  assert.equal(result.ok, true, result.errors.join('\n'));
  assert.equal(result.stats.texts, 3);
});

test('invalid structure and empty translation are rejected', () => {
  const dict = validDict();
  dict.texts.Empty = '   ';
  const result = validateDict(dict);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('translation must be a non-empty string')));
});

test('placeholder mismatch is rejected', () => {
  assert.deepEqual(extractPlaceholders('Delete {name} and {0}?'), ['{0}', '{name}']);
  const dict = validDict();
  dict.texts['Delete {0} items'] = '删除 items';
  const result = validateDict(dict);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('placeholder mismatch')));
});

test('case-insensitive duplicate keys are rejected', () => {
  const dict = validDict();
  dict.texts['settings'] = '设置';
  const result = validateDict(dict);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('duplicate key (case-insensitive)')));
});

test('brand and keep-as-is terms are protected', () => {
  const dict = validDict();
  dict.texts.MCP = '协议';
  dict.texts['Open GitHub Copilot settings'] = '打开 GitHub 副驾驶设置';
  const result = validateDict(dict);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('keep-as-is/brand term must not be translated')));
  assert.ok(result.errors.some((e) => e.includes('brand/product term "Copilot" missing')));
});

test('untranslated non-brand entry is rejected', () => {
  const dict = validDict();
  dict.texts.Slack = 'Slack'; // keep-as-is allowed
  dict.texts.Dashboard = 'Dashboard';
  const result = validateDict(dict);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('not in keep-as-is list')));
  assert.ok(!result.errors.some((e) => e.includes('texts["Slack"]')));
});

test('invalid regex, out-of-range capture ref and invalid selector are rejected', () => {
  const dict = validDict();
  dict.patterns = [{ pattern: '^(\\d+) sessions', replacement: '$1 $2' }];
  dict.attrPatterns['aria-label'] = [['^Open (', '打开']];
  dict.skipSelectors = ['div[[bad'];
  const result = validateDict(dict);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('references $2')));
  assert.ok(result.errors.some((e) => e.includes('invalid regex')));
  assert.ok(result.errors.some((e) => e.includes('invalid CSS selector')));
});

test('dict-merge reports conflicts and can prefer existing or incoming', () => {
  const existing = validDict();
  const patch = {
    texts: { Settings: '系统设置', 'New session': '新建会话' },
    patterns: [{ pattern: '^(\\d+) sessions?$', replacement: '$1 个聊天' }],
  };
  const keep = mergeDictionaries(existing, patch, { updateMeta: false, prefer: 'existing' });
  assert.equal(keep.dict.texts.Settings, '设置');
  assert.equal(keep.dict.texts['New session'], '新建会话');
  assert.ok(keep.conflicts.some((c) => c.kind === 'texts' && c.key === 'Settings'));
  assert.ok(keep.conflicts.some((c) => c.kind === 'patterns'));

  const incoming = mergeDictionaries(existing, patch, { updateMeta: false, prefer: 'incoming' });
  assert.equal(incoming.dict.texts.Settings, '系统设置');
  assert.equal(incoming.dict.patterns[0].replacement, '$1 个聊天');
});

test('a1935 style patch normalizes flat attrs and {{n}} placeholders', () => {
  const existing = { ...validDict(), texts: {}, patterns: [], attrs: { placeholder: {}, 'aria-label': {} }, attrPatterns: {} };
  const patch = {
    schema: 1,
    locale: 'zh-CN',
    entries: {
      texts: { 'Open session': '打开会话' },
      patterns: [['^Worktree ready, (.+)$', '工作树已就绪，$1', '']],
      attrs: { 'Close sidebar': '关闭侧边栏' },
      attrPatterns: [['^Current checkout, (.+)$', '当前检出，{{1}}', '']],
    },
  };
  const merged = mergeDictionaries(existing, patch, { updateMeta: false });
  assert.equal(merged.dict.texts['Open session'], '打开会话');
  assert.equal(merged.dict.attrs.placeholder['Close sidebar'], '关闭侧边栏');
  assert.equal(merged.dict.attrs['aria-label']['Close sidebar'], '关闭侧边栏');
  assert.deepEqual(merged.dict.attrPatterns['aria-label'][0], [
    '^Current checkout, (.+)$',
    '当前检出，$1',
  ]);
});

test('repository dictionary validates', () => {
  const dict = JSON.parse(readFileSync(new URL('../dict/zh-CN.json', import.meta.url), 'utf8'));
  const result = validateDict(dict);
  assert.equal(result.ok, true, result.errors.slice(0, 20).join('\n'));
});
