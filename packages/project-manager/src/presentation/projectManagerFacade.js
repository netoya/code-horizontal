import { createInitialState, snapshotState } from "../domain/state.js";
import { createEmitter } from "../domain/events.js";
import { createOpenFileUseCase } from "../usecases/openFile.js";
import { createCloseFileUseCase } from "../usecases/closeFile.js";
import { createReanalyzeGraphFromEntryUseCase } from "../usecases/reanalyzeGraphFromEntry.js";
import { createOnExternalFileChangedUseCase } from "../usecases/onExternalFileChanged.js";
import { createAnalyzerAdapter } from "../infra/adapters/analyzerAdapter.js";

export function createProjectManager({ analyzer } = {}) {
  const state = createInitialState();
  const { emit, subscribe } = createEmitter();
  const analyzerPort = analyzer ?? createAnalyzerAdapter();

  const openFile = createOpenFileUseCase({ state, emit });
  const closeFile = createCloseFileUseCase({ state, emit });
  const reanalyzeGraphFromEntry = createReanalyzeGraphFromEntryUseCase({
    state,
    analyzer: analyzerPort,
    emit,
  });
  const onExternalFileChanged = createOnExternalFileChangedUseCase({
    emit,
    reanalyzeGraphFromEntry,
  });

  function setActiveFile({ path }) {
    state.activeFile = path ?? null;
  }

  function reanalyzeFromEntry() {
    return reanalyzeGraphFromEntry();
  }

  function getState() {
    return snapshotState(state);
  }

  return {
    openFile,
    closeFile,
    setActiveFile,
    reanalyzeFromEntry,
    // Backward-compatible alias.
    reanalyze: reanalyzeFromEntry,
    onExternalFileChanged,
    getState,
    subscribe,
  };
}
