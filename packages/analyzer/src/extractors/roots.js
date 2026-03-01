export const rootsExtractor = {
  name: "roots",
  enabled: true,
  run(ctx) {
    const sourceFile = ctx.project.getSourceFile(ctx.entryFile);
    if (!sourceFile) return;
    const addedRoots = new Set();

    function addRootFromDeclaration(decl) {
      const id = ctx.addNodeFromDeclaration(decl);
      if (!id || addedRoots.has(id)) return;
      addedRoots.add(id);
      ctx.roots.push(id);
    }

    sourceFile.getFunctions().forEach((fn) => {
      addRootFromDeclaration(fn);
    });

    sourceFile
      .getVariableDeclarations()
      .filter((decl) => {
        const init = decl.getInitializer();
        return (
          init &&
          (ctx.Node.isArrowFunction(init) || ctx.Node.isFunctionExpression(init))
        );
      })
      .forEach((decl) => {
        addRootFromDeclaration(decl);
      });

    sourceFile
      .getDescendantsOfKind(ctx.SyntaxKind.MethodDeclaration)
      .forEach((methodDecl) => {
        addRootFromDeclaration(methodDecl);
      });

    sourceFile.getImportDeclarations().forEach((importDecl) => {
      const modulePath = importDecl.getModuleSpecifierValue();
      const resolvedPath = ctx.config.resolveLocalImport(
        ctx.entryFile,
        modulePath,
      );
      if (!resolvedPath) return;

      const importedFile =
        ctx.project.getSourceFile(resolvedPath) ||
        ctx.project.addSourceFileAtPathIfExists(resolvedPath);

      if (!importedFile) return;

      importDecl.getNamedImports().forEach((namedImport) => {
        const name = namedImport.getName();
        const exportedFn = importedFile.getFunction(name);
        if (exportedFn) {
          addRootFromDeclaration(exportedFn);
          return;
        }

        const exportedVar = importedFile.getVariableDeclaration(name);
        if (exportedVar) {
          const init = exportedVar.getInitializer();
          if (
            init &&
            (ctx.Node.isArrowFunction(init) || ctx.Node.isFunctionExpression(init))
          ) {
            addRootFromDeclaration(exportedVar);
          }
        }
      });
    });
  },
};
