import {
  clearNodeIndexes,
  clearRootIndexes,
  getLastData,
  getRootBlock,
  getRootEditor,
  getSelectedId,
  getNodeEditor,
  setLastData,
  setNodeBlock,
  setNodeEditor,
  setRootBlock,
  setRootEditor,
  setSelectedId,
} from "../state/store.js";
import { focusNode, getNodeForEditorPosition } from "../navigation/symbolNavigator.js";

export function createRenderers({
  editorFactory,
  modelRegistry,
  monaco,
  analyzeFromFile,
  onVisibleFilesChanged,
}) {
  let hoveredBlock = null;
  const rootNodeIds = new Set();
  const detailNodeIds = new Set();
  const detailBlocksById = new Map();
  const panelContentByLevel = new Map();
  const panelNodeIdsByLevel = new Map();
  const selectedNodeByLevel = new Map();

  function setPanelNodes(level, nodeIds) {
    panelNodeIdsByLevel.set(level, new Set(nodeIds));
  }

  function getPanelNodeIds(level) {
    if (!panelNodeIdsByLevel.has(level)) {
      panelNodeIdsByLevel.set(level, new Set());
    }
    return panelNodeIdsByLevel.get(level);
  }

  function registerBasePanels() {
    const rootsContent = document.getElementById("functions");
    const detailsContent = document.getElementById("detailsContent");
    if (rootsContent) panelContentByLevel.set(1, rootsContent);
    if (detailsContent) panelContentByLevel.set(2, detailsContent);
    setPanelNodes(1, []);
    setPanelNodes(2, []);
  }

  function getMaxLevel() {
    let max = 0;
    panelContentByLevel.forEach((_, level) => {
      if (level > max) max = level;
    });
    return max;
  }

  function createDepthPanel(level) {
    const panel = document.createElement("div");
    panel.className = "depth-panel";
    panel.style.width = "33.3333vw";
    panel.style.minWidth = "650px";
    panel.style.padding = "20px";
    panel.style.overflow = "auto";
    panel.style.height = "100vh";
    panel.style.boxSizing = "border-box";
    panel.style.background = "#141414";
    panel.style.color = "#fff";
    panel.style.borderLeft = "1px solid #222";

    const title = document.createElement("h3");
    title.textContent = `Depth ${level + 1}`;
    panel.appendChild(title);

    const content = document.createElement("div");
    content.id = `depthContent${level}`;
    panel.appendChild(content);

    document.body.appendChild(panel);
    panelContentByLevel.set(level, content);
    setPanelNodes(level, []);

    const parentSelected = selectedNodeByLevel.get(level - 1);
    if (parentSelected) {
      renderRelatedFunctionsIntoLevel(parentSelected, level);
    }

    publishVisibleFiles();
  }

  function addDepthPanel() {
    const nextLevel = getMaxLevel() + 1;
    createDepthPanel(nextLevel);
  }

  function clearPanelsFromLevel(startLevel) {
    for (let level = startLevel; level <= getMaxLevel(); level += 1) {
      const content = panelContentByLevel.get(level);
      if (!content) continue;
      content.innerHTML = "";
      setPanelNodes(level, []);
      if (level === 2) {
        detailNodeIds.clear();
        detailBlocksById.clear();
      }
    }
  }

  registerBasePanels();
  const addPanelButton = document.getElementById("addDepthPanelBtn");
  if (addPanelButton) {
    addPanelButton.addEventListener("click", addDepthPanel);
  }

  window.addEventListener("blur", () => {
    setDefinitionHoverBlock(null);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      setDefinitionHoverBlock(null);
    }
  });

  function syncBlockBorder(block) {
    if (!block) return;
    if (block.dataset.editorFocused === "1") {
      block.style.borderColor = "#16a34a";
      return;
    }
    if (block.dataset.definitionHover === "1") {
      block.style.borderColor = "#ff9800";
      return;
    }
    block.style.borderColor = "transparent";
  }

  function setDefinitionHoverBlock(block) {
    if (hoveredBlock === block) return;

    if (hoveredBlock) {
      hoveredBlock.dataset.definitionHover = "0";
      syncBlockBorder(hoveredBlock);
    }

    hoveredBlock = block || null;

    if (hoveredBlock) {
      hoveredBlock.dataset.definitionHover = "1";
      syncBlockBorder(hoveredBlock);
    }
  }

  function getTargetNodeIdForColumn(editor, position, sourceFilename, targetColumn) {
    if (!targetColumn) return null;
    const nodeId = getNodeForEditorPosition(editor, position, sourceFilename);
    if (!nodeId) return null;
    if (targetColumn === "roots") {
      return rootNodeIds.has(nodeId) ? nodeId : null;
    }
    if (targetColumn === "details") {
      return detailNodeIds.has(nodeId) ? nodeId : null;
    }
    return null;
  }

  function getTargetBlockForColumn(nodeId, targetColumn) {
    if (!nodeId || !targetColumn) return null;
    if (targetColumn === "roots") {
      return getRootBlock(nodeId);
    }
    if (targetColumn === "details") {
      return detailBlocksById.get(nodeId) || null;
    }
    return null;
  }

  function navigateEditorToPanel(editor, position, sourceFilename, targetColumn) {
    const nodeId = getTargetNodeIdForColumn(
      editor,
      position,
      sourceFilename,
      targetColumn,
    );
    if (!nodeId) return false;
    focusNode(nodeId, { renderRelatedFunctions });
    return true;
  }

  function attachDefinitionTracking(
    editor,
    sourceFilename,
    targetColumn,
    withNavigation = false,
  ) {
    editor.onDidChangeCursorPosition((event) => {
      const pos = event && event.position;
      if (!pos) {
        setDefinitionHoverBlock(null);
        return;
      }
      const nodeId = getTargetNodeIdForColumn(
        editor,
        pos,
        sourceFilename,
        targetColumn,
      );
      const block = getTargetBlockForColumn(nodeId, targetColumn);
      setDefinitionHoverBlock(block);
    });

    editor.onDidBlurEditorText(() => {
      setDefinitionHoverBlock(null);
    });

    if (!withNavigation) return;

    editor.onMouseDown((event) => {
      const pos = event.target && event.target.position;
      if (!pos) return;

      const browserEvent = event.event;
      const isDefinitionClick =
        !!browserEvent && (browserEvent.ctrlKey || browserEvent.metaKey);
      if (!isDefinitionClick) return;

      const handled = navigateEditorToPanel(
        editor,
        pos,
        sourceFilename,
        targetColumn,
      );
      if (handled && typeof browserEvent.preventDefault === "function") {
        browserEvent.preventDefault();
      }
    });

    editor.addAction({
      id: "cascade.goToDefinitionPanel",
      label: "Go to Definition",
      keybindings: [monaco.KeyCode.F12],
      contextMenuGroupId: "navigation",
      contextMenuOrder: 1.1,
      run: () => {
        const pos = editor.getPosition();
        if (!pos) return null;
        const handled = navigateEditorToPanel(
          editor,
          pos,
          sourceFilename,
          targetColumn,
        );
        if (!handled) {
          editor.trigger("keyboard", "editor.action.revealDefinition", {});
        }
        return null;
      },
    });
  }

  function renderRelatedFunctionsIntoLevel(selectedRootId, level = 2) {
    const container = panelContentByLevel.get(level);
    if (!container) return;
    container.innerHTML = "";
    setPanelNodes(level, []);
    if (level === 2) {
      detailNodeIds.clear();
      detailBlocksById.clear();
    }

    const lastData = getLastData();
    if (!lastData) return;

    const nodes = lastData.nodes || {};
    const edges = lastData.edges || [];
    const related = edges.filter((e) => e.from === selectedRootId);

    if (related.length === 0) {
      const empty = document.createElement("div");
      empty.className = "breadcrumb";
      empty.textContent = "No related functions found.";
      container.appendChild(empty);
      return;
    }

    const levelNodeIds = getPanelNodeIds(level);
    levelNodeIds.clear();

    related.forEach((edge) => {
      const fn = nodes[edge.to];
      if (!fn) return;
      const filename = fn.file || "code.txt";
      const block = editorFactory.createCodeEditor({
        text: fn.code || "",
        filename,
        startLine: fn.startLine,
        endLine: fn.endLine,
        fnName: fn.name,
        onEditorReady: (editor) => {
          attachDefinitionTracking(editor, filename, null, false);
          setNodeEditor(edge.to, editor);
        },
      });
      block.style.cursor = "pointer";
      block.addEventListener("click", () => {
        void drillDownFromNode(edge.to, level, nodes);
      });
      setNodeBlock(edge.to, block);
      levelNodeIds.add(edge.to);
      if (level === 2) {
        detailNodeIds.add(edge.to);
        detailBlocksById.set(edge.to, block);
      }
      container.appendChild(
        block,
      );
    });
    publishVisibleFiles();
  }

  function renderRelatedFunctions(selectedRootId) {
    selectedNodeByLevel.set(1, selectedRootId);
    renderRelatedFunctionsIntoLevel(selectedRootId, 2);
  }

  function mergeGraphData(currentData, nextGraph) {
    if (!currentData) return nextGraph;
    if (!nextGraph) return currentData;

    const mergedNodes = {
      ...(currentData.nodes || {}),
      ...(nextGraph.nodes || {}),
    };

    const mergedEdges = [];
    const edgeKeys = new Set();
    const allEdges = [...(currentData.edges || []), ...(nextGraph.edges || [])];
    allEdges.forEach((edge) => {
      const key = `${edge.from}=>${edge.to}:${edge.kind || "call"}`;
      if (edgeKeys.has(key)) return;
      edgeKeys.add(key);
      mergedEdges.push(edge);
    });

    return {
      ...currentData,
      nodes: mergedNodes,
      edges: mergedEdges,
      includeCode:
        typeof currentData.includeCode === "boolean"
          ? currentData.includeCode
          : nextGraph.includeCode,
    };
  }

  async function drillDownFromNode(nodeId, sourceLevel, nodes) {
    const node = nodes[nodeId];
    selectedNodeByLevel.set(sourceLevel, nodeId);
    clearPanelsFromLevel(sourceLevel + 1);

    if (!node || !node.file || typeof analyzeFromFile !== "function") {
      if (nodeId) {
        setSelectedId(nodeId);
        renderRelatedFunctionsIntoLevel(nodeId, sourceLevel + 1);
      }
      return;
    }

    try {
      const payload = await analyzeFromFile(node.file, nodeId);
      if (payload && payload.graph) {
        const merged = mergeGraphData(getLastData(), payload.graph);
        const nextSelectedId = payload.selectedNodeId || nodeId;
        const hasOutgoingEdges = (merged.edges || []).some(
          (edge) => edge.from === nextSelectedId,
        );

        setLastData(merged);
        setSelectedId(nextSelectedId);
        selectedNodeByLevel.set(sourceLevel, nextSelectedId);
        if (hasOutgoingEdges) {
          renderRelatedFunctionsIntoLevel(nextSelectedId, sourceLevel + 1);
        } else if (rootNodeIds.has(nextSelectedId)) {
          // For panel 2 selections with no outgoing references, clear panel 3.
          renderRelatedFunctionsIntoLevel(nextSelectedId, sourceLevel + 1);
        }
        return;
      }
    } catch (error) {
      console.error(error);
    }

    setSelectedId(nodeId);
    renderRelatedFunctionsIntoLevel(nodeId, sourceLevel + 1);
  }

  function publishVisibleFiles() {
    if (typeof onVisibleFilesChanged !== "function") return;
    const files = new Set();
    const lastData = getLastData();
    if (lastData?.mainFile?.path) {
      files.add(lastData.mainFile.path);
    }

    const nodes = lastData?.nodes || {};
    rootNodeIds.forEach((id) => {
      const node = nodes[id];
      if (node?.file) files.add(node.file);
    });
    panelNodeIdsByLevel.forEach((ids, level) => {
      if (level <= 1) return;
      ids.forEach((id) => {
        const node = nodes[id];
        if (node?.file) files.add(node.file);
      });
    });

    onVisibleFilesChanged(Array.from(files));
  }

  function applyBlocksUpdate(graph) {
    if (!graph || !graph.nodes) return;
    const mergedData = mergeGraphData(getLastData(), graph);
    setLastData(mergedData);

    Object.entries(graph.nodes).forEach(([id, node]) => {
      const editor = getNodeEditor(id) || getRootEditor(id);
      if (!editor || typeof node.code !== "string") return;
      if (editor.getValue() === node.code) return;
      editor.setValue(node.code);
    });

    const selectedId = getSelectedId();
    if (selectedId && mergedData.nodes?.[selectedId]) {
      let selectedLevel = null;
      selectedNodeByLevel.forEach((nodeId, level) => {
        if (nodeId === selectedId) selectedLevel = level;
      });

      const hasOutgoingEdges = (mergedData.edges || []).some(
        (edge) => edge.from === selectedId,
      );
      if (hasOutgoingEdges && selectedLevel !== null) {
        renderRelatedFunctionsIntoLevel(selectedId, selectedLevel + 1);
      }
    }

    publishVisibleFiles();
  }

  function renderPayload(data) {
    if (!data || !data.mainFile || !data.mainFile.path) return;

    const previousData = getLastData();
    const mergedData = mergeGraphData(previousData, data);
    setLastData(mergedData);
    const activeState = editorFactory.captureActiveEditorState();

    modelRegistry.refreshTypeLibraries(data);
    clearRootIndexes();
    clearNodeIndexes();
    rootNodeIds.clear();
    detailNodeIds.clear();
    detailBlocksById.clear();
    setDefinitionHoverBlock(null);

    const mainCode = document.getElementById("mainCode");
    editorFactory.disposeEditors();
    mainCode.innerHTML = "";
    mainCode.appendChild(
      editorFactory.createCodeEditor({
        text: data.mainFile.code || "",
        filename: data.mainFile.path,
        readOnly: false,
        useFileModel: true,
        onEditorReady: (editor) => {
          attachDefinitionTracking(editor, data.mainFile.path, "roots", true);
        },
      }),
    );

    const container = document.getElementById("functions");
    container.innerHTML = "";

    const nodes = mergedData.nodes || {};
    const roots = data.roots || [];

    roots.forEach((id) => {
      const fn = nodes[id];
      if (!fn) return;

      const filename = fn.file || "code.txt";
      const block = editorFactory.createCodeEditor({
        text: fn.code || "",
        filename,
        startLine: fn.startLine,
        endLine: fn.endLine,
        fnName: fn.name,
        onEditorReady: (editor) => {
          attachDefinitionTracking(editor, filename, "details", false);
          setRootEditor(id, editor);
          setNodeEditor(id, editor);
        },
      });

      block.style.cursor = "pointer";
      block.addEventListener("click", () => {
        void drillDownFromNode(id, 1, nodes);
      });

      setRootBlock(id, block);
      setNodeBlock(id, block);
      rootNodeIds.add(id);
      container.appendChild(block);
    });
    setPanelNodes(1, rootNodeIds);

    const selectedId = getSelectedId();
    if (selectedId && nodes[selectedId]) {
      let selectedLevel = null;
      selectedNodeByLevel.forEach((nodeId, level) => {
        if (nodeId === selectedId) selectedLevel = level;
      });

      const hasOutgoingEdges = (mergedData.edges || []).some(
        (edge) => edge.from === selectedId,
      );
      if (hasOutgoingEdges && selectedLevel !== null) {
        renderRelatedFunctionsIntoLevel(selectedId, selectedLevel + 1);
      }
    }

    if (activeState) {
      editorFactory.restoreEditorState(activeState);
    }
    publishVisibleFiles();
  }

  return {
    renderPayload,
    renderRelatedFunctions,
    applyBlocksUpdate,
  };
}
