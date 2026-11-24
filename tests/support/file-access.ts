import { join } from "node:path";
import ts from "typescript";

const allowedMembers: ReadonlyMap<string, readonly string[]> = new Map([
  ["Bun", ["TOML", "YAML", "markdown", "which"]],
  ["process", ["argv", "env", "arch", "platform"]],
]);

const moduleLoaders = ["require", "getBuiltinModule"];
const refusedNames = [
  "fetch",
  "globalThis",
  "eval",
  "self",
  "window",
  "Function",
  "Worker",
  "SharedWorker",
];
const guardedNames = [
  ...allowedMembers.keys(),
  ...moduleLoaders,
  ...refusedNames,
];

const allowedModule =
  /^(?:\.\.?\/[^?#]*\.ts|node:path|agent-cli-kernel(?:\/addons\/[a-z-]+)?)$/;

const refusedTypes = new Set([
  "Function",
  "FunctionConstructor",
  "globalThis",
  "ImportMeta",
  "NodeModule",
  "Module",
  "Require",
  "NodeRequire",
  "Worker",
  "WorkerConstructor",
  "SharedWorker",
  "SharedWorkerConstructor",
]);

const allowedImportMeta = new Set([
  "dirname",
  "dir",
  "path",
  "url",
  "filename",
]);

function moduleNameFault(specifier: ts.Node | undefined): string | null {
  if (specifier === undefined || !ts.isStringLiteralLike(specifier))
    return "a module name that is not a plain string";
  return allowedModule.test(specifier.text)
    ? null
    : `the module ${specifier.text}, which is not on the allowed module list`;
}

function moduleFault(
  node: ts.ImportDeclaration | ts.ExportDeclaration,
): string | null {
  if (node.attributes !== undefined) return "an import with attributes";
  return node.moduleSpecifier === undefined
    ? null
    : moduleNameFault(node.moduleSpecifier);
}

function loaderCall(node: ts.Identifier): ts.CallExpression | null {
  const callee =
    ts.isPropertyAccessExpression(node.parent) && node.parent.name === node
      ? node.parent
      : node;
  const call = callee.parent;
  return ts.isCallExpression(call) && call.expression === callee ? call : null;
}

function identifierFault(node: ts.Identifier): string | null {
  const name = node.text;
  const members = allowedMembers.get(name);
  if (members !== undefined) {
    const access = node.parent;
    const allowed =
      ts.isPropertyAccessExpression(access) &&
      access.expression === node &&
      members.includes(access.name.text);
    return allowed ? null : `${name} used other than as ${name}.<allowed>`;
  }
  if (moduleLoaders.includes(name)) {
    const call = loaderCall(node);
    return call === null
      ? `${name} used other than as a direct call`
      : moduleNameFault(call.arguments[0]);
  }
  return refusedNames.includes(name) ? name : null;
}

function nodeFault(node: ts.Node): string | null {
  if (ts.isIdentifier(node)) return identifierFault(node);
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
    return moduleFault(node);
  if (ts.isExternalModuleReference(node))
    return moduleNameFault(node.expression);
  if (
    ts.isCallExpression(node) &&
    node.expression.kind === ts.SyntaxKind.ImportKeyword
  )
    return node.arguments.length > 1
      ? "an import with attributes"
      : moduleNameFault(node.arguments[0]);
  if (
    ts.isElementAccessExpression(node) &&
    ts.isStringLiteralLike(node.argumentExpression) &&
    guardedNames.includes(node.argumentExpression.text)
  )
    return `${node.argumentExpression.text} reached by a bracketed name`;
  return null;
}

export function fileAccessIn(source: string): readonly string[] {
  const file = ts.createSourceFile(
    "probe.ts",
    source,
    ts.ScriptTarget.Latest,
    true,
  );
  const faults: string[] = [];
  const visit = (node: ts.Node): void => {
    const fault = nodeFault(node);
    if (fault !== null) faults.push(fault);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return faults;
}

function typedNodeFault(node: ts.Node, checker: ts.TypeChecker): string | null {
  const typed =
    (ts.isIdentifier(node) && !ts.isMetaProperty(node.parent)) ||
    ts.isCallExpression(node) ||
    ts.isNewExpression(node) ||
    ts.isPropertyAccessExpression(node) ||
    ts.isElementAccessExpression(node) ||
    ts.isMetaProperty(node);
  if (!typed) return null;
  const name = checker.getTypeAtLocation(node).getSymbol()?.getName();
  if (name === undefined || !refusedTypes.has(name)) return null;
  const allowedMeta =
    ts.isMetaProperty(node) &&
    ts.isPropertyAccessExpression(node.parent) &&
    allowedImportMeta.has(node.parent.name.text);
  return allowedMeta ? null : `a value of type ${name}`;
}

export function typedFileAccess(
  root: string,
  paths: readonly string[],
): ReadonlyMap<string, readonly string[]> {
  const program = ts.createProgram(
    paths.map((path) => join(root, path)),
    {
      strict: true,
      noEmit: true,
      allowImportingTsExtensions: true,
      module: ts.ModuleKind.Preserve,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      target: ts.ScriptTarget.ESNext,
      lib: ["lib.esnext.d.ts", "lib.dom.d.ts"],
      types: ["bun"],
      skipLibCheck: true,
    },
  );
  const checker = program.getTypeChecker();
  const found = new Map<string, readonly string[]>();
  for (const path of paths) {
    const file = program.getSourceFile(join(root, path));
    if (file === undefined) continue;
    const faults: string[] = [];
    const visit = (node: ts.Node): void => {
      const fault = typedNodeFault(node, checker);
      if (fault !== null) faults.push(fault);
      ts.forEachChild(node, visit);
    };
    visit(file);
    if (faults.length > 0) found.set(path, faults);
  }
  return found;
}
