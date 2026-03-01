export const callsExtractor = {
  name: "calls",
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
      const fnDecl = file
        .getFunctions()
        .find((f) => f.getStartLineNumber() === fnNode.startLine);
      if (!fnDecl) return;

      const body = fnDecl.getBody();
      if (!body) return;

      const calls = body.getDescendantsOfKind(ctx.SyntaxKind.CallExpression);

      calls.forEach((callExpr) => {
        const sig = ctx.checker.getResolvedSignature(callExpr);
        if (sig) {
          const decl = sig.getDeclaration();
          const target = ctx.resolveDeclarationFromNode(decl);
          const toId = ctx.addNodeFromDeclaration(target);
          if (toId) {
            ctx.addEdge(rootId, toId);
            return;
          }
        }

        let symbol = callExpr.getExpression().getSymbol();
        if (!symbol) return;
        if (symbol.isAlias && symbol.isAlias()) {
          const aliased = symbol.getAliasedSymbol();
          if (aliased) symbol = aliased;
        }

        const declarations = symbol.getDeclarations();
        declarations.forEach((decl) => {
          const target = ctx.resolveDeclarationFromNode(decl);
          const toId = ctx.addNodeFromDeclaration(target);
          if (toId) ctx.addEdge(rootId, toId);
        });
      });
    });
  },
};
