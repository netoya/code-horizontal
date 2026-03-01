import { createAnalyzer } from "@code-horizontal-editor/analyzer";

export function createAnalyzerAdapter(options = {}) {
  let currentContext = {
    cwd: options.cwd ?? process.cwd(),
    tsConfigPath: options.tsConfigPath ?? null,
  };
  let analyzer = createAnalyzer({
    ...options,
    cwd: currentContext.cwd,
    tsConfigPath: currentContext.tsConfigPath ?? undefined,
  });

  function ensureAnalyzerContext(input = {}) {
    const nextCwd = input.cwd ?? currentContext.cwd;
    const nextTsConfigPath = input.tsConfigPath ?? currentContext.tsConfigPath;
    const changed =
      nextCwd !== currentContext.cwd ||
      nextTsConfigPath !== currentContext.tsConfigPath;

    if (!changed) return;

    currentContext = {
      cwd: nextCwd,
      tsConfigPath: nextTsConfigPath,
    };
    analyzer = createAnalyzer({
      ...options,
      cwd: currentContext.cwd,
      tsConfigPath: currentContext.tsConfigPath ?? undefined,
    });
  }

  return {
    analyzeGraphFromEntry: (input) => {
      ensureAnalyzerContext(input ?? {});
      return analyzer.analyzeGraphFromEntry({
        forceRefresh: true,
        ...(input ?? {}),
      });
    },
    getProjectGraph: () => analyzer.getProjectGraph(),
    getFileGraph: (filePath) => analyzer.getFileGraph({ filePath }),
    hasFileInfo: (filePath) => analyzer.hasFileInfo({ filePath }),
  };
}
