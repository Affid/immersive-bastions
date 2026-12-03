/** A changesets version heading: "## 0.1.0". */
const HEADING = /^## (\S+)\s*$/;

/**
 * The GitHub release's notes: the version's section of the package's
 * CHANGELOG.md (written by `pnpm version:packages`), then the manifest URL.
 * A version without a section, or with an empty one, is refused, so a
 * release never goes out without its changes written down.
 */
export function releaseNotes(
  changelog: string,
  version: string,
  manifestUrl: string,
): string {
  const lines = changelog.split(/\r?\n/);
  const start = lines.findIndex((line) => HEADING.exec(line)?.[1] === version);
  if (start < 0)
    throw new Error(
      `CHANGELOG.md has no section for ${version}: run pnpm version:packages`,
    );
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => HEADING.test(line));
  const body = (end < 0 ? rest : rest.slice(0, end)).join("\n").trim();
  if (!body) throw new Error(`CHANGELOG.md's section for ${version} is empty`);
  return `${body}\n\nInstall or update in Foundry with the manifest URL: ${manifestUrl}\n`;
}
