import {
  clearNodeIndexes,
  clearRootIndexes,
  getLastData,
  getRootBlock,
  getSelectedId,
  setLastData,
  setNodeBlock,
  setNodeEditor,
  setRootBlock,
  setRootEditor,
  setSelectedId,
} from "../state/store.js";
import { focusNode, getNodeForEditorPosition } from "../navigation/symbolNavigator.js";

export function createRenderers({ editorFactory, modelRegistry, monaco }) {
  let hoveredBlock = null;
  const rootNodeIds = new Set();
  const detailNodeIds = new Set();
  const detailBlocksById = new Map();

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

  function renderRelatedFunctions(selectedRootId) {
    const details = document.getElementById("detailsContent");
    details.innerHTML = "";
    detailNodeIds.clear();
    detailBlocksById.clear();

    const lastData = getLastData();
    if (!lastData) return;

    const nodes = lastData.nodes || {};
    const edges = lastData.edges || [];
    const related = edges.filter((e) => e.from === selectedRootId);

    if (related.length === 0) {
      const empty = document.createElement("div");
      empty.className = "breadcrumb";
      empty.textContent = "No related functions found.";
      details.appendChild(empty);
      return;
    }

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
      setNodeBlock(edge.to, block);
      detailNodeIds.add(edge.to);
      detailBlocksById.set(edge.to, block);
      details.appendChild(
        block,
      );
    });
  }

  function renderPayload(data) {
    if (!data || !data.mainFile || !data.mainFile.path) return;

    setLastData(data);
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

    const nodes = data.nodes || {};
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
        setSelectedId(id);
        renderRelatedFunctions(id);
      });

      setRootBlock(id, block);
      setNodeBlock(id, block);
      rootNodeIds.add(id);
      container.appendChild(block);
    });

    const selectedId = getSelectedId();
    if (selectedId && nodes[selectedId]) {
      renderRelatedFunctions(selectedId);
    }

    if (activeState) {
      editorFactory.restoreEditorState(activeState);
    }
  }

  return {
    renderPayload,
    renderRelatedFunctions,
  };
}
