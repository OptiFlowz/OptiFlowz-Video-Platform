const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const React = require('react');
const { JSDOM } = require('jsdom');

test('a downward select stays below its trigger and focuses options without scrolling the popup', async t => {
  const dom = new JSDOM('<div id="popup" style="overflow-y: auto"><div id="root"></div></div>', { pretendToBeVisual: true });
  const names = ['window', 'document', 'HTMLElement', 'ResizeObserver', 'IS_REACT_ACT_ENVIRONMENT'];
  const previous = new Map(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true,
    ResizeObserver: class { observe() {} disconnect() {} },
  });
  const { act } = React, { createRoot } = require('react-dom/client');
  const root = createRoot(document.getElementById('root'));
  t.after(async () => {
    await act(async () => root.unmount());
    dom.window.close();
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  });
  const compiled = ts.transpileModule(fs.readFileSync('app/components/customSelect/customSelect.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', compiled)(id => id === '~/constants' ? { CheckSVG: React.createElement('svg') } : require(id), loaded, loaded.exports);
  const Select = loaded.exports.default;
  const selected = [];
  await act(async () => root.render(React.createElement(Select, {
    ariaLabel: 'Question type', value: 'matching', placement: 'bottom',
    options: [{ value: 'single', label: 'Single choice' }, { value: 'multiple', label: 'Multiple choice' }, { value: 'matching', label: 'Matching' }],
    onChange: value => selected.push(value),
  })));
  const popup = document.getElementById('popup'), select = document.querySelector('.customSelect');
  popup.getBoundingClientRect = () => ({ top: 0, left: 0 });
  popup.scrollTop = 90;
  select.getBoundingClientRect = () => ({ top: 400, bottom: 440, left: 20, right: 240 });
  assert.equal(document.querySelector('.customSelectMenu'), null, 'closed select does not mount menu DOM');
  const focusCalls = [];
  const nativeFocus = dom.window.HTMLElement.prototype.focus;
  dom.window.HTMLElement.prototype.focus = function(settings) {
    if (this.getAttribute('role') === 'option') focusCalls.push(settings);
    return nativeFocus.call(this, settings);
  };
  const nativeClientHeight = Object.getOwnPropertyDescriptor(dom.window.HTMLElement.prototype, 'clientHeight');
  Object.defineProperty(dom.window.HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get() {
      if (this.id === 'popup') return 560;
      if (this.getAttribute('role') === 'listbox') return 80;
      return nativeClientHeight?.get ? nativeClientHeight.get.call(this) : 0;
    },
  });
  Object.defineProperty(dom.window.HTMLElement.prototype, 'offsetTop', {
    configurable: true,
    get() {
      return this.dataset?.optionIndex != null ? Number(this.dataset.optionIndex) * 40 : 0;
    },
  });
  Object.defineProperty(dom.window.HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get() {
      return this.dataset?.optionIndex != null ? 40 : 0;
    },
  });
  await act(async () => document.querySelector('.customSelectTrigger').click());
  const scroller = document.querySelector('[role="listbox"]');
  const options = [...document.querySelectorAll('[role="option"]')];
  assert.equal(document.querySelector('.customSelectMenu').classList.contains('opensUpward'), false);
  assert.equal(scroller.style.maxHeight, '108px');
  assert.equal(document.activeElement, options[2]);
  assert.deepEqual(focusCalls, [{ preventScroll: true }]);
  assert.equal(scroller.scrollTop, 40);
  assert.equal(popup.scrollTop, 90);
  await act(async () => options[2].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })));
  assert.equal(document.activeElement, options[1]);
  assert.equal(popup.scrollTop, 90);
  const press = key => act(async () => document.activeElement.dispatchEvent(
    new window.KeyboardEvent('keydown', { key, bubbles: true }),
  ));
  await press('M');
  assert.equal(document.activeElement, options[2], 'typing in a regular dropdown focuses the next matching label');
  await press('m');
  assert.equal(document.activeElement, options[1], 'repeating the letter cycles through matches');
  assert.deepEqual(selected, [], 'moving focus leaves the selection pending');
  await press('Enter');
  assert.deepEqual(selected, ['multiple']);
  assert.equal(document.querySelector('.customSelectTrigger').getAttribute('aria-expanded'), 'false');
  assert.equal(document.querySelector('.customSelectMenu'), null, 'closing unmounts menu DOM');

  await act(async () => root.render(React.createElement(Select, {
    ariaLabel: 'Captions', value: 'ja', onChange: () => {},
    options: [
      { value: 'en', label: 'English', completionLabel: 'Complete' },
      { value: 'ja', label: 'Japanese', completionLabel: null },
    ],
  })));
  await act(async () => document.querySelector('.customSelectTrigger').click());
  const [ready, draft] = document.querySelectorAll('[role="option"]');
  assert.ok(ready.querySelector(':scope > :last-child[aria-label="Complete"] svg'));
  assert.equal(draft.getAttribute('aria-selected'), 'true');
  assert.equal(draft.querySelector('svg'), null);
  await act(async () => document.querySelector('.customSelectTrigger').click());

  const categoryProps = {
    ariaLabel: 'Question category', value: '',
    options: [
      { value: '', label: 'Select', disabled: true, hidden: true },
      { value: 'used', label: 'Already used category', disabled: true },
      { value: 'first', label: 'First category' },
      { value: 'second', label: 'Second category' },
    ],
    onChange: value => selected.push(value),
  };
  await act(async () => root.render(React.createElement(Select, categoryProps)));
  assert.equal(document.querySelector('.customSelectValue').textContent, 'Select', 'the empty field retains its prompt');
  await act(async () => document.querySelector('.customSelectTrigger').click());
  const categoryOptions = [...document.querySelectorAll('[role="option"]')];
  assert.deepEqual(categoryOptions.map(option => option.textContent), ['Already used category', 'First category', 'Second category']);
  assert.equal(categoryOptions[0].disabled, true, 'unavailable categories remain visible and disabled');
  assert.equal(document.activeElement, categoryOptions[1], 'opening skips the hidden placeholder and disabled category');
  await act(async () => categoryOptions[1].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })));
  assert.equal(document.activeElement, categoryOptions[2], 'keyboard navigation wraps among visible enabled options');
  await act(async () => categoryOptions[2].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
  assert.equal(selected.at(-1), 'second');
  await act(async () => root.render(React.createElement(Select, { ...categoryProps, value: 'second' })));
  assert.equal(document.querySelector('.customSelectValue').textContent, 'Second category');
});
