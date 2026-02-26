export const rootsExtractor = {
  name: "roots",
  enabled: true,
  run(ctx) {
    const sourceFile = ctx.project.getSourceFile(ctx.entryFile);
    if (!sourceFile) return;

    const internalFunctions = sourceFile.getFunctions();
    internalFunctions.forEach((fn) => {
      const id = ctx.addNodeFromDeclaration(fn);
      if (!id) return;
      ctx.roots.push(id);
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
        if (!exportedFn) return;
        const id = ctx.addNodeFromDeclaration(exportedFn);
        if (!id) return;
        ctx.roots.push(id);
      });
    });
  },
};
