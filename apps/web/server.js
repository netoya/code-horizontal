import express from "express";
import { WebSocketServer } from "ws";
import chokidar from "chokidar";
import path from "path";
import fs from "fs";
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
let projectRoot = path.resolve(".");
const clientVisibleFiles = new WeakMap();
let lastChangedFilePath = null;
const MAX_TREE_DEPTH = 6;
const MAX_TREE_ENTRIES = 3000;

function resolveAllowedPath(filePath) {
  if (!filePath || typeof filePath !== "string") return null;
  const absPath = path.resolve(filePath);
  if (!absPath.startsWith(projectRoot)) return null;
  return absPath;
}

function buildFileTree(rootPath, options = {}) {
  const maxDepth = Number.isInteger(options.maxDepth)
    ? options.maxDepth
    : MAX_TREE_DEPTH;
  const maxEntries = Number.isInteger(options.maxEntries)
    ? options.maxEntries
    : MAX_TREE_ENTRIES;
  let entryCount = 0;

  function walk(currentPath, depth) {
    entryCount += 1;
    if (entryCount > maxEntries) {
      return {
        name: path.basename(currentPath),
        path: currentPath,
        type: "directory",
        truncated: true,
        children: [],
      };
    }

    let stat;
    try {
      stat = fs.statSync(currentPath);
    } catch {
      return null;
    }

    const baseNode = {
      name: path.basename(currentPath) || currentPath,
      path: currentPath,
      type: stat.isDirectory() ? "directory" : "file",
    };

    if (!stat.isDirectory()) return baseNode;
    if (depth >= maxDepth) {
      return { ...baseNode, truncated: true, children: [] };
    }

    let entries = [];
    try {
      entries = fs.readdirSync(currentPath, { withFileTypes: true });
    } catch {
      return { ...baseNode, children: [] };
    }

    const children = entries
      .filter((entry) => entry.name !== ".git" && entry.name !== "node_modules")
      .sort((a, b) => {
        const aDir = a.isDirectory();
        const bDir = b.isDirectory();
        if (aDir !== bDir) return aDir ? -1 : 1;
        return a.name.localeCompare(b.name);
      })
      .map((entry) => walk(path.join(currentPath, entry.name), depth + 1))
      .filter(Boolean);

    return { ...baseNode, children };
  }

  return walk(rootPath, 0);
}

function pickNodesForFiles(graph, targetFiles) {
  const selectedNodes = {};
  Object.entries(graph.nodes || {}).forEach(([id, node]) => {
    if (targetFiles.has(node.file)) {
      selectedNodes[id] = node;
    }
  });
  return selectedNodes;
}

function filterGraphForFiles(graph, targetFiles) {
  if (!graph || !targetFiles || targetFiles.size === 0) return null;

  const nodes = pickNodesForFiles(graph, targetFiles);
  const selectedNodeIds = new Set(Object.keys(nodes));
  if (selectedNodeIds.size === 0) return null;

  const edges = (graph.edges || []).filter(
    (edge) => selectedNodeIds.has(edge.from) || selectedNodeIds.has(edge.to),
  );
  const roots = (graph.roots || []).filter((id) => selectedNodeIds.has(id));
  const includeMainFile =
    graph.mainFile && targetFiles.has(graph.mainFile.path) ? graph.mainFile : null;

  return {
    ...(includeMainFile ? { mainFile: includeMainFile } : {}),
    nodes,
    edges,
    roots,
    includeCode: graph.includeCode,
  };
}

function sendFullGraph(client, graph) {
  client.send(
    JSON.stringify({
      type: "graph.full",
      graph,
    }),
  );
}

function broadcastGraphUpdate(graph, changedFilePath) {
  wss.clients.forEach((client) => {
    if (client.readyState !== 1) return;

    const visibleFiles = clientVisibleFiles.get(client) ?? new Set();
    if (visibleFiles.size === 0) return;

    const targetFiles =
      changedFilePath && visibleFiles.has(changedFilePath)
        ? new Set([changedFilePath])
        : !changedFilePath
          ? visibleFiles
          : new Set();

    if (targetFiles.size === 0) return;

    const filteredGraph = filterGraphForFiles(graph, targetFiles);
    if (!filteredGraph) return;

    client.send(
      JSON.stringify({
        type: "blocks.update",
        graph: filteredGraph,
        changedFilePath: changedFilePath ?? null,
      }),
    );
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
  if (event.type === "file.changed") {
    lastChangedFilePath = event.path || null;
  }

  if (event.type === "watchset.updated") {
    applyWatchSet(event.paths);
  }

  if (event.type === "graph.updated") {
    broadcastGraphUpdate(event.graph, lastChangedFilePath);
    lastChangedFilePath = null;
  }

  if (event.type === "analysis.failed") {
    console.error("Analysis failed:", event.error);
  }
});

projectManager.setProjectRoot({ path: projectRoot });
projectManager.reanalyzeFromEntry();

wss.on("connection", (ws) => {
  clientVisibleFiles.set(ws, new Set());

  ws.on("message", (raw) => {
    try {
      const message = JSON.parse(raw.toString());
      if (message?.type !== "visible-files" || !Array.isArray(message.files)) {
        return;
      }

      const visibleSet = new Set(
        message.files.filter((filePath) => typeof filePath === "string"),
      );
      clientVisibleFiles.set(ws, visibleSet);
    } catch {
      // Ignore malformed client messages.
    }
  });

  const state = projectManager.getState();

  if (state.lastGraph) {
    sendFullGraph(ws, state.lastGraph);
    return;
  }

  const output = projectManager.reanalyzeFromEntry();
  if (output && output.result) {
    sendFullGraph(ws, output.result);
  }
});

app.post("/save", (req, res) => {
  const { path: filePath, content, startLine, endLine } = req.body || {};
  const response = saveFileContent({ filePath, content, startLine, endLine });
  return res.status(response.status).json(response.body);
});

app.post("/analyze/from-file", (req, res) => {
  const { path: filePath, nodeId } = req.body || {};
  const allowedPath = resolveAllowedPath(filePath);
  if (!allowedPath) {
    return res.status(400).json({ error: "Path not allowed" });
  }

  const output = projectManager.reanalyzeFromFile({ path: allowedPath });
  if (!output || !output.result) {
    return res.status(500).json({ error: "Analyze failed" });
  }

  return res.json({ graph: output.result, selectedNodeId: nodeId || null });
});

app.post("/tree/load", (req, res) => {
  const { path: requestedPath } = req.body || {};
  if (!requestedPath || typeof requestedPath !== "string") {
    return res.status(400).json({ error: "Path is required" });
  }

  const absPath = path.resolve(requestedPath);
  if (!fs.existsSync(absPath)) {
    return res.status(404).json({ error: "Path not found" });
  }

  let stat;
  try {
    stat = fs.statSync(absPath);
  } catch {
    return res.status(400).json({ error: "Cannot access path" });
  }

  if (!stat.isDirectory()) {
    return res.status(400).json({ error: "Path must be a directory" });
  }

  projectRoot = absPath;
  projectManager.setProjectRoot({ path: projectRoot });
  projectManager.reanalyzeFromEntry();

  const tree = buildFileTree(absPath);
  return res.json({ tree, projectRoot });
});
