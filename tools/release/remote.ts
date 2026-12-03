/**
 * The commit a remote tag points at, from `git ls-remote --tags origin
 * <tag>*`: an annotated tag's peeled line (`refs/tags/<tag>^{}`), else a
 * lightweight tag's own line. Undefined when the remote has no such tag.
 */
export function remoteTagCommit(
  lsRemote: string,
  tag: string,
): string | undefined {
  const refs = new Map(
    lsRemote
      .split("\n")
      .map((line) => line.trim().split(/\s+/))
      .filter((parts) => parts.length === 2)
      .map(([sha, ref]) => [ref, sha] as const),
  );
  return refs.get(`refs/tags/${tag}^{}`) ?? refs.get(`refs/tags/${tag}`);
}
