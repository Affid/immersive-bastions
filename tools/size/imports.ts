import { dirname, join } from "node:path";
import { parseSync } from "vite";

/**
 * The files a built JavaScript file imports, read with Vite's parser so
 * that imports sharing a line, `../` paths and strings that only look like
 * imports are all handled. Only relative specifiers (`./`, `../`) are
 * followed, resolved against the file's folder; bare ones are ignored.
 */
export interface FileImports {
  /** Loaded with the file: `import … from`, `import "…"`, `export … from`. */
  readonly staticFiles: readonly string[];
  /** Loaded later, by `import()` with a literal target. */
  readonly dynamicFiles: readonly string[];
  /** The source text of each `import()` argument that isn't a literal. */
  readonly nonLiteralImports: readonly string[];
}

const isRelative = (specifier: string): boolean =>
  specifier.startsWith("./") || specifier.startsWith("../");

/** Each relative specifier resolved against `file`'s folder, each once. */
const resolveAll = (file: string, specifiers: readonly string[]): string[] => [
  ...new Set(specifiers.filter(isRelative).map((s) => join(dirname(file), s))),
];

/** The value of a string or of a template without `${}`, else undefined. */
function literalValue(argument: string): string | undefined {
  const { program } = parseSync("argument.js", `(${argument});`, {
    lang: "js",
    preserveParens: false,
  });
  const [statement] = program.body;
  if (statement?.type !== "ExpressionStatement") return undefined;
  const { expression } = statement;
  if (expression.type === "Literal" && typeof expression.value === "string")
    return expression.value;
  if (
    expression.type === "TemplateLiteral" &&
    expression.expressions.length === 0
  )
    return expression.quasis[0]?.value.cooked ?? undefined;
  return undefined;
}

/** Reads `text`, the contents of `file`; throws if it doesn't parse. */
export function readImports(file: string, text: string): FileImports {
  const { module, errors } = parseSync(file, text, {
    lang: "js",
    sourceType: "module",
  });
  const [error] = errors;
  if (error !== undefined)
    throw new Error(`${file} could not be read: ${error.message}`);
  const staticSpecifiers = [
    ...module.staticImports.map((i) => i.moduleRequest.value),
    ...module.staticExports.flatMap((e) =>
      e.entries.flatMap((entry) => entry.moduleRequest?.value ?? []),
    ),
  ];
  const dynamic = module.dynamicImports.map((d) => {
    const argument = text.slice(d.moduleRequest.start, d.moduleRequest.end);
    return { argument, value: literalValue(argument) };
  });
  return {
    staticFiles: resolveAll(file, staticSpecifiers),
    dynamicFiles: resolveAll(
      file,
      dynamic.flatMap((d) => d.value ?? []),
    ),
    nonLiteralImports: dynamic.flatMap((d) =>
      d.value === undefined ? [d.argument] : [],
    ),
  };
}
