export const jsxExtractor = {
  name: "jsx",
  enabled: true,
  run(ctx) {
    const sourceFile = ctx.project.getSourceFile(ctx.entryFile);
    if (!sourceFile) return;

    const roots = [...ctx.roots];
    roots.forEach((rootId) => {
      const fnNode = ctx.nodes[rootId];
      if (!fnNode) return;
      const file = ctx.project.getSourceFile(fnNode.file);
      if (!file) return;
      const declaration = resolveRootDeclaration(file, fnNode);
      const body = getDeclarationBody(declaration);
      if (!body) return;

      const jsxOpenings = body.getDescendantsOfKind(
        ctx.SyntaxKind.JsxSelfClosingElement,
      );
      const jsxElements = body.getDescendantsOfKind(
        ctx.SyntaxKind.JsxOpeningElement,
      );

      function resolveSymbolToTargets(symbol) {
        if (!symbol) return [];
        if (symbol.isAlias && symbol.isAlias()) {
          const aliased = symbol.getAliasedSymbol();
          if (aliased) symbol = aliased;
        }
        return symbol.getDeclarations();
      }

      function handleJsxTagName(tagName) {
        if (!tagName) return;
        if (!ctx.Node.isIdentifier(tagName)) return;
        const text = tagName.getText();
        if (!text || text[0] !== text[0].toUpperCase()) return;
        const symbol = tagName.getSymbol();
        const declarations = resolveSymbolToTargets(symbol);
        declarations.forEach((decl) => {
          const target = ctx.resolveDeclarationFromNode(decl);
          const toId = ctx.addNodeFromDeclaration(target);
          if (toId) ctx.addEdge(rootId, toId);
        });
      }

      jsxOpenings.forEach((jsx) => {
        handleJsxTagName(jsx.getTagNameNode());
      });

      jsxElements.forEach((jsx) => {
        handleJsxTagName(jsx.getTagNameNode());
      });
    });

    function resolveRootDeclaration(file, node) {
      const functionDecl = file
        .getFunctions()
        .find((f) => f.getStartLineNumber() === node.startLine);
      if (functionDecl) return functionDecl;

      const variableDecl = file
        .getVariableDeclarations()
        .find((decl) => decl.getStartLineNumber() === node.startLine);
      if (variableDecl) return variableDecl;

      const methodDecl = file
        .getDescendantsOfKind(ctx.SyntaxKind.MethodDeclaration)
        .find((method) => method.getStartLineNumber() === node.startLine);
      if (methodDecl) return methodDecl;

      return null;
    }

    function getDeclarationBody(declaration) {
      if (!declaration) return null;
      if (
        ctx.Node.isFunctionDeclaration(declaration) ||
        ctx.Node.isMethodDeclaration(declaration)
      ) {
        return declaration.getBody();
      }
      if (ctx.Node.isVariableDeclaration(declaration)) {
        const init = declaration.getInitializer();
        if (init && (ctx.Node.isArrowFunction(init) || ctx.Node.isFunctionExpression(init))) {
          return init.getBody();
        }
      }
      return null;
    }
  },
};
