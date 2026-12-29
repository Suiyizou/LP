import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

// Minimal DOM/observer harness: setters fire mutations even for identical values,
// so an unconditional translator write reproduces the original infinite loop.
const observers = new Set();
const frames = [];
const listeners = new Map();
let writes = 0;
const changed = () => { writes++; observers.forEach(observer => observer.callback()); };
class Element {
  nodeType = 1;
  children = [];
  attributes = new Map();
  constructor(parentElement = null, ignored = false) { this.parentElement = parentElement; this.ignored = ignored; }
  closest() { return this.ignored ? this : this.parentElement?.closest() || null; }
  getAttribute(name) { return this.attributes.has(name) ? this.attributes.get(name) : null; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); changed(); }
  removeAttribute(name) { this.attributes.delete(name); changed(); }
  append(node) { node.parentElement = this; this.children.push(node); changed(); return node; }
}
class TextNode {
  nodeType = 3;
  constructor(value) { this.value = value; }
  get nodeValue() { return this.value; }
  set nodeValue(value) { this.value = value; changed(); }
}
const root = new Element();
const count = root.append(new TextNode('0'));
const status = root.append(new TextNode('正在计算'));
const attr = root.append(new Element());
for (const name of ['placeholder', 'title', 'aria-label', 'alt']) attr.setAttribute(name, '正在计算');
const ignored = root.append(new Element(null, true));
const ignoredText = ignored.append(new TextNode('正在计算'));
const locale = { value: 'zh-CN' };
const context = vm.createContext({
  Node: { TEXT_NODE: 3, ELEMENT_NODE: 1, DOCUMENT_FRAGMENT_NODE: 11 },
  NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1 },
  currentLocale: locale, getCurrentLocale: () => locale.value,
  requestAnimationFrame: callback => frames.push(callback),
  MutationObserver: class { constructor(callback) { this.callback = callback; } observe() { observers.add(this); } },
  window: { confirm: () => true, alert: () => {}, addEventListener: (name, callback) => listeners.set(name, callback) },
  document: {
    getElementById: () => root,
    createTreeWalker(element) {
      const nodes = [];
      const visit = current => (current.children || []).forEach(child => { nodes.push(child); visit(child); });
      visit(element);
      return { nextNode: () => nodes.shift() || null };
    },
  },
});
for (const file of ['legacyText.js', 'legacyDom.js']) {
  const source = (await fs.readFile(new URL(`../src/i18n/${file}`, import.meta.url), 'utf8'))
    .replace(/^import .+;\r?$/gm, '').replace(/^export /gm, '');
  vm.runInContext(source, context, { filename: file });
}
function flush() {
  let frameCount = 0;
  while (frames.length) {
    assert.ok(++frameCount < 12, 'translation mutations must settle, not queue frames forever');
    frames.shift()();
  }
  return frameCount;
}
function setLocale(value) { locale.value = value; listeners.get('cargo-planner-locale-change')(); flush(); }
context.installLegacyDomI18n(root);
flush();
const initialWrites = writes;
listeners.get('cargo-planner-locale-change')();
assert.equal(flush(), 1);
assert.equal(writes, initialWrites, 'an unchanged Chinese pass must perform no DOM writes');

count.nodeValue = '1';
status.nodeValue = '本机计算';
for (const name of ['placeholder', 'title', 'aria-label', 'alt']) attr.setAttribute(name, '本机计算');
flush();
assert.equal(count.nodeValue, '1', 'reactive 0 -> 1 is not restored to cached 0');
assert.equal(status.nodeValue, '本机计算', 'completed status is not restored to calculating');
assert.equal(attr.getAttribute('title'), '本机计算');
setLocale('en-US');
assert.equal(count.nodeValue, '1');
assert.equal(status.nodeValue, 'Local Calculation');
assert.equal(ignoredText.nodeValue, '正在计算', 'ignored elements are untouched');
for (const name of ['placeholder', 'title', 'aria-label', 'alt']) assert.equal(attr.getAttribute(name), 'Local Calculation');
setLocale('zh-CN');
assert.equal(status.nodeValue, '本机计算', 'restore the latest Chinese source, not the first one');
assert.equal(attr.getAttribute('title'), '本机计算');

setLocale('en-US');
count.nodeValue = '2';
status.nodeValue = '暂无计算结果';
attr.setAttribute('title', '暂无计算结果');
flush();
assert.equal(count.nodeValue, '2', 'English numeric updates are not replaced by cached values');
assert.equal(status.nodeValue, 'No calculation result');
assert.equal(attr.getAttribute('title'), 'No calculation result');
setLocale('zh-CN');
assert.equal(count.nodeValue, '2');
assert.equal(status.nodeValue, '暂无计算结果');
assert.equal(attr.getAttribute('title'), '暂无计算结果');

setLocale('en-US');
status.nodeValue = 'Application-owned English';
attr.setAttribute('title', 'Application-owned title');
// A framework update immediately before switching language must win, even when
// the observer has not processed the application mutation yet.
setLocale('zh-CN');
assert.equal(status.nodeValue, 'Application-owned English');
assert.equal(attr.getAttribute('title'), 'Application-owned title');
setLocale('en-US');
status.nodeValue = '';
attr.removeAttribute('title');
attr.setAttribute('placeholder', '');
flush();
setLocale('zh-CN');
assert.equal(status.nodeValue, '');
assert.equal(attr.getAttribute('title'), null);
assert.equal(attr.getAttribute('placeholder'), '');
const beforeIdlePass = writes;
listeners.get('cargo-planner-locale-change')();
assert.equal(flush(), 1);
assert.equal(writes, beforeIdlePass);
console.log('Legacy DOM i18n dynamic counts/status, locale round-trip, attributes and observer stability checks passed.');
