// Manual releases (docs/RELEASING.md), adapted from Modular A/V's.
//   node tools/release/cli.ts pack [module-id]            build and zip into release/
//   node tools/release/cli.ts publish [module-id]         show what would happen
//   node tools/release/cli.ts publish [module-id] --yes   tag, release, update the manifests branch
// The module id may be left out while packages/ holds one module.
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, relative } from "node:path";
import { listModulePackages, type ModulePackage, ROOT } from "../workspace.ts";
import {
  isRepositoryRemote,
  MANIFESTS_BRANCH,
  manifestUrl,
  REPOSITORY,
  tagFor,
} from "./manifest.ts";
import { releaseNotes } from "./notes.ts";
import { packModule } from "./pack.ts";
import { remoteTagCommit } from "./remote.ts";
import { capture, run, succeeds } from "./shell.ts";

const OUT = join(ROOT, "release");

interface Packed {
  readonly zip: string;
  readonly manifest: string;
}

async function pack(mod: ModulePackage): Promise<Packed> {
  run("pnpm", ["--filter", `./${relative(ROOT, mod.dir)}`, "run", "build"]);
  const packed = await packModule(join(mod.dir, "dist"), mod.id, mod.version);
  const dir = join(OUT, mod.id);
  await mkdir(dir, { recursive: true });
  const zip = join(dir, `${mod.id}.zip`);
  const manifest = join(dir, "module.json");
  await writeFile(zip, packed.zip);
  await writeFile(manifest, `${JSON.stringify(packed.manifest, null, 2)}\n`);
  console.log(
    `${mod.id} ${mod.version}: ${relative(ROOT, zip)} (${String(packed.zip.length)} bytes)`,
  );
  return { zip, manifest };
}

/** The version's notes from the package's CHANGELOG.md, written to a file. */
async function writeNotes(mod: ModulePackage): Promise<string> {
  const changelog = await readFile(join(mod.dir, "CHANGELOG.md"), "utf8");
  const file = join(OUT, mod.id, "notes.md");
  await mkdir(join(OUT, mod.id), { recursive: true });
  await writeFile(
    file,
    releaseNotes(changelog, mod.version, manifestUrl(mod.id)),
  );
  return file;
}

/** The commit a tag points at locally, or undefined if there is no such tag. */
function tagCommit(tag: string): string | undefined {
  return succeeds("git", [
    "rev-parse",
    "--verify",
    "--quiet",
    `refs/tags/${tag}`,
  ])
    ? capture("git", ["rev-parse", `${tag}^{commit}`])
    : undefined;
}

/**
 * Publishing may be re-run after a partial failure: an existing tag is fine
 * if it points at HEAD, and every later step skips what is already done.
 */
function preflight(tag: string): readonly string[] {
  if (!succeeds("git", ["remote", "get-url", "origin"])) {
    return ["no origin remote: create the GitHub repository and push first"];
  }
  if (!isRepositoryRemote(capture("git", ["remote", "get-url", "origin"])))
    return [`origin is not ${REPOSITORY}`];
  const problems: string[] = [];
  if (capture("git", ["status", "--porcelain"]))
    problems.push("the working tree has changes");
  if (capture("git", ["branch", "--show-current"]) !== "main")
    problems.push("not on main");
  run("git", ["fetch", "--quiet", "origin", "main"]);
  const head = capture("git", ["rev-parse", "HEAD"]);
  if (head !== capture("git", ["rev-parse", "origin/main"])) {
    problems.push("HEAD is not origin/main: push or pull first");
  }
  const tagged = tagCommit(tag);
  if (tagged && tagged !== head)
    problems.push(`tag ${tag} exists on another commit`);
  const remote = remoteTagCommit(
    capture("git", ["ls-remote", "--tags", "origin", `${tag}*`]),
    tag,
  );
  if (remote && remote !== head)
    problems.push(`tag ${tag} on origin is on another commit`);
  return problems;
}

function ensureTag(tag: string, message: string): void {
  if (!tagCommit(tag)) run("git", ["tag", "-a", tag, "-m", message]);
  if (!capture("git", ["ls-remote", "--tags", "origin", `refs/tags/${tag}`])) {
    run("git", ["push", "origin", `refs/tags/${tag}`]);
  }
}

interface ReleaseFiles {
  readonly assets: readonly string[];
  readonly notes: string;
}

