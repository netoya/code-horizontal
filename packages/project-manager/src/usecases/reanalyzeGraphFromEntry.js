import { computeWatchSet } from "../domain/state.js";

export function createReanalyzeGraphFromEntryUseCase({ state, analyzer, emit }) {
  return function reanalyzeGraphFromEntry() {
    try {
      const output = analyzer.analyzeGraphFromEntry();
      state.lastGraph = output.result;
      state.analysisRelatedFiles = output.relatedFiles;
      state.currentWatchSet = computeWatchSet(state);

      emit({ type: "watchset.updated", paths: [...state.currentWatchSet] });
      emit({ type: "graph.updated", graph: output.result });

      return output;
    } catch (error) {
      emit({
        type: "analysis.failed",
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  };
}
