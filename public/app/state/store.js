export const state = {
  lastData: null,
  selectedId: null,
  monacoReady: false,
  pendingData: null,
  rootBlocksById: new Map(),
  rootEditorsById: new Map(),
};

export function setLastData(data) {
  state.lastData = data;
}

export function getLastData() {
  return state.lastData;
}

export function setSelectedId(id) {
  state.selectedId = id;
}

export function getSelectedId() {
  return state.selectedId;
}

export function setMonacoReady(ready) {
  state.monacoReady = Boolean(ready);
}

export function isMonacoReady() {
  return state.monacoReady;
}

export function setPendingData(data) {
  state.pendingData = data;
}

export function consumePendingData() {
  const pending = state.pendingData;
  state.pendingData = null;
  return pending;
}

export function clearRootIndexes() {
  state.rootBlocksById.clear();
  state.rootEditorsById.clear();
}

export function setRootBlock(rootId, blockEl) {
  state.rootBlocksById.set(rootId, blockEl);
}

export function getRootBlock(rootId) {
  return state.rootBlocksById.get(rootId) || null;
}

export function setRootEditor(rootId, editor) {
  state.rootEditorsById.set(rootId, editor);
}

export function getRootEditor(rootId) {
  return state.rootEditorsById.get(rootId) || null;
}
