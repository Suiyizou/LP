import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import {
  chromium,
  type Browser,
  type BrowserContext,
  type Frame,
  type Locator,
  type Page,
} from "playwright";
import { assertNavigableUrl, type NavigationPolicyOptions } from "./navigation-policy.js";

export interface BrowserSessionOptions {
  headless: boolean;
  channel: string | null;
  timeoutMs: number;
  artifactDir: string;
  navigation: NavigationPolicyOptions;
}

export interface PageSnapshot {
  url: string;
  title: string;
  text: string;
  elements: Array<{
    ref: string;
    frameUrl: string;
    tag: string;
    role: string | null;
    text: string;
    placeholder: string | null;
    name: string | null;
    type: string | null;
    href: string | null;
  }>;
  challengeDetected: boolean;
  blockingReason: "ACCESS_DENIED" | "SECURITY_CHECK" | "REQUEST_REJECTED" | "EMPTY_PAGE" | null;
}

interface ElementHandle {
  locator: Locator;
  frameUrl: string;
}

export class BrowserSession {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;
  private readonly handles = new Map<string, ElementHandle>();

  constructor(private readonly options: BrowserSessionOptions) {}

  async launch(): Promise<void> {
    if (this.browser) return;
    const baseOptions = { headless: this.options.headless };
    try {
      this.browser = await chromium.launch({
        ...baseOptions,
        ...(this.options.channel ? { channel: this.options.channel } : {}),
      });
    } catch (error) {
      if (!this.options.channel) throw error;
      this.browser = await chromium.launch(baseOptions);
    }
    this.context = await this.browser.newContext({
      viewport: { width: 1440, height: 1000 },
      locale: "en-US",
      acceptDownloads: false,
    });
    await this.context.route("**/*", async (route) => {
      const request = route.request();
      if (!request.isNavigationRequest()) {
        await route.continue();
        return;
      }
      try {
        await assertNavigableUrl(request.url(), this.options.navigation);
        await route.continue();
      } catch {
        await route.abort("blockedbyclient");
      }
    });
    this.page = await this.context.newPage();
    this.page.setDefaultTimeout(this.options.timeoutMs);
  }

  async open(rawUrl: string): Promise<{ url: string; title: string }> {
    await assertNavigableUrl(rawUrl, this.options.navigation);
    const page = this.requirePage();
    await page.goto(rawUrl, { waitUntil: "domcontentloaded", timeout: this.options.timeoutMs });
    return { url: page.url(), title: await page.title() };
  }

  async snapshot(): Promise<PageSnapshot> {
    const page = this.requirePage();
    this.handles.clear();
    const elements: PageSnapshot["elements"] = [];
    const textParts: string[] = [];
    let nextRef = 1;
    for (const frame of page.frames()) {
      const frameText = await bodyText(frame);
      if (frameText) textParts.push(`[Frame ${frame.url()}]\n${frameText}`);
      const locator = frame.locator(
        "a[href], button, input, textarea, select, [role='button'], [role='link'], [role='textbox'], [contenteditable='true']",
      );
      const count = Math.min(await safeCount(locator), 250);
      for (let index = 0; index < count; index += 1) {
        const candidate = locator.nth(index);
        if (!(await safeVisible(candidate))) continue;
        const ref = `e${nextRef++}`;
        this.handles.set(ref, { locator: candidate, frameUrl: frame.url() });
        elements.push({
          ref,
          frameUrl: frame.url(),
          tag: await safeEvaluate(candidate, (element) => element.tagName.toLowerCase(), "unknown"),
          role: await safeAttribute(candidate, "role"),
          text: truncate(await safeText(candidate), 300),
          placeholder: await safeAttribute(candidate, "placeholder"),
          name: (await safeAttribute(candidate, "aria-label")) ?? (await safeAttribute(candidate, "name")),
          type: await safeAttribute(candidate, "type"),
          href: await safeAttribute(candidate, "href"),
        });
      }
    }
    const text = truncate(textParts.join("\n\n"), 30_000);
    const blockingReason = detectBlockingReason(page.url(), await page.title(), text, elements.length);
    return {
      url: page.url(),
      title: await page.title(),
      text,
      elements,
      challengeDetected: blockingReason !== null,
      blockingReason,
    };
  }

