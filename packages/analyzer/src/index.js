import { Project } from "ts-morph";
import { getProjectOptions } from "./config.js";
import { createAnalyzeGraphFromEntryUseCase } from "./usecases/analyzeGraphFromEntry.js";
import { createProjectGraphStore } from "./projectGraphStore.js";

export { runAnalysis } from "./runAnalysis.js";

export function createAnalyzer(options = {}) {
  const project = new Project(getProjectOptions(options));
  const projectGraphStore = createProjectGraphStore();
  const analyzeGraphFromEntry = createAnalyzeGraphFromEntryUseCase({
    project,
    projectGraphStore,
    defaults: options,
  });

  return {
    analyzeGraphFromEntry,
    getProjectGraph: () => projectGraphStore.getSnapshot(),
    getEntrypointGraph: ({ entryFile }) =>
      projectGraphStore.getEntrypointGraph(entryFile),
    getFileGraph: ({ filePath }) => projectGraphStore.getFileGraph(filePath),
    hasFileInfo: ({ filePath }) => projectGraphStore.hasFileInfo(filePath),
    // Backward-compatible alias.
    analyzeProjectGraph: analyzeGraphFromEntry,
  };
}
