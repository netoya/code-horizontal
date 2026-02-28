import {
  clearRootIndexes,
  getLastData,
  getSelectedId,
  setLastData,
  setRootBlock,
  setRootEditor,
  setSelectedId,
} from "../state/store.js";
import { focusRoot, getRootForMainEditorClick } from "../navigation/symbolNavigator.js";

export function createRenderers({ editorFactory, modelRegistry }) {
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
      details.appendChild(
        editorFactory.createCodeEditor({
          text: fn.code || "",
          filename,
          startLine: fn.startLine,
          endLine: fn.endLine,
          fnName: fn.name,
        }),
      );
    });
  }

  function renderPayload(data) {
    if (!data || !data.mainFile || !data.mainFile.path) return;

    setLastData(data);
    const activeState = editorFactory.captureActiveEditorState();

    modelRegistry.refreshTypeLibraries(data);
    clearRootIndexes();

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
          editor.onMouseDown((event) => {
            const pos = event.target && event.target.position;
            if (!pos) return;
            const rootId = getRootForMainEditorClick(editor, pos);
            if (rootId) {
              focusRoot(rootId, { renderRelatedFunctions });
            }
          });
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
          setRootEditor(id, editor);
        },
      });

      block.style.cursor = "pointer";
      block.addEventListener("click", () => {
        setSelectedId(id);
        renderRelatedFunctions(id);
      });

      setRootBlock(id, block);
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