  async click(ref: string): Promise<void> {
    await this.handle(ref).locator.click();
  }

  async fill(ref: string, value: string): Promise<void> {
    await this.handle(ref).locator.fill(value);
  }

  async selectOption(ref: string, value: string): Promise<void> {
    await this.handle(ref).locator.selectOption(value);
  }

  async press(key: string, ref?: string): Promise<void> {
    if (ref) await this.handle(ref).locator.press(key);
    else await this.requirePage().keyboard.press(key);
  }

  async scroll(deltaY: number): Promise<void> {
    await this.requirePage().mouse.wheel(0, Math.max(-5000, Math.min(5000, deltaY)));
  }

  async wait(milliseconds: number): Promise<void> {
    await this.requirePage().waitForTimeout(Math.max(0, Math.min(10_000, milliseconds)));
  }

  async screenshot(label = "page"): Promise<{ data: string; mimeType: "image/jpeg"; path: string; url: string }> {
    const page = this.requirePage();
    await mkdir(this.options.artifactDir, { recursive: true });
    const safeLabel = label.replace(/[^a-zA-Z0-9_-]+/g, "-").slice(0, 60) || "page";
    const path = join(this.options.artifactDir, `${Date.now()}-${safeLabel}.jpg`);
    const buffer = await page.screenshot({ path, type: "jpeg", quality: 82, fullPage: false });
    return { data: buffer.toString("base64"), mimeType: "image/jpeg", path, url: page.url() };
  }

  currentUrl(): string {
    return this.requirePage().url();
  }

  async close(): Promise<void> {
    this.handles.clear();
    await this.context?.close().catch(() => undefined);
    await this.browser?.close().catch(() => undefined);
    this.page = null;
    this.context = null;
    this.browser = null;
  }

  private requirePage(): Page {
    if (!this.page) throw new Error("Browser session has not been launched");
    return this.page;
  }

  private handle(ref: string): ElementHandle {
    const handle = this.handles.get(ref);
    if (!handle) throw new Error(`Unknown or stale element reference: ${ref}. Take a new snapshot.`);
    return handle;
  }
}

async function bodyText(frame: Frame): Promise<string> {
  try {
    return truncate(await frame.locator("body").innerText({ timeout: 5_000 }), 12_000);
  } catch {
    return "";
  }
}

async function safeCount(locator: Locator): Promise<number> {
  try {
    return await locator.count();
  } catch {
    return 0;
  }
}

async function safeVisible(locator: Locator): Promise<boolean> {
  try {
    return await locator.isVisible();
  } catch {
    return false;
  }
}

async function safeText(locator: Locator): Promise<string> {
  try {
    return (await locator.innerText()).trim();
  } catch {
    return "";
  }
}

async function safeAttribute(locator: Locator, name: string): Promise<string | null> {
  try {
    return await locator.getAttribute(name);
  } catch {
    return null;
  }
}

async function safeEvaluate<T>(locator: Locator, callback: (element: HTMLElement) => T, fallback: T): Promise<T> {
  try {
    return await locator.evaluate(callback);
  } catch {
    return fallback;
  }
}

function truncate(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : `${value.slice(0, maxLength)}\n…[truncated]`;
}

function detectBlockingReason(
  url: string,
  title: string,
  text: string,
  elementCount: number,
): PageSnapshot["blockingReason"] {
  const content = `${title}\n${text}`;
  if (/access denied|permission to access|forbidden|拒绝访问/i.test(content)) return "ACCESS_DENIED";
  if (/__cf_chl|captcha|challenge/i.test(url)
    || /captcha|verify you are human|security verification|security check|checking your browser|slide.{0,20}(verify|puzzle)|人机验证|安全验证/i.test(content)) {
    return "SECURITY_CHECK";
  }
  if (/page request is unrecognized|request (?:was )?rejected|incident id/i.test(content)) return "REQUEST_REJECTED";
  if (!text.trim() && elementCount === 0) return "EMPTY_PAGE";
  return null;
}
