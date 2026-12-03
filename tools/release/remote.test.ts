import { describe, expect, it } from "vitest";
import { remoteTagCommit } from "./remote.ts";

const TAG = "immersive-bastions-v0.1.0";
const TAG_OBJECT = "dc6e4d2d2a77b10ce435b458256a551658b3c940";
const COMMIT = "38fb003f57fa6a1b61c2dd7cba422aba616a80de";

describe("remoteTagCommit", () => {
  it("takes the commit an annotated tag points at from its peeled line", () => {
    // Arrange
    const output = [
      `${TAG_OBJECT}\trefs/tags/${TAG}`,
      `${COMMIT}\trefs/tags/${TAG}^{}`,
    ].join("\n");

    // Act
    const commit = remoteTagCommit(output, TAG);

    // Assert
    expect(commit).toBe(COMMIT);
  });

  it("takes a lightweight tag's own line", () => {
    expect(remoteTagCommit(`${COMMIT}\trefs/tags/${TAG}`, TAG)).toBe(COMMIT);
  });

  it("ignores other tags the pattern matched", () => {
    // Arrange
    const output = [
      `${TAG_OBJECT}\trefs/tags/${TAG}-beta.1`,
      `${COMMIT}\trefs/tags/${TAG}-beta.1^{}`,
    ].join("\n");

    // Act
    const commit = remoteTagCommit(output, TAG);

    // Assert
    expect(commit).toBeUndefined();
  });

  it("finds nothing when the remote has no such tag", () => {
    expect(remoteTagCommit("", TAG)).toBeUndefined();
  });
});
