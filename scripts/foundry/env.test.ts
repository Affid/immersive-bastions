import { mkdir, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { envValue, foundryEnv, parseEnvFile } from "./env.ts";

const HOME = "/home/someone";

describe("the local Foundry's settings", () => {
  it("default to this project's own port and data folder", () => {
    expect(foundryEnv({}, {}, HOME)).toEqual({
      appDir: "/home/someone/foundry/vtt",
      dataDir: "/home/someone/foundry/data-bastions",
      port: 30200,
      url: "http://localhost:30200",
      adminPassword: "",
      userPassword: "",
    });
  });

  it("come from .env.local, and the environment wins over it", () => {
    // Arrange
    const file = { FOUNDRY_PORT: "30101", FOUNDRY_DATA_DIR: "~/elsewhere" };
    const environment = { FOUNDRY_PORT: "30102", FOUNDRY_ADMIN_PASSWORD: "x" };

    // Act
    const env = foundryEnv(environment, file, HOME);

    // Assert
    expect(env).toMatchObject({
      port: 30102,
      dataDir: "/home/someone/elsewhere",
      adminPassword: "x",
    });
  });

  it("treat an empty value as unset", () => {
    expect(foundryEnv({ FOUNDRY_PORT: "" }, {}, HOME).port).toBe(30200);
  });

  it.each([
    [{ FOUNDRY_PORT: "30000" }, /FOUNDRY_PORT 30000 is Modular A\/V's/],
    [{ FOUNDRY_DATA_DIR: "~/foundry/data" }, /is Modular A\/V's/],
    [{ FOUNDRY_DATA_DIR: "/home/someone/foundry/data/" }, /is Modular A\/V's/],
    [{ FOUNDRY_DATA_DIR: "~/foundry/data/Data/worlds" }, /is Modular A\/V's/],
  ])("refuse Modular A/V's Foundry: %j", (environment, message) => {
    expect(() => foundryEnv(environment, {}, HOME)).toThrow(message);
  });

  it.each(["foundry", "80", "70000", "30200.5", "0x7594"])(
    "refuse the port %j",
    (port) => {
      expect(() => foundryEnv({ FOUNDRY_PORT: port }, {}, HOME)).toThrow(
        /FOUNDRY_PORT must be a port/,
      );
    },
  );
});

describe("the guard for Modular A/V's data folder", () => {
  let home = "";

  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  it("follows links: a folder linked to A/V's is A/V's", async () => {
    // Arrange: ~/foundry/data exists, and ~/sound links to it.
    home = await mkdtemp(join(tmpdir(), "ms-env-"));
    await mkdir(join(home, "foundry", "data"), { recursive: true });
    await symlink(join(home, "foundry", "data"), join(home, "sound"));

    // Act
    const linked = () =>
      foundryEnv({ FOUNDRY_DATA_DIR: "~/sound/Config" }, {}, home);

    // Assert
    expect(linked).toThrow(/is Modular A\/V's/);
  });
});

describe("reading .env.local", () => {
  it("keeps KEY=value lines, skipping comments and blank lines", () => {
    const text = [
      "# a comment",
      "",
      "  FOUNDRY_PORT=30101  ",
      "FOUNDRY_ADMIN_PASSWORD=a=b#c",
      "not a setting",
    ].join("\n");

    expect(parseEnvFile(text)).toEqual({
      FOUNDRY_PORT: "30101",
      FOUNDRY_ADMIN_PASSWORD: "a=b#c",
    });
  });

  it("takes off one pair of matching quotes, as a shell would", () => {
    const text = [
      'FOUNDRY_ADMIN_PASSWORD="quoted"',
      "FOUNDRY_USER_PASSWORD='single'",
      'FOUNDRY_DATA_DIR="half',
    ].join("\n");

    expect(parseEnvFile(text)).toEqual({
      FOUNDRY_ADMIN_PASSWORD: "quoted",
      FOUNDRY_USER_PASSWORD: "single",
      FOUNDRY_DATA_DIR: '"half',
    });
  });
});

describe("a setting by name", () => {
  it("comes from the environment, else .env.local, else the fallback", () => {
    // Arrange
    const file = { A: "file", B: "file" };
    const environment = { A: "environment" };

    // Act and assert
    expect(envValue("A", environment, file)).toBe("environment");
    expect(envValue("B", environment, file)).toBe("file");
    expect(envValue("C", environment, file, "fallback")).toBe("fallback");
    expect(envValue("C", environment, file)).toBe("");
  });

  it("treats an empty value as unset", () => {
    expect(envValue("A", { A: "" }, { A: "file" })).toBe("file");
    expect(envValue("A", { A: "" }, { A: "" }, "fallback")).toBe("fallback");
  });
});
