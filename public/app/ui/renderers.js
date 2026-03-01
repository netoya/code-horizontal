import {
  clearNodeIndexes,
  clearRootIndexes,
  getNodeBlock,
  getLastData,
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
  let hoveredNodeId = null;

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

  function setDefinitionHover(nodeId) {
    if (hoveredNodeId === nodeId) return;

    if (hoveredNodeId) {
      const prevBlock = getNodeBlock(hoveredNodeId);
      if (prevBlock) {
        prevBlock.dataset.definitionHover = "0";
        syncBlockBorder(prevBlock);
      }
    }

    hoveredNodeId = nodeId || null;

    if (hoveredNodeId) {
      const nextBlock = getNodeBlock(hoveredNodeId);
      if (nextBlock) {
        nextBlock.dataset.definitionHover = "1";
        syncBlockBorder(nextBlock);
      }
    }
  }

  function navigateEditorToPanel(editor, position, sourceFilename) {
    const nodeId = getNodeForEditorPosition(editor, position, sourceFilename);
    if (!nodeId) return false;
    focusNode(nodeId, { renderRelatedFunctions });
    return true;
  }

  function attachDefinitionTracking(editor, sourceFilename, withNavigation = false) {
    editor.onDidChangeCursorPosition((event) => {
      const pos = event && event.position;
      if (!pos) {
        setDefinitionHover(null);
        return;
      }
      const nodeId = getNodeForEditorPosition(editor, pos, sourceFilename);
      setDefinitionHover(nodeId);
    });

    editor.onDidBlurEditorText(() => {
      setDefinitionHover(null);
    });

    if (!withNavigation) return;

    editor.onMouseDown((event) => {
      const pos = event.target && event.target.position;
      if (!pos) return;

      const browserEvent = event.event;
      const isDefinitionClick =
        !!browserEvent && (browserEvent.ctrlKey || browserEvent.metaKey);
      if (!isDefinitionClick) return;

      const handled = navigateEditorToPanel(editor, pos, sourceFilename);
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
        const handled = navigateEditorToPanel(editor, pos, sourceFilename);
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
          attachDefinitionTracking(editor, filename, false);
          setNodeEditor(edge.to, editor);
        },
      });
      setNodeBlock(edge.to, block);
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
    setDefinitionHover(null);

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
          attachDefinitionTracking(editor, data.mainFile.path, true);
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
          attachDefinitionTracking(editor, filename, false);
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
