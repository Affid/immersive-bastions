import { describe, expect, it } from "vitest";
import {
  distManifest,
  isRepositoryRemote,
  parseTag,
  releaseUrls,
  tagFor,
} from "./manifest.ts";

describe("release tags", () => {
  it("formats and parses <module-id>-v<semver>", () => {
    // Arrange
    const tag = tagFor("immersive-bastions-mixer", "1.2.0");

    // Act
    const parsed = parseTag(tag);

    // Assert
    expect(tag).toBe("immersive-bastions-mixer-v1.2.0");
    expect(parsed).toEqual({
      id: "immersive-bastions-mixer",
      version: "1.2.0",
    });
  });

  it("parses the bare core id and prerelease versions", () => {
    expect(parseTag("immersive-bastions-v0.1.0-beta.2")).toEqual({
      id: "immersive-bastions",
      version: "0.1.0-beta.2",
    });
  });

  it("rejects tags outside the family or without a semver", () => {
    expect(parseTag("other-bastions-v1.0.0")).toBeUndefined();
    expect(parseTag("immersive-bastions-v1.0")).toBeUndefined();
    expect(parseTag("@immersive-bastions/core@1.0.0")).toBeUndefined();
  });

  it("refuses to build a tag for an id outside the family", () => {
    expect(() => tagFor("--force", "1.0.0")).toThrow(/module id/);
    expect(() => tagFor("other-sound", "1.0.0")).toThrow(/module id/);
  });

  it("keeps Modular A/V's ids and look-alikes out of this family", () => {
    expect(parseTag("modular-av-v1.0.0")).toBeUndefined();
    expect(parseTag("immersive-bastionsboard-v1.0.0")).toBeUndefined();
    expect(() => tagFor("modular-av", "1.0.0")).toThrow(
      /not a Immersive Bastions module id/,
    );
  });

  it("refuses to build a tag from an invalid version", () => {
    expect(() => tagFor("immersive-bastions", "latest")).toThrow(/semver/);
  });
});

describe("releaseUrls", () => {
  it("points the manifest at the manifests branch and the zip at the release", () => {
    expect(releaseUrls("immersive-bastions", "0.1.0")).toEqual({
      manifest:
        "https://raw.githubusercontent.com/Affid/immersive-bastions/manifests/immersive-bastions/module.json",
      download:
        "https://github.com/Affid/immersive-bastions/releases/download/immersive-bastions-v0.1.0/immersive-bastions.zip",
    });
  });
});

describe("distManifest", () => {
  const source = { id: "immersive-bastions", title: "Modular Sound" };

  it("adds the version, and the URLs for a release", () => {
    const urls = releaseUrls("immersive-bastions", "0.1.0");

    expect(distManifest(source, "0.1.0", {})).toEqual({
      ...source,
      version: "0.1.0",
    });
    expect(distManifest(source, "0.1.0", {}, urls)).toEqual({
      ...source,
      version: "0.1.0",
      ...urls,
    });
  });

  it("refuses a source manifest that sets generated fields", () => {
    expect(() =>
      distManifest({ ...source, version: "9.9.9" }, "0.1.0", {}),
    ).toThrow(/"version" is generated/);
  });

  it("requires family modules at the version built with, and says where to get them", () => {
    const mixer = {
      id: "immersive-bastions-mixer",
      relationships: {
        requires: [
          { id: "immersive-bastions", type: "module" },
          { id: "other", type: "module" },
        ],
        recommends: [{ id: "immersive-bastions-effects", type: "module" }],
      },
    };
    const family = {
      "immersive-bastions": "1.4.2",
      "immersive-bastions-effects": "1.1.0",
    };

    // Act
    const built = distManifest(mixer, "1.0.3", family);

    // Assert: what the release was built and tested with, whatever its own
    // version; nothing is on Foundry's package list, so the stable manifest
    // lets Foundry install a dependency by itself.
    expect(built.relationships).toEqual({
      requires: [
        {
          id: "immersive-bastions",
          type: "module",
          manifest: releaseUrls("immersive-bastions", "1.4.2").manifest,
          compatibility: { minimum: "1.4.2" },
        },
        { id: "other", type: "module" },
      ],
      recommends: [
        {
          id: "immersive-bastions-effects",
          type: "module",
          manifest: releaseUrls("immersive-bastions-effects", "1.1.0").manifest,
        },
      ],
    });
  });

  it("refuses to require a family module the workspace doesn't have", () => {
    expect(() =>
      distManifest(
        {
          id: "immersive-bastions-mixer",
          relationships: { requires: [{ id: "immersive-bastions-gone" }] },
        },
        "1.0.0",
        {},
      ),
    ).toThrow(/"immersive-bastions-gone" isn't in this workspace/);
  });

  it("refuses a family relationship with its own manifest URL", () => {
    expect(() =>
      distManifest(
        {
          id: "immersive-bastions",
          relationships: {
            recommends: [
              {
                id: "immersive-bastions-effects",
                manifest: "https://example.com/m.json",
              },
            ],
          },
        },
        "0.2.0",
        {
          "immersive-bastions": "0.2.0",
          "immersive-bastions-effects": "0.2.0",
        },
      ),
    ).toThrow(/manifest of "immersive-bastions-effects" is generated/);
  });

  it("refuses a family requirement with its own compatibility", () => {
    expect(() =>
      distManifest(
        {
          id: "immersive-bastions-mixer",
          relationships: {
            requires: [
              { id: "immersive-bastions", compatibility: { minimum: "0.1.0" } },
            ],
          },
        },
        "0.2.0",
        {
          "immersive-bastions": "0.2.0",
          "immersive-bastions-effects": "0.2.0",
        },
      ),
    ).toThrow(/compatibility with "immersive-bastions" is generated/);
  });
});

describe("the repository's git remote", () => {
  it.each([
    "https://github.com/Affid/immersive-bastions",
    "https://github.com/Affid/immersive-bastions.git",
    "https://github.com/affid/Immersive-Bastions.git/",
    "https://someone@github.com/Affid/immersive-bastions.git",
    "git@github.com:Affid/immersive-bastions.git",
    "ssh://git@github.com/Affid/immersive-bastions.git",
  ])("is %s", (url) => {
    expect(isRepositoryRemote(url)).toBe(true);
  });

  it.each([
    "https://github.com/someone/immersive-bastions.git",
    "https://github.com/Affid/immersive-bastions-fork.git",
    "https://github.com/Affid/modular-av.git",
    "https://gitlab.com/Affid/immersive-bastions.git",
    "https://github.com.evil.example/Affid/immersive-bastions.git",
    "/home/someone/immersive-bastions",
    "",
  ])("is not %s", (url) => {
    expect(isRepositoryRemote(url)).toBe(false);
  });
});
