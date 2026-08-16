import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface LabConfig {
  rootDir: string;
  agentDir: string;
  port: number;
  browser: {
    headless: boolean;
    channel: string | null;
    timeoutMs: number;
    navigationPolicy: "official-only" | "public-https";
  };
  model: {
    provider: string | null;
    id: string | null;
    requireVision: boolean;
  };
}

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
let localEnvLoaded = false;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): LabConfig {
  if (env === process.env && !localEnvLoaded) {
    localEnvLoaded = true;
    try {
      process.loadEnvFile(join(ROOT_DIR, ".env"));
    } catch {
      // .env is optional; pi's normal auth store and process environment still apply.
    }
  }
  const navigation = env.TRACKING_NAVIGATION_POLICY === "official-only"
    ? "official-only"
    : "public-https";
  return {
    rootDir: ROOT_DIR,
    agentDir: env.PI_AGENT_DIR?.trim() || join(homedir(), ".pi", "agent"),
    port: positiveInteger(env.TRACKING_PORT, 4317),
    browser: {
      headless: booleanValue(env.TRACKING_BROWSER_HEADLESS, false),
      channel: nullableText(env.TRACKING_BROWSER_CHANNEL) ?? "chrome",
      timeoutMs: positiveInteger(env.TRACKING_BROWSER_TIMEOUT_MS, 45_000),
      navigationPolicy: navigation,
    },
    model: {
      provider: nullableText(env.PI_PROVIDER),
      id: nullableText(env.PI_MODEL),
      requireVision: booleanValue(env.TRACKING_REQUIRE_VISION, true),
    },
  };
}

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function booleanValue(value: string | undefined, fallback: boolean): boolean {
  if (!value) return fallback;
  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
}

function nullableText(value: string | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}
