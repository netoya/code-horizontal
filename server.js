import express from "express";
import { WebSocketServer } from "ws";
import chokidar from "chokidar";
import { Project } from "ts-morph";
import path from "path";
import fs from "fs";
import {
  getProjectOptions,
  getEntryFile,
  SCRIPT_EXTS,
  ALLOWED_PATH_SEGMENTS,
  INCLUDE_CODE,
  enabledExtractors,
  resolveLocalImport,
} from "./analysis/config.js";
import { runAnalysis } from "./analysis/index.js";

const app = express();
app.use(express.json({ limit: "2mb" }));
app.use(express.static("public"));
app.use("/monaco", express.static("node_modules/monaco-editor/min"));

const server = app.listen(3000, () => {
  console.log("Server running on http://localhost:3000");
});

const wss = new WebSocketServer({ server });

// TS Project
const project = new Project(getProjectOptions());
const SRC_FILE = getEntryFile();

function resetProject() {
  project.getSourceFiles().forEach((sf) => project.removeSourceFile(sf));
}

function collectRelatedFiles(entryFile) {
  const stack = [entryFile];
  const seen = new Set();

  while (stack.length > 0) {
    const filePath = stack.pop();
    if (seen.has(filePath)) continue;
    seen.add(filePath);

    const sourceFile = project.addSourceFileAtPathIfExists(filePath);
    if (!sourceFile) continue;

    sourceFile.getImportDeclarations().forEach((importDecl) => {
      const modulePath = importDecl.getModuleSpecifierValue();
      const resolved = resolveLocalImport(filePath, modulePath);
      if (resolved) stack.push(resolved);
    });
  }

  return Array.from(seen);
}

function analyzeWithRelatedFiles() {
  resetProject();
  const relatedFiles = collectRelatedFiles(SRC_FILE);
  const sourceFile = project.getSourceFile(SRC_FILE);

  const mainCode = sourceFile ? sourceFile.getFullText() : "";

  const config = {
    SCRIPT_EXTS,
    ALLOWED_PATH_SEGMENTS,
    INCLUDE_CODE,
    enabledExtractors,
    resolveLocalImport,
  };

  const graph = runAnalysis(project, SRC_FILE, config);

  const result = {
    mainFile: {
      path: SRC_FILE,
      ...(INCLUDE_CODE ? { code: mainCode } : {}),
    },
    ...graph,
  };

  return { result, relatedFiles };
}

function broadcast(data) {
  const json = JSON.stringify(data);
  wss.clients.forEach((client) => {
    if (client.readyState === 1) {
      client.send(json);
    }
  });
}

let watcher = null;
let analyzing = false;

function handleReanalyze() {
  if (analyzing) return;
  analyzing = true;
  try {
    console.log("File changed, reanalyzing...");
    const { result, relatedFiles } = analyzeWithRelatedFiles();
    broadcast(result);
    if (watcher) watcher.close();
    watcher = chokidar
      .watch(relatedFiles, { ignoreInitial: true })
      .on("change", handleReanalyze)
      .on("add", handleReanalyze)
      .on("unlink", handleReanalyze);
  } finally {
    analyzing = false;
  }
}

// Watcher
handleReanalyze();

// Enviar al conectar
wss.on("connection", (ws) => {
  const { result } = analyzeWithRelatedFiles();
  ws.send(JSON.stringify(result));
});

app.post("/save", (req, res) => {
  const { path: filePath, content, startLine, endLine } = req.body || {};
  if (!filePath || typeof content !== "string") {
    return res.status(400).json({ error: "Invalid payload" });
  }

  const absPath = path.resolve(filePath);
  if (!absPath.startsWith(path.resolve("."))) {
    return res.status(400).json({ error: "Path not allowed" });
  }

  try {
    if (
      typeof startLine === "number" &&
      typeof endLine === "number" &&
      Number.isInteger(startLine) &&
      Number.isInteger(endLine)
    ) {
      if (startLine < 1 || endLine < startLine) {
        return res.status(400).json({ error: "Invalid range" });
      }

      const fileContent = fs.readFileSync(absPath, "utf8");
      const eol = fileContent.includes("\r\n") ? "\r\n" : "\n";
      const hasTrailingEol =
        fileContent.endsWith("\n") || fileContent.endsWith("\r\n");
      const lines = fileContent.split(/\r?\n/);

      if (endLine > lines.length) {
        return res.status(400).json({ error: "Range out of bounds" });
      }

      const replacementLines = content.split(/\r?\n/);
      lines.splice(startLine - 1, endLine - startLine + 1, ...replacementLines);

      let nextContent = lines.join(eol);
      if (hasTrailingEol && !nextContent.endsWith(eol)) {
        nextContent += eol;
      }

      fs.writeFileSync(absPath, nextContent, "utf8");
    } else {
      fs.writeFileSync(absPath, content, "utf8");
    }
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: "Write failed" });
  }
});
