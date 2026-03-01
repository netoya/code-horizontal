import express from "express";
import { WebSocketServer } from "ws";
import chokidar from "chokidar";
import path from "path";
import { createRequire } from "module";
import { createProjectManager } from "@code-horizontal-editor/project-manager";
import { createSaveFileContentUseCase } from "./server/usecases/saveFileContent.js";

const app = express();
const require = createRequire(import.meta.url);
const monacoPackagePath = require.resolve("monaco-editor/package.json");
const monacoMinPath = path.join(path.dirname(monacoPackagePath), "min");

app.use(express.json({ limit: "2mb" }));
app.use(express.static("public"));
app.use("/monaco", express.static(monacoMinPath));

const server = app.listen(3000, () => {
  console.log("Server running on http://localhost:3000");
});

const wss = new WebSocketServer({ server });
const projectManager = createProjectManager();
const saveFileContent = createSaveFileContentUseCase();

function broadcastGraph(payload) {
  const json = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client.readyState === 1) {
      client.send(json);
    }
  });
}

let watcher = null;

function applyWatchSet(paths) {
  if (watcher) {
    watcher.close();
    watcher = null;
  }

  if (!paths || paths.length === 0) {
    return;
  }

  watcher = chokidar.watch(paths, { ignoreInitial: true });
  watcher
    .on("change", (filePath) => {
      projectManager.onExternalFileChanged({ path: filePath, type: "change" });
    })
    .on("add", (filePath) => {
      projectManager.onExternalFileChanged({ path: filePath, type: "add" });
    })
    .on("unlink", (filePath) => {
      projectManager.onExternalFileChanged({ path: filePath, type: "unlink" });
    });
}

projectManager.subscribe((event) => {
  if (event.type === "watchset.updated") {
    applyWatchSet(event.paths);
  }

  if (event.type === "graph.updated") {
    broadcastGraph(event.graph);
  }

  if (event.type === "analysis.failed") {
    console.error("Analysis failed:", event.error);
  }
});

projectManager.reanalyzeFromEntry();

wss.on("connection", (ws) => {
  const state = projectManager.getState();

  if (state.lastGraph) {
    ws.send(JSON.stringify(state.lastGraph));
    return;
  }

  const output = projectManager.reanalyzeFromEntry();
  if (output && output.result) {
    ws.send(JSON.stringify(output.result));
  }
});

app.post("/save", (req, res) => {
  const { path: filePath, content, startLine, endLine } = req.body || {};
  const response = saveFileContent({ filePath, content, startLine, endLine });
  return res.status(response.status).json(response.body);
});
