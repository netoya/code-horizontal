import express from "express";
import { WebSocketServer } from "ws";
import chokidar from "chokidar";
import { Project, SyntaxKind, Node } from "ts-morph";
import path from "path";
import fs from "fs";

const app = express();
app.use(express.json({ limit: "2mb" }));
app.use(express.static("public"));

const server = app.listen(3000, () => {
  console.log("Server running on http://localhost:3000");
});

const wss = new WebSocketServer({ server });

// TS Project
const project = new Project({
  tsConfigFilePath: undefined,
});

const SRC_FILE = path.resolve("src/index.ts");
const SCRIPT_EXTS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"];

function resolveLocalImport(fromFile, modulePath) {
  if (!modulePath.startsWith(".")) return null;

  const basePath = path.resolve(path.dirname(fromFile), modulePath);
  const hasExt = path.extname(basePath).length > 0;

  if (hasExt) {
    return fs.existsSync(basePath) ? basePath : null;
  }

  for (const ext of SCRIPT_EXTS) {
    const candidate = basePath + ext;
    if (fs.existsSync(candidate)) return candidate;
  }

  for (const ext of SCRIPT_EXTS) {
    const candidate = path.join(basePath, "index" + ext);
    if (fs.existsSync(candidate)) return candidate;
  }

  return null;
}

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

  function collectUsedFunctions(fn) {
    const body = fn.getBody();
    if (!body) return [];

    const used = [];
    const seen = new Set();
    const checker = project.getTypeChecker();
    const identifiers = body.getDescendantsOfKind(SyntaxKind.Identifier);

    identifiers.forEach((id) => {
      let symbol = id.getSymbol();
      if (!symbol) return;
      if (symbol.isAlias && symbol.isAlias()) {
        const aliased = symbol.getAliasedSymbol();
        if (aliased) symbol = aliased;
      }
      const declarations = symbol.getDeclarations();
      declarations.forEach((decl) => {
        let target = null;
        let name = "anonymous";

        if (Node.isFunctionDeclaration(decl)) {
          target = decl;
          name = decl.getName() || "anonymous";
        } else if (Node.isMethodDeclaration(decl)) {
          target = decl;
          name = decl.getName() || "anonymous";
        } else if (Node.isVariableDeclaration(decl)) {
          const init = decl.getInitializer();
          if (
            init &&
            (Node.isArrowFunction(init) || Node.isFunctionExpression(init))
          ) {
            target = decl;
            name = decl.getName() || "anonymous";
          }
        }

        if (!target) return;
        if (target === fn) return;
        const declFile = target.getSourceFile().getFilePath();
        const declName = name;
        const key = `${declFile}:${declName}:${target.getStartLineNumber()}`;
        if (seen.has(key)) return;
        seen.add(key);
        used.push({
          name: declName,
          file: declFile,
          code: target.getText(),
          startLine: target.getStartLineNumber(),
          endLine: target.getEndLineNumber(),
        });
      });
    });

    return used;
  }

  function serializeFunction(fn, filePath) {
    return {
      name: fn.getName(),
      file: filePath,
      code: fn.getText(),
      startLine: fn.getStartLineNumber(),
      endLine: fn.getEndLineNumber(),
      usedFunctions: collectUsedFunctions(fn),
    };
  }

  // Funciones internas
  const internalFunctions = sourceFile
    ? sourceFile.getFunctions().map((fn) => serializeFunction(fn, SRC_FILE))
    : [];

  // Imports
  const externalFunctions = [];

  if (sourceFile) {
    sourceFile.getImportDeclarations().forEach((importDecl) => {
      const modulePath = importDecl.getModuleSpecifierValue();
      const resolvedPath = resolveLocalImport(SRC_FILE, modulePath);

      if (resolvedPath) {
        const importedFile =
          project.getSourceFile(resolvedPath) ||
          project.addSourceFileAtPathIfExists(resolvedPath);

        if (!importedFile) return;

        importDecl.getNamedImports().forEach((namedImport) => {
          const name = namedImport.getName();
          const exportedFn = importedFile.getFunction(name);

          if (exportedFn) {
            externalFunctions.push(serializeFunction(exportedFn, resolvedPath));
          }
        });
      }
    });
  }

  const result = {
    mainFile: {
      path: SRC_FILE,
      code: mainCode,
    },
    internalFunctions,
    externalFunctions,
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
