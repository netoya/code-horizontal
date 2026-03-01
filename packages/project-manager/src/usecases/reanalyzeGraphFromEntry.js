import { computeWatchSet } from "../domain/state.js";

export function createReanalyzeGraphFromEntryUseCase({ state, analyzer, emit }) {
  return function reanalyzeGraphFromEntry(input = {}) {
    try {
      const output = analyzer.analyzeGraphFromEntry(input);
      const shouldPersistAsMainSnapshot = input.persistAsMainSnapshot !== false;
      if (shouldPersistAsMainSnapshot) {
        state.lastGraph = output.result;
      }
      state.analysisRelatedFiles = output.relatedFiles;
      state.currentWatchSet = computeWatchSet(state);
      const shouldEmitGraphUpdated = input.emitGraphUpdated !== false;

      emit({ type: "watchset.updated", paths: [...state.currentWatchSet] });
      if (shouldEmitGraphUpdated) {
        emit({ type: "graph.updated", graph: output.result });
      }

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
