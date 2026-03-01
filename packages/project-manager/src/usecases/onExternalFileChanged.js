export function createOnExternalFileChangedUseCase({
  emit,
  reanalyzeGraphFromEntry,
}) {
  return function onExternalFileChanged({ path, type }) {
    emit({ type: "file.changed", path, changeType: type });
    return reanalyzeGraphFromEntry();
  };
}
