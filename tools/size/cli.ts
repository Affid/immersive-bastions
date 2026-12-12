import { listModulePackages } from "../workspace.ts";
import { checkClassNames } from "./class-names.ts";
import {
  checkChunkSizes,
  checkEntrySize,
  checkStyleSizes,
  checkWorkerSizes,
  hasScript,
} from "./check.ts";

const modules = await listModulePackages();
const scripted = (
  await Promise.all(modules.map(async (m) => ((await hasScript(m)) ? [m] : [])))
).flat();
const results = [
  ...(await Promise.all(scripted.map(checkEntrySize))),
  ...(await Promise.all(scripted.map(checkChunkSizes))).flat(),
  ...(await Promise.all(modules.map(checkStyleSizes))).flat(),
  ...(await Promise.all(modules.map(checkWorkerSizes))).flat(),
];

for (const r of results) {
  const size = r.bytes === undefined ? "?" : String(r.bytes);
  const budget = r.budget === undefined ? "?" : String(r.budget);
  const line = `${r.id}: ${size} / ${budget} bytes`;
  if (r.problem) console.error(`${line}  FAIL: ${r.problem}`);
  else console.log(`${line}  ok`);
}

const names = await Promise.all(scripted.map(checkClassNames));
for (const r of names) {
  const line = `${r.id}: ${String(r.kept)} class names kept`;
  if (r.problem) console.error(`${line}  FAIL: ${r.problem}`);
  else console.log(`${line}  ok`);
}

const problems = [...results, ...names].filter((r) => r.problem).length;
console.log(
  `Sizes: ${String(modules.length)} module(s) checked, ${String(problems)} problem(s).`,
);
process.exitCode = problems > 0 ? 1 : 0;
