import "./types/contracts.js";
import { createEditorFactory } from "./editors/editorFactory.js";
import { createModelRegistry } from "./monaco/modelRegistry.js";
import { initMonaco } from "./monaco/runtime.js";
import { createWsClient } from "./services/wsClient.js";
import { analyzeFromFile } from "./services/analyzeClient.js";
import { saveToServer } from "./services/saveClient.js";
import { consumePendingData, isMonacoReady, setMonacoReady, setPendingData } from "./state/store.js";
import { createRenderers } from "./ui/renderers.js";

async function bootstrap() {
  /** @type {(data: any) => void | null} */
  let renderPayloadHandler = null;
  /** @type {(data: any, changedFilePath: string | null) => void | null} */
  let applyBlocksUpdateHandler = null;
  /** @type {{ send: (message: any) => void } | null} */
  let wsClient = null;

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
