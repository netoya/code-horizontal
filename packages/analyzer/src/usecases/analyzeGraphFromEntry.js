import {
  DEFAULT_ALLOWED_PATH_SEGMENTS,
  DEFAULT_ENABLED_EXTRACTORS,
  DEFAULT_INCLUDE_CODE,
  SCRIPT_EXTS,
  getEntryFile,
  resolveLocalImport,
} from "../config.js";
import { runAnalysis } from "../runAnalysis.js";

export function createAnalyzeGraphFromEntryUseCase({
  project,
  projectGraphStore,
  defaults = {},
}) {
  function resetProject() {
    project.getSourceFiles().forEach((sourceFile) => project.removeSourceFile(sourceFile));
  }

  function collectRelatedFiles(initialEntryFile, resolver) {
    const stack = [initialEntryFile];
    const seen = new Set();

    while (stack.length > 0) {
      const filePath = stack.pop();
      if (seen.has(filePath)) continue;
      seen.add(filePath);

      const sourceFile = project.addSourceFileAtPathIfExists(filePath);
      if (!sourceFile) continue;

      sourceFile.getImportDeclarations().forEach((importDeclaration) => {
        const modulePath = importDeclaration.getModuleSpecifierValue();
        const resolvedImport = resolver(filePath, modulePath);
        if (resolvedImport) stack.push(resolvedImport);
      });
    }

    return Array.from(seen);
  }

  return function analyzeGraphFromEntry({
    entryFile,
    includeCode = defaults.includeCode ?? DEFAULT_INCLUDE_CODE,
    allowedPathSegments =
      defaults.allowedPathSegments ?? DEFAULT_ALLOWED_PATH_SEGMENTS,
    enabledExtractors = defaults.enabledExtractors ?? DEFAULT_ENABLED_EXTRACTORS,
    cwd = defaults.cwd ?? process.cwd(),
    tsConfigPath = defaults.tsConfigPath,
    forceRefresh = false,
  } = {}) {
    const resolvedEntryFile = getEntryFile({ cwd, entryFile });
    const resolveImportWithContext = (fromFile, modulePath) =>
      resolveLocalImport(fromFile, modulePath, { cwd, tsConfigPath });
    const shouldUseCached =
      !forceRefresh && projectGraphStore.hasEntrypoint(resolvedEntryFile);

    if (shouldUseCached) {
      return {
        result: projectGraphStore.getEntrypointGraph(resolvedEntryFile),
        relatedFiles: projectGraphStore.getEntrypointRelatedFiles(
          resolvedEntryFile,
        ),
      };
    }

    resetProject();

    const relatedFiles = collectRelatedFiles(
      resolvedEntryFile,
      resolveImportWithContext,
    );
    const sourceFile = project.getSourceFile(resolvedEntryFile);
    const mainCode = sourceFile ? sourceFile.getFullText() : "";

    const graphConfig = {
      SCRIPT_EXTS,
      ALLOWED_PATH_SEGMENTS: allowedPathSegments,
      INCLUDE_CODE: includeCode,
      enabledExtractors,
      resolveLocalImport: resolveImportWithContext,
    };

    const graph = runAnalysis(project, resolvedEntryFile, graphConfig);
    const mainFile = {
      path: resolvedEntryFile,
      ...(includeCode ? { code: mainCode } : {}),
    };

    projectGraphStore.mergeGraph({
      entryFile: resolvedEntryFile,
      mainFile,
      graph,
      relatedFiles,
    });

    return {
      result: {
        mainFile,
        ...graph,
      },
      relatedFiles,
    };
  };
}
