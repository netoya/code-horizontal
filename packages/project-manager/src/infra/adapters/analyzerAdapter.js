import { createAnalyzer } from "@code-horizontal-editor/analyzer";

export function createAnalyzerAdapter(options = {}) {
  const analyzer = createAnalyzer(options);

  return {
    analyzeGraphFromEntry: (input) => analyzer.analyzeGraphFromEntry(input),
  };
}
