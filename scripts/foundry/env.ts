// The local Foundry's settings, adapted from Modular A/V's: from the
// environment, else .env.local (see .env.example), else this project's
// defaults. This project has its own port and data folder
// (docs/LOCAL-SETUP.md),
// so Modular A/V's are refused.
import { readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
} from "node:path";

const ROOT = join(import.meta.dirname, "..", "..");

export interface FoundryEnv {
  readonly appDir: string;
  readonly dataDir: string;
  readonly port: number;
  readonly url: string;
  /** Never print it. */
  readonly adminPassword: string;
  /**
   * The test users' password, empty for none (the owner's choice,
   * 2026-11-25). Foundry listens on every interface, so without one
   * anyone on the local network can join the test world as Gamemaster.
   */
  readonly userPassword: string;
}

/** Settings by name: the environment, or the lines of .env.local. */
export type EnvSource = Readonly<Record<string, string | undefined>>;

const DEFAULTS = {
  FOUNDRY_APP_DIR: "~/foundry/vtt",
  FOUNDRY_DATA_DIR: "~/foundry/data-bastions",
  FOUNDRY_PORT: "30200",
  FOUNDRY_ADMIN_PASSWORD: "",
  FOUNDRY_USER_PASSWORD: "",
} as const;

/** Modular A/V's Foundry, which this project must leave alone. */
const AV_PORT = 30000;
const AV_DATA = ["foundry", "data"] as const;

/** Ports below this need privileges to listen on. */
const LOWEST_PORT = 1024;
const HIGHEST_PORT = 65535;

/** A value without one pair of matching quotes around it, as a shell reads it. */
function unquoted(value: string): string {
  const quote = value[0];
  return value.length >= 2 &&
    (quote === '"' || quote === "'") &&
    value.endsWith(quote)
    ? value.slice(1, -1)
    : value;
}

/** The KEY=value lines of a .env file; comments and other lines are skipped. */
export function parseEnvFile(text: string): Readonly<Record<string, string>> {
  const entries = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => !line.startsWith("#") && /^[A-Z_][A-Z0-9_]*=/.test(line))
    .map((line) => [
      line.slice(0, line.indexOf("=")),
      unquoted(line.slice(line.indexOf("=") + 1)),
    ]);
  return Object.fromEntries(entries) as Record<string, string>;
}

/** Where `path` really is: links followed as far as the folders exist. */
function realOf(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    const parent = dirname(path);
    return parent === path ? path : join(realOf(parent), basename(path));
  }
}

/** Whether `path` is `folder` or inside it, after links. */
function isWithin(path: string, folder: string): boolean {
  const rel = relative(realOf(folder), realOf(path));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

function parsePort(given: string): number {
  const port = Number(given);
  if (!/^\d+$/.test(given) || port < LOWEST_PORT || port > HIGHEST_PORT)
    throw new Error(
      `FOUNDRY_PORT must be a port from ${String(LOWEST_PORT)} to ${String(HIGHEST_PORT)}, not ${JSON.stringify(given)}`,
    );
  return port;
}

/**
 * A setting by name: the environment, else .env.local, else `fallback`.
 * An empty value counts as unset.
 */
export function envValue(
  key: string,
  environment: EnvSource,
  file: EnvSource,
  fallback = "",
): string {
  return (
    [environment[key], file[key]].find((v) => v !== undefined && v !== "") ??
    fallback
  );
}

/** The settings, checked: never Modular A/V's port or data folder. */
export function foundryEnv(
  environment: EnvSource,
  file: EnvSource,
  home: string,
): FoundryEnv {
  const get = (key: keyof typeof DEFAULTS): string =>
    envValue(key, environment, file, DEFAULTS[key]);
  const expand = (path: string): string =>
    resolve(path.replace(/^~(?=$|\/)/, home));
  const port = parsePort(get("FOUNDRY_PORT"));
  const dataDir = expand(get("FOUNDRY_DATA_DIR"));
  if (port === AV_PORT)
    throw new Error(`FOUNDRY_PORT ${String(port)} is Modular A/V's`);
  if (isWithin(dataDir, join(home, ...AV_DATA)))
    throw new Error(`FOUNDRY_DATA_DIR ${dataDir} is Modular A/V's`);
  return {
    appDir: expand(get("FOUNDRY_APP_DIR")),
    dataDir,
    port,
    url: `http://localhost:${String(port)}`,
    adminPassword: get("FOUNDRY_ADMIN_PASSWORD"),
    userPassword: get("FOUNDRY_USER_PASSWORD"),
  };
}

function readEnvFile(): Readonly<Record<string, string>> {
  try {
    return parseEnvFile(readFileSync(join(ROOT, ".env.local"), "utf8"));
  } catch (error: unknown) {
    // No .env.local: the environment and the defaults apply.
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
}

/** This machine's settings. */
export const loadFoundryEnv = (): FoundryEnv =>
  foundryEnv(process.env, readEnvFile(), homedir());

/** One setting on this machine, such as a release token. Never print a secret. */
export const readEnv = (key: string, fallback = ""): string =>
  envValue(key, process.env, readEnvFile(), fallback);
