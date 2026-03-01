/** @typedef {import('../types/contracts.js').EditorMeta} EditorMeta */

export function createEditorFactory({ monaco, modelRegistry }) {
  const currentEditors = [];
  const editorMeta = new WeakMap();
  let activeEditor = null;
  let activeWrapper = null;

  function syncWrapperBorder(wrapper) {
    if (!wrapper) return;
    if (wrapper.dataset.editorFocused === "1") {
      wrapper.style.borderColor = "#16a34a";
      return;
    }
    if (wrapper.dataset.definitionHover === "1") {
      wrapper.style.borderColor = "#ff9800";
      return;
    }
    wrapper.style.borderColor = "transparent";
  }

  function renderBreadcrumb(filename, fnName, startLine, endLine) {
    const el = document.createElement("div");
    el.className = "breadcrumb";

    const parts = [];
    if (filename) parts.push(filename);
    if (fnName) parts.push(fnName);

    const range =
      Number.isInteger(startLine) && Number.isInteger(endLine)
        ? `L${startLine}-L${endLine}`
        : "";

    if (range) parts.push(range);
    el.textContent = parts.join(" > ");
    return el;
  }

  function createCodeEditor({
    text,
    filename,
    startLine,
    endLine,
    fnName,
    readOnly = false,
    useFileModel = false,
    onEditorReady,
  }) {
    const wrapper = document.createElement("div");
    wrapper.className = "code-wrapper";
    wrapper.style.border = "1px solid transparent";
    wrapper.dataset.editorFocused = "0";
    wrapper.dataset.definitionHover = "0";
    wrapper.appendChild(renderBreadcrumb(filename, fnName, startLine, endLine));

    const editorEl = document.createElement("div");
    editorEl.className = "code-block";
    wrapper.appendChild(editorEl);

    const editorOptions = {
      theme: "vs-dark",
      readOnly,
      automaticLayout: true,
      minimap: { enabled: false },
    };

    if (useFileModel && filename) {
      editorOptions.model = modelRegistry.getOrCreateFileModel(filename, text || "");
    } else {
      editorOptions.value = text || "";
      editorOptions.language = modelRegistry.getLanguageFromFilename(filename);
    }

    const editor = monaco.editor.create(editorEl, editorOptions);
    if (typeof onEditorReady === "function") {
      onEditorReady(editor);
    }

    currentEditors.push(editor);

    /** @type {EditorMeta} */
    const meta = {
      filename: filename || "",
      startLine: Number.isInteger(startLine) ? startLine : null,
      endLine: Number.isInteger(endLine) ? endLine : null,
      fnName: fnName || "",
    };

    editorMeta.set(editor, meta);
    editor.onDidFocusEditorText(() => {
      if (activeWrapper && activeWrapper !== wrapper) {
        activeWrapper.dataset.editorFocused = "0";
        syncWrapperBorder(activeWrapper);
      }
      wrapper.dataset.editorFocused = "1";
      syncWrapperBorder(wrapper);
      activeWrapper = wrapper;
      activeEditor = editor;
    });
    editor.onDidBlurEditorText(() => {
      wrapper.dataset.editorFocused = "0";
      syncWrapperBorder(wrapper);
      if (activeWrapper === wrapper) {
        activeWrapper = null;
      }
    });

    return wrapper;
  }

  function disposeEditors() {
    currentEditors.forEach((ed) => ed.dispose());
    currentEditors.length = 0;
  }

  function captureActiveEditorState() {
    if (!activeEditor) return null;
    const meta = editorMeta.get(activeEditor);
    if (!meta) return null;

    return {
      ...meta,
      selection: activeEditor.getSelection(),
      scrollTop: activeEditor.getScrollTop(),
    };
  }

  function findEditorByState(state) {
    if (!state) return null;

    const exact = currentEditors.find((ed) => {
      const meta = editorMeta.get(ed);
      return (
        meta &&
        meta.filename === state.filename &&
        meta.startLine === state.startLine &&
        meta.endLine === state.endLine
      );
    });
    if (exact) return exact;

    const byName = currentEditors.find((ed) => {
      const meta = editorMeta.get(ed);
      return meta && meta.filename === state.filename && meta.fnName === state.fnName;
    });
    if (byName) return byName;

    return (
      currentEditors.find((ed) => {
        const meta = editorMeta.get(ed);
        return meta && meta.filename === state.filename;
      }) || null
    );
  }

  function restoreEditorState(state) {
    const restored = findEditorByState(state);
    if (!restored) return;

    restored.focus();
    if (state.selection) {
      restored.setSelection(state.selection);
    }
    if (typeof state.scrollTop === "number") {
      restored.setScrollTop(state.scrollTop);
    }
    activeEditor = restored;
  }

  function getActiveEditorWithMeta() {
    if (!activeEditor) return null;
    const meta = editorMeta.get(activeEditor);
    if (!meta) return null;
    return { editor: activeEditor, meta };
  }

  return {
    createCodeEditor,
    disposeEditors,
    captureActiveEditorState,
    restoreEditorState,
    getActiveEditorWithMeta,
  };
}
