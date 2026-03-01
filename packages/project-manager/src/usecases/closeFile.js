import { computeWatchSet } from "../domain/state.js";

export function createCloseFileUseCase({ state, emit }) {
  return function closeFile({ path }) {
    if (!path) return;

    state.openFiles.delete(path);
    if (state.activeFile === path) {
      state.activeFile = null;
    }

    state.currentWatchSet = computeWatchSet(state);
    emit({ type: "watchset.updated", paths: [...state.currentWatchSet] });
  };
}
