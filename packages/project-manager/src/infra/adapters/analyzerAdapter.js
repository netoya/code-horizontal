import { createAnalyzer } from "@code-horizontal-editor/analyzer";

export function createAnalyzerAdapter(options = {}) {
  const analyzer = createAnalyzer(options);

  return {
    analyzeGraphFromEntry: (input) =>
      analyzer.analyzeGraphFromEntry({ forceRefresh: true, ...(input ?? {}) }),
    getProjectGraph: () => analyzer.getProjectGraph(),
    getFileGraph: (filePath) => analyzer.getFileGraph({ filePath }),
    hasFileInfo: (filePath) => analyzer.hasFileInfo({ filePath }),
  };
}
