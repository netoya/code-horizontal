import { Node, SyntaxKind } from "ts-morph";

export function buildGraph(project, entryFile, config, extractors) {
  const nodes = {};
  const edges = [];
  const roots = [];
  const edgeSeen = new Set();
  const checker = project.getTypeChecker();

  function makeFunctionId(filePath, startLine, name) {
    const safeName = name || "anonymous";
    return `${filePath}#L${startLine}:${safeName}`;
  }

  function isAllowedPath(filePath) {
    return config.ALLOWED_PATH_SEGMENTS.some((seg) => filePath.includes(seg));
  }

  function getKindFromDeclaration(decl) {
    if (Node.isFunctionDeclaration(decl)) return "function";
    if (Node.isMethodDeclaration(decl)) return "method";
    if (Node.isVariableDeclaration(decl)) {
      const init = decl.getInitializer();
      if (Node.isArrowFunction(init)) return "arrow";
      if (Node.isFunctionExpression(init)) return "functionExpr";
      if (Node.isCallExpression(init)) return "wrapped";
    }
    return null;
  }

  function addNodeFromDeclaration(decl) {
    if (!decl) return null;
    const kind = getKindFromDeclaration(decl);
    if (!kind) return null;
    const filePath = decl.getSourceFile().getFilePath();
    if (!isAllowedPath(filePath)) return null;

    const name = decl.getName ? decl.getName() || "anonymous" : "anonymous";
    const startLine = decl.getStartLineNumber();
    const endLine = decl.getEndLineNumber();
    const id = makeFunctionId(filePath, startLine, name);

    if (!nodes[id]) {
      let codeText = "";
      if (config.INCLUDE_CODE) {
        if (Node.isVariableDeclaration(decl)) {
          const parent = decl.getVariableStatement
            ? decl.getVariableStatement()
            : null;
          codeText = parent ? parent.getText() : decl.getText();
        } else {
          codeText = decl.getText();
        }
      }
      nodes[id] = {
        id,
        name,
        file: filePath,
        startLine,
        endLine,
        kind,
        ...(config.INCLUDE_CODE ? { code: codeText } : {}),
      };
    }

    return id;
  }

  function declarationKey(decl) {
    const file = decl.getSourceFile().getFilePath();
    return `${file}:${decl.getPos()}:${decl.getKindName()}`;
  }

  function resolveFromSymbol(symbol, seen) {
    if (!symbol) return null;
    let current = symbol;
    if (current.isAlias && current.isAlias()) {
      const aliased = current.getAliasedSymbol();
      if (aliased) current = aliased;
    }
    const declarations = current.getDeclarations();
    for (const candidate of declarations) {
      const resolved = resolveDeclarationFromNode(candidate, seen);
      if (resolved) return resolved;
    }
    return null;
  }

  function resolveFromExpression(expr, seen) {
    if (!expr) return null;
    if (Node.isIdentifier(expr)) {
      return resolveFromSymbol(expr.getSymbol(), seen);
    }

    if (Node.isArrowFunction(expr) || Node.isFunctionExpression(expr)) {
      return expr;
    }

    if (Node.isCallExpression(expr)) {
      const args = expr.getArguments();
      for (const arg of args) {
        const resolved = resolveFromExpression(arg, seen);
        if (resolved) return resolved;
      }
    }

    return null;
  }

  function resolveDeclarationFromNode(decl, seen = new Set()) {
    if (!decl) return null;
    const key = declarationKey(decl);
    if (seen.has(key)) return null;
    seen.add(key);

    if (Node.isFunctionDeclaration(decl)) return decl;
    if (Node.isMethodDeclaration(decl)) return decl;
    if (Node.isVariableDeclaration(decl)) {
      const init = decl.getInitializer();
      if (
        init &&
        (Node.isArrowFunction(init) || Node.isFunctionExpression(init))
      ) {
        return decl;
      }
      if (Node.isCallExpression(init)) {
        return decl;
      }
    }

    if (Node.isExportAssignment(decl)) {
      const resolved = resolveFromExpression(decl.getExpression(), seen);
      return resolveDeclarationFromNode(resolved, seen);
    }

    if (Node.isExportSpecifier(decl)) {
      const targetDeclarations = decl.getLocalTargetDeclarations
        ? decl.getLocalTargetDeclarations()
        : [];
      for (const target of targetDeclarations) {
        const resolved = resolveDeclarationFromNode(target, seen);
        if (resolved) return resolved;
      }
    }

    if (
      Node.isImportSpecifier(decl) ||
      Node.isImportClause(decl) ||
      Node.isNamespaceImport(decl) ||
      Node.isImportEqualsDeclaration(decl)
    ) {
      return resolveFromSymbol(decl.getSymbol ? decl.getSymbol() : null, seen);
    }

    if (Node.isBindingElement(decl)) {
      return resolveFromSymbol(decl.getSymbol ? decl.getSymbol() : null, seen);
    }

    return null;
  }

  function addEdge(fromId, toId) {
    if (!fromId || !toId) return;
    const key = `${fromId}=>${toId}`;
    if (edgeSeen.has(key)) return;
    edgeSeen.add(key);
    edges.push({ from: fromId, to: toId, kind: "call" });
  }

  const context = {
    project,
    entryFile,
    config,
    nodes,
    edges,
    roots,
    checker,
    addNodeFromDeclaration,
    resolveDeclarationFromNode,
    addEdge,
    SyntaxKind,
    Node,
  };

  extractors
    .filter((ex) => ex.enabled)
    .forEach((ex) => {
      ex.run(context);
    });

  return {
    nodes,
    edges,
    roots,
    includeCode: config.INCLUDE_CODE,
  };
}
