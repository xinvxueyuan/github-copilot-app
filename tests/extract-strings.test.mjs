import test from 'node:test';
import assert from 'node:assert/strict';
import { brotliCompressSync } from 'node:zlib';
import {
  extractCandidates,
  extractBundlesFromBuffer,
  isLikelyUiText,
  looksLikeNoise,
} from '../scripts/extract-strings.mjs';

function bundleBuffer(name, source) {
  return Buffer.concat([
    Buffer.from([0x00, 0x01, 0x7f, 0x45]),
    Buffer.from(name, 'utf8'),
    brotliCompressSync(Buffer.from(source, 'utf8')),
  ]);
}

test('extracts UI literals from brotli-compressed chunk and filters noise', () => {
  const js = `
    const title = "Settings";
    const retry = "Try again.";
    const session = "Open session";
    const css = "px-4 flex";
    const ident = "some_identifier";
    const url = "https://example.com/app.js";
    const pct = "Unexpected %c. Expected ASCII whitespace instead";
    const icon = "LayoutDashboard";
    const key = "ArrowUp";
    function render() { return <div placeholder="Search repositories..." aria-label="Close dialog">Open session</div>; }
    const label = "Close dialog";
  `;
  const compressed = bundleBuffer('/assets/app-abc123.js', js);
  const buffer = Buffer.concat([Buffer.from('prefix-data-'), compressed, Buffer.from('trailing')]);

  const bundles = extractBundlesFromBuffer(buffer);
  assert.equal(bundles.length, 1);
  assert.equal(bundles[0].name, '/assets/app-abc123.js');
  assert.ok(bundles[0].text.includes('Settings'));

  const result = extractCandidates(buffer, { includeAttrs: true });
  assert.equal(result.bundleCount, 1);
  const texts = new Set(result.strings.map((entry) => entry.text));
  assert.ok(texts.has('Settings'));
  assert.ok(texts.has('Try again.'));
  assert.ok(texts.has('Open session'));
  for (const noise of [
    'px-4 flex',
    'some_identifier',
    'https://example.com/app.js',
    'Unexpected %c. Expected ASCII whitespace instead',
    'LayoutDashboard',
    'ArrowUp',
  ]) {
    assert.ok(!texts.has(noise), `expected noise to be filtered: ${noise}`);
  }
  const settings = result.strings.find((entry) => entry.text === 'Settings');
  assert.equal(settings.count, 1);
  assert.ok(settings.bundles.includes('/assets/app-abc123.js'));
  assert.ok(settings.context.includes('title'));

  const attrNames = new Set(result.attrs.map((entry) => entry.name));
  assert.ok(attrNames.has('placeholder'));
  assert.ok(attrNames.has('aria-label'));
  assert.ok(result.attrs.some((a) => a.name === 'placeholder' && a.text.includes('Search repositories')));
  assert.ok(result.attrs.some((a) => a.name === 'aria-label' && a.text === 'Close dialog'));
});

test('skips vendor, emoji and grammar bundles', () => {
  const emoji = bundleBuffer('/assets/gemoji-abc.js', 'var e=[{emoji:`x`,names:[`smile`]}]; const x = "Settings";');
  const grammar = bundleBuffer(
    '/assets/cpp-abc.js',
    'const g = Object.freeze(JSON.parse(`{"displayName":"C++","patterns":[],"scopeName":"source.cpp"}`)); const y = "Settings";',
  );
  const vendor = bundleBuffer('/assets/vendor-d3-scale-abc.js', 'export const x = "Settings";');
  const buffer = Buffer.concat([emoji, grammar, vendor]);
  const result = extractCandidates(buffer);
  assert.equal(result.bundleCount, 3);
  assert.equal(result.vendorBundles, 3);
  assert.equal(result.count, 0);
});

test('noise heuristic sanity', () => {
  assert.equal(isLikelyUiText('px-4 flex'), false);
  assert.equal(looksLikeNoise('https://example.com'), true);
  assert.equal(looksLikeNoise('Search...'), false);
  assert.equal(isLikelyUiText('Settings'), true);
  assert.equal(isLikelyUiText('Try again.'), true);
  assert.equal(isLikelyUiText('shrink-0 text-muted'), false);
  assert.equal(isLikelyUiText('this is a lowercase sentence.'), true);
});
