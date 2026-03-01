import { Project } from "ts-morph";
import { getProjectOptions } from "./config.js";
import { createAnalyzeGraphFromEntryUseCase } from "./usecases/analyzeGraphFromEntry.js";

export { runAnalysis } from "./runAnalysis.js";

export function createAnalyzer(options = {}) {
  const project = new Project(getProjectOptions(options));
  const analyzeGraphFromEntry = createAnalyzeGraphFromEntryUseCase({
    project,
    defaults: options,
  });

  return {
    analyzeGraphFromEntry,
    // Backward-compatible alias.
    analyzeProjectGraph: analyzeGraphFromEntry,
  };
}
