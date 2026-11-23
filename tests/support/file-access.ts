import ts from "typescript";

const allowedMembers: Readonly<Record<string, readonly string[]>> = {
  Bun: ["TOML", "YAML", "markdown", "which"],
  process: ["argv", "env", "arch", "platform"],
};

const moduleLoaders = ["require", "getBuiltinModule"];
const refusedNames = [
  "fetch",
  "globalThis",
  "eval",
  "self",
  "window",
  "Function",
];
const guardedNames = [
  ...Object.keys(allowedMembers),
  ...moduleLoaders,
  ...refusedNames,
];

const fileModule =
  /^(?:node:)?(?:fs(?:\/|$|\?)|module(?:\/|$|\?))|^bun(?::|$|\?)|^file:/i;

function moduleNameFault(specifier: ts.Node | undefined): string | null {
  if (specifier === undefined || !ts.isStringLiteralLike(specifier))
    return "a module name that is not a plain string";
  return fileModule.test(specifier.text)
    ? `the file or Bun module ${specifier.text}`
    : null;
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
  const members = allowedMembers[name];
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
    return node.moduleSpecifier === undefined
      ? null
      : moduleNameFault(node.moduleSpecifier);
  if (ts.isExternalModuleReference(node))
    return moduleNameFault(node.expression);
  if (
    ts.isCallExpression(node) &&
    node.expression.kind === ts.SyntaxKind.ImportKeyword
  )
    return moduleNameFault(node.arguments[0]);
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