function ensureRelease(
  tag: string,
  title: string,
  files: ReleaseFiles,
  prerelease: boolean,
): void {
  if (succeeds("gh", ["release", "view", tag])) {
    run("gh", ["release", "upload", tag, ...files.assets, "--clobber"]);
    run("gh", ["release", "edit", tag, "--notes-file", files.notes]);
    return;
  }
  run("gh", [
    "release",
    "create",
    tag,
    ...files.assets,
    "--title",
    title,
    "--notes-file",
    files.notes,
    ...(prerelease ? ["--prerelease"] : []),
  ]);
}

/**
 * Starts the throwaway local `branch` in the worktree at `tree`: from the
 * remote manifests branch, or empty when there is none yet. A local branch
 * of its own, never `manifests`, so a re-run after a failed push can't
 * collide with what the last run left.
 */
function checkoutManifests(tree: string, branch: string): void {
  if (capture("git", ["ls-remote", "--heads", "origin", MANIFESTS_BRANCH])) {
    run("git", ["fetch", "origin", MANIFESTS_BRANCH], tree);
    run("git", ["checkout", "-b", branch, "FETCH_HEAD"], tree);
  } else {
    run("git", ["checkout", "--orphan", branch], tree);
    run("git", ["rm", "-rf", "--quiet", "--ignore-unmatch", "."], tree);
  }
}

async function updateManifestsBranch(
  id: string,
  version: string,
  manifest: string,
): Promise<void> {
  const tree = await mkdtemp(join(tmpdir(), "ib-manifests-"));
  const branch = basename(tree);
  let added = false;
  try {
    run("git", ["worktree", "add", "--detach", tree]);
    added = true;
    checkoutManifests(tree, branch);
    await mkdir(join(tree, id), { recursive: true });
    await copyFile(manifest, join(tree, id, "module.json"));
    run("git", ["add", join(id, "module.json")], tree);
    if (succeeds("git", ["diff", "--cached", "--quiet"], tree)) {
      console.log(
        `${id}/module.json on ${MANIFESTS_BRANCH} is already current`,
      );
      return;
    }
    run(
      "git",
      ["commit", "-m", `chore: publish the ${id} ${version} manifest`],
      tree,
    );
    run("git", ["push", "origin", `HEAD:refs/heads/${MANIFESTS_BRANCH}`], tree);
  } finally {
    if (added) run("git", ["worktree", "remove", "--force", tree]);
    succeeds("git", ["branch", "-D", branch]);
    await rm(tree, { recursive: true, force: true });
  }
}

function publishSteps(mod: ModulePackage, prerelease: boolean): string {
  const tag = tagFor(mod.id, mod.version);
  return [
    `create and push tag ${tag} (unless done)`,
    `create GitHub release ${tag} with ${mod.id}.zip and module.json, its notes from CHANGELOG.md (or update its files)`,
    prerelease
      ? `leave the ${MANIFESTS_BRANCH} branch alone: ${mod.version} is a prerelease`
      : `update ${mod.id}/module.json on the ${MANIFESTS_BRANCH} branch and push it`,
  ].join("\n  - ");
}

async function publish(mod: ModulePackage, confirmed: boolean): Promise<void> {
  const tag = tagFor(mod.id, mod.version);
  const problems = preflight(tag);
  if (problems.length > 0)
    throw new Error(`Cannot publish ${tag}: ${problems.join("; ")}`);
  const notes = await writeNotes(mod);
  const files = await pack(mod);
  // A prerelease must not reach players on the stable manifest URL.
  const prerelease = mod.version.includes("-");
  if (!confirmed) {
    console.log(
      `Dry run. With --yes this would:\n  - ${publishSteps(mod, prerelease)}`,
    );
    return;
  }
  ensureTag(tag, `${mod.id} ${mod.version}`);
  ensureRelease(
    tag,
    `${mod.id} ${mod.version}`,
    { assets: [files.zip, files.manifest], notes },
    prerelease,
  );
  if (!prerelease)
    await updateManifestsBranch(mod.id, mod.version, files.manifest);
}

/** The module named on the command line, or the only one in packages/. */
async function chooseModule(id: string | undefined): Promise<ModulePackage> {
  const modules = await listModulePackages();
  const chosen = id
    ? modules.find((m) => m.id === id)
    : modules.length === 1
      ? modules[0]
      : undefined;
  if (chosen) return chosen;
  throw new Error(
    id ? `No module "${id}" in packages/` : "Name the module to release",
  );
}

const [command, id] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (command === "pack") {
  await pack(await chooseModule(id));
} else if (command === "publish") {
  await publish(await chooseModule(id), process.argv.includes("--yes"));
} else {
  console.error("Usage: cli.ts pack [module-id] | publish [module-id] [--yes]");
  process.exitCode = 1;
}
