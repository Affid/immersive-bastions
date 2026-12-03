import { describe, expect, it } from "vitest";
import { releaseNotes } from "./notes.ts";

const CHANGELOG = `# @immersive-bastions/core

## 0.2.0

### Minor Changes

- 1a2b3c4: Rooms can copy their presets.

## 0.1.0

### Minor Changes

- 5d6e7f8: The first release.

  A second paragraph.
`;

const MANIFEST =
  "https://raw.githubusercontent.com/Affid/immersive-bastions/manifests/immersive-bastions/module.json";

describe("releaseNotes", () => {
  it("takes the version's changelog section and adds the manifest URL", () => {
    // Act
    const notes = releaseNotes(CHANGELOG, "0.1.0", MANIFEST);

    // Assert
    expect(notes).toBe(
      [
        "### Minor Changes",
        "",
        "- 5d6e7f8: The first release.",
        "",
        "  A second paragraph.",
        "",
        `Install or update in Foundry with the manifest URL: ${MANIFEST}`,
        "",
      ].join("\n"),
    );
  });

  it("stops at the next version's heading", () => {
    // Act
    const notes = releaseNotes(CHANGELOG, "0.2.0", MANIFEST);

    // Assert
    expect(notes).toContain("Rooms can copy their presets.");
    expect(notes).not.toContain("The first release.");
  });

  it("refuses a version the changelog doesn't have", () => {
    expect(() => releaseNotes(CHANGELOG, "0.3.0", MANIFEST)).toThrow(
      /CHANGELOG.md has no section for 0.3.0: run pnpm version:packages/,
    );
  });

  it("refuses an empty section", () => {
    expect(() =>
      releaseNotes("# core\n\n## 0.1.0\n\n## 0.0.1\n", "0.1.0", MANIFEST),
    ).toThrow(/section for 0.1.0 is empty/);
  });

  it("matches the version exactly, not as a prefix or a pattern", () => {
    expect(() => releaseNotes(CHANGELOG, "0.1", MANIFEST)).toThrow(
      /no section for 0.1:/,
    );
    expect(() => releaseNotes(CHANGELOG, "0.1.0.", MANIFEST)).toThrow(
      /no section/,
    );
  });
});
