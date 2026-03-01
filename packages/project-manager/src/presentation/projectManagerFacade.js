import fs from "fs";
import path from "path";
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

  function resolveTsConfigPath(projectRoot) {
    const tsConfig = path.resolve(projectRoot, "tsconfig.json");
    if (fs.existsSync(tsConfig)) return tsConfig;

    const jsConfig = path.resolve(projectRoot, "jsconfig.json");
    if (fs.existsSync(jsConfig)) return jsConfig;

    return null;
  }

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

  function setProjectRoot({ path }) {
    if (!path) return;
    state.projectRoot = path;
    state.tsConfigPath = resolveTsConfigPath(path);
  }

  function reanalyzeFromEntry() {
    return reanalyzeGraphFromEntry({
      cwd: state.projectRoot,
      tsConfigPath: state.tsConfigPath,
    });
  }

  function reanalyzeFromFile({ path }) {
    if (!path) return null;
    state.activeFile = path;
    state.openFiles.add(path);
    return reanalyzeGraphFromEntry({
      entryFile: path,
      cwd: state.projectRoot,
      tsConfigPath: state.tsConfigPath,
      forceRefresh: true,
      emitGraphUpdated: false,
      persistAsMainSnapshot: false,
    });
  }

  function getState() {
    return snapshotState(state);
  }

  function getProjectGraph() {
    if (typeof analyzerPort.getProjectGraph !== "function") {
      return null;
    }
    return analyzerPort.getProjectGraph();
  }

  function getFileGraph({ path }) {
    if (!path || typeof analyzerPort.getFileGraph !== "function") {
      return null;
    }
    return analyzerPort.getFileGraph(path);
  }

  function hasFileInfo({ path }) {
    if (!path || typeof analyzerPort.hasFileInfo !== "function") {
      return false;
    }
    return analyzerPort.hasFileInfo(path);
  }

  return {
    openFile,
    closeFile,
    setActiveFile,
    setProjectRoot,
    reanalyzeFromEntry,
    reanalyzeFromFile,
    // Backward-compatible alias.
    reanalyze: reanalyzeFromEntry,
    onExternalFileChanged,
    getState,
    getProjectGraph,
    getFileGraph,
    hasFileInfo,
    subscribe,
  };
}
