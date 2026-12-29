import { currentLocale, getCurrentLocale } from "./index";
import { translateLegacyText } from "./legacyText";

const textSource = new WeakMap();
const attrSource = new WeakMap();
const translatableAttrs = ["placeholder", "title", "aria-label", "alt"];

function shouldSkipNode(node) {
  const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
  return Boolean(element?.closest?.("[data-i18n-ignore], script, style, code, pre"));
}

function nextLegacyValue(value, previous, locale) {
  // Vue may update an existing text/attribute node without replacing it. Only
  // reuse a cached source while the live value is our own last rendered value.
  // This also handles numeric and already-localized application updates.
  const unchanged = previous && value === previous.rendered;
  const source = unchanged ? previous.source : value;
  const rendered = locale === "zh-CN"
    ? (unchanged && previous.translated ? source : value)
    : translateLegacyText(source, locale);
  return { source, rendered, translated: rendered !== source };
}

function translateTextNode(node, locale) {
  if (shouldSkipNode(node)) return;
  const value = node.nodeValue;
  if (!value || !value.trim()) {
    textSource.delete(node);
    return;
  }
  const next = nextLegacyValue(value, textSource.get(node), locale);
  textSource.set(node, next);
  // Avoid re-queuing our MutationObserver when there is no actual change.
  if (next.rendered !== value) node.nodeValue = next.rendered;
}

function translateElementAttrs(element, locale) {
  if (shouldSkipNode(element)) return;
  let sources = attrSource.get(element);
  if (!sources) {
    sources = {};
    attrSource.set(element, sources);
  }
  translatableAttrs.forEach((attr) => {
    const value = element.getAttribute(attr);
    if (!value) {
      delete sources[attr];
      return;
    }
    const next = nextLegacyValue(value, sources[attr], locale);
    sources[attr] = next;
    if (next.rendered !== value) element.setAttribute(attr, next.rendered);
  });
}

function walk(root, locale) {
  if (!root) return;
  if (root.nodeType === Node.TEXT_NODE) {
    translateTextNode(root, locale);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
  if (root.nodeType === Node.ELEMENT_NODE) translateElementAttrs(root, locale);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let node = walker.nextNode();
  while (node) {
    if (node.nodeType === Node.TEXT_NODE) translateTextNode(node, locale);
    else translateElementAttrs(node, locale);
    node = walker.nextNode();
  }
}

function patchDialogs() {
  if (window.__cargoPlannerDialogI18nPatched) return;
  const nativeConfirm = window.confirm.bind(window);
  const nativeAlert = window.alert.bind(window);
  window.confirm = (message) => nativeConfirm(translateLegacyText(message, getCurrentLocale()));
  window.alert = (message) => nativeAlert(translateLegacyText(message, getCurrentLocale()));
  window.__cargoPlannerDialogI18nPatched = true;
}

export function installLegacyDomI18n(root = document.getElementById("app")) {
  if (!root || root.__cargoPlannerLegacyI18nInstalled) return;
  root.__cargoPlannerLegacyI18nInstalled = true;
  patchDialogs();

  let scheduled = false;
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      walk(root, currentLocale.value);
    });
  };

  const observer = new MutationObserver(schedule);
  observer.observe(root, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: translatableAttrs
  });

  window.addEventListener("cargo-planner-locale-change", schedule);
  schedule();
}
