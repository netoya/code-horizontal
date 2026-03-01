import "./types/contracts.js";
import { createEditorFactory } from "./editors/editorFactory.js";
import { createModelRegistry } from "./monaco/modelRegistry.js";
import { initMonaco } from "./monaco/runtime.js";
import { createWsClient } from "./services/wsClient.js";
import { analyzeFromFile } from "./services/analyzeClient.js";
import { saveToServer } from "./services/saveClient.js";
import { loadTree } from "./services/treeClient.js";
import { consumePendingData, isMonacoReady, setMonacoReady, setPendingData } from "./state/store.js";
import { createRenderers } from "./ui/renderers.js";

async function bootstrap() {
  /** @type {(data: any) => void | null} */
  let renderPayloadHandler = null;
  /** @type {(data: any, changedFilePath: string | null) => void | null} */
  let applyBlocksUpdateHandler = null;
  /** @type {{ send: (message: any) => void } | null} */
  let wsClient = null;

  const treeInput = document.getElementById("treePathInput");
  const loadTreeButton = document.getElementById("loadTreeBtn");
  const fileTreePanel = document.getElementById("fileTreePanel");
  const treePanel = document.getElementById("tree");
  const treeToggleButton = document.getElementById("treeToggleBtn");

  async function selectFileAsMain(filePath) {
    if (!filePath) return;

    try {
      const payload = await analyzeFromFile(filePath, null);
      if (!payload?.graph) return;

      if (!isMonacoReady()) {
        setPendingData(payload.graph);
        return;
      }

      if (typeof renderPayloadHandler === "function") {
        renderPayloadHandler(payload.graph);
      }
    } catch (error) {
      console.error(error);
      alert(error instanceof Error ? error.message : String(error));
    }
  }

  function renderTreeNode(node) {
    const li = document.createElement("li");
    const row = document.createElement("div");
    row.className = "tree-row";

    const hasChildren = Array.isArray(node.children) && node.children.length > 0;
    const truncated = node.truncated ? " (truncated)" : "";

    if (node.type === "directory") {
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "tree-toggle";
      toggle.textContent = hasChildren ? "▼" : "•";
      row.appendChild(toggle);

      const label = document.createElement("span");
      label.textContent = `📁 ${node.name}${truncated}`;
      row.appendChild(label);
      li.appendChild(row);

      if (hasChildren) {
        const ul = document.createElement("ul");
        ul.style.display = "none";
        node.children.forEach((child) => {
          ul.appendChild(renderTreeNode(child));
        });
        li.appendChild(ul);
        toggle.textContent = "▶";

        toggle.addEventListener("click", () => {
          const collapsed = ul.style.display === "none";
          ul.style.display = collapsed ? "" : "none";
          toggle.textContent = collapsed ? "▼" : "▶";
        });
      }
      return li;
    }

    row.classList.add("tree-file");
    row.textContent = `📄 ${node.name}`;
    row.addEventListener("click", () => {
      void selectFileAsMain(node.path);
    });
    li.appendChild(row);
    return li;
  }

  async function handleLoadTree() {
    if (!treeInput || !fileTreePanel) return;
    const requestedPath = (treeInput.value || "").trim();
    if (!requestedPath) {
      fileTreePanel.textContent = "Please enter a directory path.";
      return;
    }

    fileTreePanel.textContent = "Loading tree...";
    try {
      const payload = await loadTree(requestedPath);
      if (!payload?.tree) {
        fileTreePanel.textContent = "No tree available.";
        return;
      }

      fileTreePanel.innerHTML = "";
      const rootList = document.createElement("ul");
      rootList.appendChild(renderTreeNode(payload.tree));
      fileTreePanel.appendChild(rootList);
    } catch (error) {
      fileTreePanel.textContent = error instanceof Error ? error.message : String(error);
    }
  }

  if (loadTreeButton) {
    loadTreeButton.addEventListener("click", () => {
      void handleLoadTree();
    });
  }

  if (treePanel && treeToggleButton) {
    treeToggleButton.addEventListener("click", () => {
      const collapsed = treePanel.classList.toggle("collapsed");
      treeToggleButton.textContent = collapsed ? "Expand" : "Collapse";
    });
  }

  wsClient = createWsClient({
    url: "ws://localhost:3000",
    onPayload: (data) => {
      if (!isMonacoReady()) {
        setPendingData(data);
        return;
      }
      if (typeof renderPayloadHandler === "function") {
        renderPayloadHandler(data);
      }
    },
    onBlocksUpdate: (graph, changedFilePath) => {
      if (!isMonacoReady()) return;
      if (typeof applyBlocksUpdateHandler === "function") {
        applyBlocksUpdateHandler(graph, changedFilePath);
      }
    },
    onError: (err) => {
      console.error("WebSocket error", err);
    },
  });

  const monaco = await initMonaco();
  const modelRegistry = createModelRegistry(monaco);
  const editorFactory = createEditorFactory({ monaco, modelRegistry });
  const renderers = createRenderers({
    editorFactory,
    modelRegistry,
    monaco,
    analyzeFromFile,
    onVisibleFilesChanged: (files) => {
      if (!wsClient) return;
      wsClient.send({
        type: "visible-files",
        files,
      });
    },
  });
  renderPayloadHandler = renderers.renderPayload;
  applyBlocksUpdateHandler = renderers.applyBlocksUpdate;

  setMonacoReady(true);

  const pending = consumePendingData();
  if (pending) {
    renderers.renderPayload(pending);
  }

  document.addEventListener("keydown", (event) => {
    const isSave =
      (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s";
    if (!isSave) return;

    const active = editorFactory.getActiveEditorWithMeta();
    if (!active) return;

    event.preventDefault();

    const { editor, meta } = active;
    if (!meta || !meta.filename) return;

    saveToServer(
      meta.filename,
      editor.getValue() || "",
      meta.startLine ?? undefined,
      meta.endLine ?? undefined,
    ).catch((err) => {
      console.error(err);
      alert(err.message);
    });
  });
}

bootstrap();
