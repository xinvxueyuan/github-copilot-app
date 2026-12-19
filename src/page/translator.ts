type PatternRule = {
  pattern: string;
  replacement: string;
  flags?: string;
};

type Dictionary = {
  texts?: Record<string, string>;
  patterns?: PatternRule[];
  attrs?: Record<string, Record<string, string>>;
  attrPatterns?: Record<string, Array<[string, string]>>;
  selectorTexts?: Record<string, Record<string, string>>;
  wholeTexts?: Record<string, string>;
  skipSelectors?: string[];
};

type CopilotZhApi = {
  version: string;
  build: string;
  state: () => Record<string, unknown>;
  apply: () => void;
  report: (rootArg?: Element | string) => Record<string, unknown>;
  restore: () => void;
  disable: () => void;
  enable: () => void;
  translate: (text: string) => string | null;
};

type ZhWindow = Window & {
  __COPILOT_ZH_DICT__?: Dictionary;
  __COPILOT_ZH_BUILD__?: string;
  __copilotZh?: CopilotZhApi;
};

(() => {
  const w = window as ZhWindow;
  const VERSION = '1.0.0';
  const BUILD = w.__COPILOT_ZH_BUILD__ ?? 'dev';

  if (w.__copilotZh?.build === BUILD) return;
  if (w.__copilotZh) {
    try {
      w.__copilotZh.disable?.();
    } catch {
      try {
        w.__copilotZh.restore?.();
      } catch {
        // ignore
      }
    }
  }

  const dict = w.__COPILOT_ZH_DICT__;
  if (!dict) return;

  const texts: Record<string, string> = dict.texts ?? {};
  const patterns: PatternRule[] = dict.patterns ?? [];
  const attrs: Record<string, Record<string, string>> = dict.attrs ?? {};
  const attrPatterns: Record<string, Array<[string, string]>> = dict.attrPatterns ?? {};
  const selectorTexts: Record<string, Record<string, string>> = dict.selectorTexts ?? {};
  const wholeTexts: Record<string, string> = dict.wholeTexts ?? {};

  const GUARD_ID = 'copilot-zh-guard';
  const OVERLAY_ID = 'copilot-zh-loading';
  const initialReadyState = document.readyState;
  let startup = initialReadyState === 'loading';
  let revealed = !startup;
  let revealScheduled = false;
  let guardInstalls = 0;
  let prewarmed = false;

  const raf = (cb: () => void): void => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => cb());
    } else {
      setTimeout(cb, 0);
    }
  };

  const installGuard = (): void => {
    guardInstalls++;
    let style = document.getElementById(GUARD_ID) as HTMLStyleElement | null;
    if (!style) {
      style = document.createElement('style');
      style.id = GUARD_ID;
      style.textContent = [
        '#root { visibility: hidden !important; }',
        '#startup-loader { display: none !important; }',
      ].join('\n');
      (document.head ?? document.documentElement).appendChild(style);
    }

    if (!document.getElementById(OVERLAY_ID)) {
      const overlay = document.createElement('div');
      overlay.id = OVERLAY_ID;
      overlay.setAttribute('aria-live', 'polite');
      overlay.textContent = '正在载入中文界面…';
      overlay.style.cssText = [
        'position:fixed',
        'inset:0',
        'z-index:2147483647',
        'display:flex',
        'align-items:center',
        'justify-content:center',
        'background:#0d1117',
        'color:#c9d1d9',
        'font:14px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif',
        'letter-spacing:0.02em',
        'user-select:none',
      ].join(';');
      (document.body ?? document.documentElement).appendChild(overlay);
    }

    setTimeout(() => {
      if (startup) reveal();
    }, 6000);
  };

  function prewarm(): void {
    if (prewarmed) return;
    prewarmed = true;
    const meta = document.querySelector('meta[name="copilot-router-preload"]');
    const paths = (meta?.getAttribute('content') ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 400);
    if (paths.length === 0) return;

    const run = async (): Promise<void> => {
      for (const path of paths) {
        try {
          await fetch(path, { cache: 'force-cache' });
        } catch {
          // best-effort
        }
      }
    };

    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: unknown) => void })
      .requestIdleCallback;
    if (typeof idle === 'function') idle(run, { timeout: 3000 });
    else setTimeout(run, 1500);
  }

  function reveal(): void {
    if (revealed) return;
    revealed = true;
    startup = false;
    document.getElementById(GUARD_ID)?.remove();
    document.getElementById(OVERLAY_ID)?.remove();
    prewarm();
  }

  const maybeReveal = (): void => {
    if (!startup || revealed || revealScheduled) return;
    const root = document.querySelector('#root');
    if (!root || root.children.length === 0) return;
    revealScheduled = true;
    raf(() => {
      raf(() => {
        revealScheduled = false;
        if (startup && root.children.length > 0) reveal();
      });
    });
  };

  if (startup) {
    installGuard();
    const guardOnReady = (): void => {
      if (startup) installGuard();
    };
    document.addEventListener('readystatechange', guardOnReady);
    document.addEventListener('DOMContentLoaded', guardOnReady, { once: true });
  }

  const DEFAULT_SKIP = [
    'pre',
    'code',
    'kbd',
    'samp',
    'textarea',
    'input',
    'select',
    'script',
    'style',
    'noscript',
    'template',
    'svg',
    '[contenteditable="true"]',
    '[contenteditable=""]',
    '[contenteditable="plaintext-only"]',
    '[role="textbox"]',
    '[data-testid*="message-content"]',
    '[data-testid*="markdown"]',
    '[data-testid*="chat-message"]',
    '[data-testid*="user-message"]',
    '[data-testid*="assistant-message"]',
    '.markdown-body',
    '.cm-editor',
    '.xterm',
    '.monaco-editor',
  ];
  const extraSkip = Array.isArray(dict.skipSelectors)
    ? dict.skipSelectors.filter((item) => typeof item === 'string' && item.trim().length > 0)
    : [];
  const SKIP = [...DEFAULT_SKIP, ...extraSkip].join(',');
  const ATTRS = ['placeholder', 'aria-label', 'title', 'alt', 'data-tooltip-content'];
  const ATTRS_SELECTOR = ATTRS.map((name) => `[${name}]`).join(',');

  const originals: Array<{ node: Text; value: string }> = [];
  const attrOriginals: Array<{ el: Element; name: string; value: string }> = [];
  const wholeOriginals: Array<{ el: Element; html: string }> = [];
  const attrOriginalMap = new WeakMap<Element, Map<string, string>>();
  const wholeOriginalMap = new WeakMap<Element, string>();
  let seen = new WeakSet<Node>();
  let translatedCount = 0;
  let enabled = true;
  let observer: MutationObserver | undefined;

  const compiledPatterns: Array<{ re: RegExp; replacement: string }> = [];
  for (const rule of patterns) {
    if (!rule || typeof rule.pattern !== 'string' || typeof rule.replacement !== 'string') continue;
    try {
      compiledPatterns.push({
        re: new RegExp(rule.pattern, rule.flags ?? ''),
        replacement: normalizeReplacement(rule.replacement),
      });
    } catch {
      // ignore a bad rule; validate-dict reports it
    }
  }

  function normalizeReplacement(replacement: string): string {
    return replacement.replace(/\{\{(\d+)\}\}/g, (match, index: string) => {
      return '$' + index;
    });
  }

  const compiledAttrPatterns: Record<string, Array<{ re: RegExp; replacement: string }>> = {};
  for (const [name, rules] of Object.entries(attrPatterns)) {
    const list: Array<{ re: RegExp; replacement: string }> = [];
    for (const rule of rules ?? []) {
      try {
        const pattern = Array.isArray(rule) ? rule[0] : '';
        const replacement = Array.isArray(rule) ? rule[1] : '';
        if (typeof pattern !== 'string' || typeof replacement !== 'string') continue;
        list.push({
          re: new RegExp(pattern),
          replacement: normalizeReplacement(replacement),
        });
      } catch {
        // ignore a bad rule
      }
    }
    compiledAttrPatterns[name] = list;
  }

  const textCache = new Map<string, string | null>();
  const attrCache: Record<string, Map<string, string | null>> = {};

  const isSkipped = (el: Element | null): boolean => {
    if (!el) return true;
    try {
      if (el.closest(SKIP)) return true;
    } catch {
      try {
        if (el.closest(DEFAULT_SKIP.join(','))) return true;
      } catch {
        // ignore
      }
    }
    const tag = el.tagName.toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'option';
  };

  const stripSimplePlaceholders = (text: string): string =>
    text.replace(/\{\{[^{}]*\}\}|\{[^{}\s]+\}/g, '');

  const looksLikeCode = (text: string): boolean => {
    if (text.length > 800) return true;
    if (/^https?:\/\//i.test(text)) return true;
    if (/^(?:\.{1,2}\/|~\/|[A-Za-z]:\\)/.test(text)) return true;
    if (/^[\w./\\:-]+$/.test(text) && /[\\/]/.test(text)) return true;
    if (/^[\w.-]+\.(?:js|css|png|jpe?g|gif|svg|json|woff2?|ttf|wasm|map|html?|tsx?|md|txt|exe|dll)$/i.test(text)) {
      return true;
    }
    const cleaned = stripSimplePlaceholders(text);
    if (/=>|\bfunction\b|\breturn\b|console\.|window\.|document\./i.test(cleaned)) return true;
    if (/[{}]/.test(cleaned)) return true;
    if (/;\s*(?:const|let|var|return|function|import|export|new)\b/.test(cleaned)) return true;
    return false;
  };

  const translate = (text: string): string | null => {
    if (textCache.has(text)) return textCache.get(text) ?? null;
    let result: string | null = null;
    if (Object.prototype.hasOwnProperty.call(texts, text)) {
      result = texts[text];
    } else {
      for (const rule of compiledPatterns) {
        try {
          rule.re.lastIndex = 0;
          if (!rule.re.test(text)) continue;
          rule.re.lastIndex = 0;
          result = text.replace(rule.re, rule.replacement);
          break;
        } catch {
          // ignore a bad rule
        }
      }
    }
    if (!result || result === text) result = null;
    textCache.set(text, result);
    return result;
  };

  const translateAttr = (name: string, value: string): string | null => {
    let cache = attrCache[name];
    if (!cache) {
      cache = new Map<string, string | null>();
      attrCache[name] = cache;
    }
    if (cache.has(value)) return cache.get(value) ?? null;

    let result: string | null = null;
    const map = attrs[name];
    if (map && Object.prototype.hasOwnProperty.call(map, value)) {
      result = map[value];
    } else {
      for (const rule of compiledAttrPatterns[name] ?? []) {
        try {
          rule.re.lastIndex = 0;
          if (!rule.re.test(value)) continue;
          rule.re.lastIndex = 0;
          result = value.replace(rule.re, rule.replacement);
          break;
        } catch {
          // ignore a bad rule
        }
      }
    }
    if (!result || result === value) result = null;
    cache.set(value, result);
    return result;
  };

  const applyTextNode = (node: Text): void => {
    const parent = node.parentElement;
    if (!parent || isSkipped(parent)) return;

    const raw = node.nodeValue ?? '';
    const match = raw.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (!match) return;
    const core = match[2];
    if (!core || core.length < 2 || core.length > 800) return;
    if (!/[A-Za-z]/.test(core)) return;
    if (/[\u3400-\u9fff]/.test(core)) return;
    if (looksLikeCode(core)) return;

    const translated = translate(core);
    if (!translated || translated === core) return;

    if (!seen.has(node)) {
      originals.push({ node, value: raw });
      seen.add(node);
      translatedCount++;
    }
    node.nodeValue = match[1] + translated + match[3];
  };

  const applyAttrValue = (el: Element, name: string, value: string, translated: string): void => {
    let originalMap = attrOriginalMap.get(el);
    if (!originalMap) {
      originalMap = new Map<string, string>();
      attrOriginalMap.set(el, originalMap);
    }
    if (!originalMap.has(name)) {
      originalMap.set(name, value);
      attrOriginals.push({ el, name, value });
    }
    el.setAttribute(name, translated);
  };

  const applyAttrs = (el: Element): void => {
    for (const name of ATTRS) {
      const value = el.getAttribute(name);
      if (!value || value.length < 2 || value.length > 300) continue;
      if (/[\u3400-\u9fff]/.test(value)) continue;
      if (looksLikeCode(value)) continue;
      const translated = translateAttr(name, value);
      if (!translated || translated === value) continue;
      applyAttrValue(el, name, value, translated);
    }
  };

  const saveWholeOriginal = (el: Element): void => {
    if (!wholeOriginalMap.has(el)) {
      const html = el.innerHTML;
      wholeOriginalMap.set(el, html);
      wholeOriginals.push({ el, html });
    }
  };

  const applySelectorTexts = (): void => {
    for (const [selector, map] of Object.entries(selectorTexts)) {
      let elements: Element[] = [];
      try {
        elements = Array.from(document.querySelectorAll(selector));
      } catch {
        continue;
      }
      for (const el of elements) {
        if (el.hasAttribute('data-copilot-zh-whole')) continue;
        const source = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
        const translated = map[source];
        if (!translated || translated === source) continue;
        saveWholeOriginal(el);
        el.textContent = translated;
        el.setAttribute('data-copilot-zh-whole', '1');
      }
    }
  };

  const applyWholeTexts = (): void => {
    if (Object.keys(wholeTexts).length === 0) return;
    for (const el of Array.from(document.querySelectorAll('p,li,dd,dt,h1,h2,h3,h4,div'))) {
      if (el.hasAttribute('data-copilot-zh-whole')) continue;
      if (isSkipped(el)) continue;
      const inner = (el as HTMLElement).innerText;
      const source = (inner || el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!source || source.length > 800) continue;
      const translated = wholeTexts[source];
      if (!translated || translated === source) continue;
      saveWholeOriginal(el);
      el.textContent = translated;
      el.setAttribute('data-copilot-zh-whole', '1');
    }
  };

  const apply = (): void => {
    if (!enabled || !document.body) return;
    // Run whole-sentence replacements first so mixed text (e.g. onboarding
    // headlines with inline links) is translated as one unit.
    applyWholeTexts();
    applySelectorTexts();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) applyTextNode(node as Text);
    for (const el of Array.from(document.body.querySelectorAll(ATTRS_SELECTOR))) {
      applyAttrs(el);
    }
    maybeReveal();
    if (!startup) prewarm();
  };

  const handleMutations = (_records: MutationRecord[]): void => {
    if (!enabled) return;
    // MutationObserver callbacks run before paint; translate synchronously
    // so React's English output never gets a frame on screen.
    apply();
  };

  const isVisible = (el: Element): boolean => {
    if (el.getClientRects().length === 0) return false;
    const style = getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none';
  };

  const pathOf = (el: Element): string => {
    const parts: string[] = [];
    let current: Element | null = el;
    for (let i = 0; i < 3 && current; i++) {
      const testId = current.getAttribute('data-testid');
      parts.unshift(
        testId ? `${current.tagName.toLowerCase()}[${testId}]` : current.tagName.toLowerCase(),
      );
      current = current.parentElement;
    }
    return parts.join(' > ');
  };

  const report = (rootArg?: Element | string): Record<string, unknown> => {
    const runtime: Array<Record<string, unknown>> = [];
    const runtimeAttrs: Array<Record<string, unknown>> = [];
    const unique = new Set<string>();
    const uniqueAttrs = new Set<string>();
    let textNodes = 0;
    let skipped = 0;

    const root = (
      typeof rootArg === 'string' ? document.querySelector(rootArg) : (rootArg ?? document.body)
    ) as Element | null;
    if (!root) {
      return {
        version: VERSION,
        build: BUILD,
        generatedAt: new Date().toISOString(),
        stats: { textNodes: 0, translated: translatedCount, skipped: 0, untranslated: 0, untranslatedAttrs: 0 },
        runtime,
        runtimeAttrs,
      };
    }

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      textNodes++;
      const parent = (node as Text).parentElement;
      if (!parent || isSkipped(parent)) {
        skipped++;
        continue;
      }
      const raw = node.nodeValue ?? '';
      const core = raw.replace(/^\s+|\s+$/g, '');
      if (!core || core.length < 2 || core.length > 800) continue;
      if (!/[A-Za-z]/.test(core)) continue;
      if (/[\u3400-\u9fff]/.test(core)) continue;
      if (looksLikeCode(core)) continue;
      if (translate(core)) continue;
      if (unique.has(core)) continue;
      unique.add(core);
      runtime.push({ text: core, tag: parent.tagName.toLowerCase(), path: pathOf(parent) });
      if (runtime.length >= 200) break;
    }

    for (const el of Array.from(root.querySelectorAll(ATTRS_SELECTOR))) {
      if (!isVisible(el)) continue;
      for (const name of ATTRS) {
        const value = el.getAttribute(name);
        if (!value || value.length < 2 || value.length > 300) continue;
        if (/[\u3400-\u9fff]/.test(value)) continue;
        if (looksLikeCode(value)) continue;
        if (translateAttr(name, value)) continue;
        const key = `${name}\u0000${value}`;
        if (uniqueAttrs.has(key)) continue;
        uniqueAttrs.add(key);
        runtimeAttrs.push({
          name,
          text: value,
          tag: el.tagName.toLowerCase(),
          path: pathOf(el),
        });
        if (runtimeAttrs.length >= 200) break;
      }
      if (runtimeAttrs.length >= 200) break;
    }

    return {
      version: VERSION,
      build: BUILD,
      generatedAt: new Date().toISOString(),
      stats: {
        textNodes,
        translated: translatedCount,
        skipped,
        untranslated: runtime.length,
        untranslatedAttrs: runtimeAttrs.length,
      },
      runtime,
      runtimeAttrs,
    };
  };

  const restore = (): void => {
    for (const item of originals) item.node.nodeValue = item.value;
    for (const item of attrOriginals) item.el.setAttribute(item.name, item.value);
    for (const item of wholeOriginals) {
      item.el.innerHTML = item.html;
      item.el.removeAttribute('data-copilot-zh-whole');
    }
    originals.length = 0;
    attrOriginals.length = 0;
    wholeOriginals.length = 0;
    seen = new WeakSet<Node>();
    translatedCount = 0;
  };

  const disable = (): void => {
    enabled = false;
    observer?.disconnect();
    restore();
  };

  const enable = (): void => {
    if (enabled) return;
    enabled = true;
    if (!document.body) return;
    observer?.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ATTRS,
    });
    apply();
  };

  w.__copilotZh = {
    version: VERSION,
    build: BUILD,
    state: () => ({ initialReadyState, startup, revealed, guardInstalls }),
    apply,
    report,
    restore,
    disable,
    enable,
    translate,
  };

  const startObserver = (): void => {
    if (!document.body || observer) return;
    observer = new MutationObserver(handleMutations);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ATTRS,
    });
    apply();
  };

  if (document.body) {
    startObserver();
  } else {
    document.addEventListener('DOMContentLoaded', startObserver, { once: true });
  }
})();
