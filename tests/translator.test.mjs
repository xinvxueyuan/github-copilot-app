import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Window } from 'happy-dom';
import { buildSourceFromText } from '../src/injector.ts';

const translatorSource = readFileSync(new URL('../src/page/translator.ts', import.meta.url), 'utf8');

const baseDict = {
  meta: { locale: 'zh-CN', appVersion: '1.8.0' },
  texts: {
    Settings: '设置',
    'Close dialog': '关闭对话框',
  },
  patterns: [{ pattern: '^(\\d+) sessions?$', replacement: '$1 个会话' }],
  attrs: {
    placeholder: { 'Search...': '搜索…' },
    'aria-label': { 'Close dialog': '关闭对话框', 'New session': '新建会话' },
  },
  attrPatterns: {
    'aria-label': [['^Open (.+)$', '打开 $1']],
  },
  wholeTexts: {
    'Hello world': '你好，世界',
  },
  selectorTexts: {
    '[data-which] span': { 'Which repositories?': '哪些仓库？' },
  },
  skipSelectors: ['[data-skip]'],
};

function createPage(html, dict = baseDict) {
  const window = new Window();
  window.document.body.innerHTML = html;
  const source = buildSourceFromText(translatorSource, dict);
  const raf =
    typeof window.requestAnimationFrame === 'function'
      ? (cb) => window.requestAnimationFrame(cb)
      : (cb) => setTimeout(cb, 0);
  const getComputedStyle =
    typeof window.getComputedStyle === 'function'
      ? window.getComputedStyle.bind(window)
      : () => ({ visibility: 'visible', display: 'block' });
  const fn = new Function(
    'window',
    'document',
    'NodeFilter',
    'MutationObserver',
    'getComputedStyle',
    'requestAnimationFrame',
    'setTimeout',
    'fetch',
    source,
  );
  fn(
    window,
    window.document,
    window.NodeFilter,
    window.MutationObserver,
    getComputedStyle,
    raf,
    setTimeout,
    async () => ({ ok: true, json: async () => ({}) }),
  );
  return { window, document: window.document, api: window.__copilotZh };
}

const wait = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));

test('translates exact text, patterns, attributes, whole texts and selector texts', () => {
  const { document, api } = createPage(`
    <div id="root">
      <p id="exact">  Settings  </p>
      <p id="pattern">3 sessions</p>
      <button id="btn" aria-label="Close dialog">Close dialog</button>
      <input id="search" placeholder="Search...">
      <button id="open" aria-label="Open file">Open file</button>
      <p id="whole">Hello world</p>
      <div data-which><span id="sel">Which repositories?</span></div>
    </div>
  `);
  assert.equal(document.querySelector('#exact').textContent, '  设置  ');
  assert.equal(document.querySelector('#pattern').textContent, '3 个会话');
  assert.equal(document.querySelector('#btn').textContent, '关闭对话框');
  assert.equal(document.querySelector('#btn').getAttribute('aria-label'), '关闭对话框');
  assert.equal(document.querySelector('#search').getAttribute('placeholder'), '搜索…');
  assert.equal(document.querySelector('#open').getAttribute('aria-label'), '打开 file');
  assert.equal(document.querySelector('#whole').textContent, '你好，世界');
  assert.equal(document.querySelector('#sel').textContent, '哪些仓库？');
  assert.equal(api.state().startup, false);
  assert.ok(api.report().stats.translated >= 2);
});

test('skips code blocks, inputs, chat content and custom skip selectors', () => {
  const { document } = createPage(`
    <div>
      <pre id="pre">Settings</pre>
      <code id="code">Settings</code>
      <textarea id="ta">Settings</textarea>
      <div data-testid="chat-message"><span id="chat">Settings</span></div>
      <div data-skip><span id="skip">Settings</span></div>
      <p id="ok">Settings</p>
    </div>
  `);
  assert.equal(document.querySelector('#pre').textContent, 'Settings');
  assert.equal(document.querySelector('#code').textContent, 'Settings');
  assert.equal(document.querySelector('#ta').value, 'Settings');
  assert.equal(document.querySelector('#chat').textContent, 'Settings');
  assert.equal(document.querySelector('#skip').textContent, 'Settings');
  assert.equal(document.querySelector('#ok').textContent, '设置');
});

test('MutationObserver translates incremental nodes and restore/disable work', async () => {
  const { document, api } = createPage('<div id="root"><p id="one">Settings</p></div>');
  assert.equal(document.querySelector('#one').textContent, '设置');

  const added = document.createElement('p');
  added.id = 'added';
  added.textContent = '3 sessions';
  document.querySelector('#root').appendChild(added);
  await wait();
  assert.equal(added.textContent, '3 个会话');

  const button = document.createElement('button');
  button.setAttribute('aria-label', 'New session');
  document.body.appendChild(button);
  await wait();
  assert.equal(button.getAttribute('aria-label'), '新建会话');

  api.disable();
  assert.equal(document.querySelector('#one').textContent, 'Settings');
  const afterDisable = document.createElement('p');
  afterDisable.id = 'after-disable';
  afterDisable.textContent = 'Settings';
  document.body.appendChild(afterDisable);
  await wait();
  assert.equal(afterDisable.textContent, 'Settings');

  api.enable();
  await wait();
  assert.equal(afterDisable.textContent, '设置');
  assert.equal(api.report().stats.translated >= 1, true);
  api.restore();
  assert.equal(document.querySelector('#one').textContent, 'Settings');
});
