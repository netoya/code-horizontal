import { computeWatchSet } from "../domain/state.js";

export function createOpenFileUseCase({ state, emit }) {
  return function openFile({ path }) {
    if (!path) return;

    state.openFiles.add(path);
    if (!state.activeFile) {
      state.activeFile = path;
    }

    state.currentWatchSet = computeWatchSet(state);
    emit({ type: "watchset.updated", paths: [...state.currentWatchSet] });
  };
}
