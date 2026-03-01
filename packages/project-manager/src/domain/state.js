export function createInitialState() {
  return {
    openFiles: new Set(),
    activeFile: null,
    analysisRelatedFiles: [],
    currentWatchSet: [],
    lastGraph: null,
  };
}

export function snapshotState(state) {
  return {
    openFiles: Array.from(state.openFiles),
    activeFile: state.activeFile,
    analysisRelatedFiles: [...state.analysisRelatedFiles],
    currentWatchSet: [...state.currentWatchSet],
    lastGraph: state.lastGraph,
  };
}

export function computeWatchSet(state) {
  const next = new Set([...state.analysisRelatedFiles, ...state.openFiles]);
  return Array.from(next).sort();
}
