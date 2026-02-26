import express from "express";
import { WebSocketServer } from "ws";
import chokidar from "chokidar";
import { Project, SyntaxKind, Node, ts } from "ts-morph";
import path from "path";
import fs from "fs";

const app = express();
app.use(express.json({ limit: "2mb" }));
app.use(express.static("public"));

const server = app.listen(3000, () => {
  console.log("Server running on http://localhost:3000");
});

const wss = new WebSocketServer({ server });

const TS_CONFIG_PATH = path.resolve("tsconfig.json");
const HAS_TSCONFIG = fs.existsSync(TS_CONFIG_PATH);

// TS Project
const project = new Project(
  HAS_TSCONFIG
    ? { tsConfigFilePath: TS_CONFIG_PATH }
    : {
        tsConfigFilePath: undefined,
        compilerOptions: {
          jsx: ts.JsxEmit.Preserve,
          moduleResolution: ts.ModuleResolutionKind.NodeJs,
        },
      },
);

function getEntryFile() {
  const tsx = path.resolve("src/index.tsx");
  if (fs.existsSync(tsx)) return tsx;
  return path.resolve("src/index.ts");
}

const SRC_FILE = getEntryFile();
const SCRIPT_EXTS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"];
const ALLOWED_PATH_SEGMENTS = ["/src/"];
const INCLUDE_CODE = true;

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
  const nodes = {};
  const edges = [];
  const edgeSeen = new Set();
  const checker = project.getTypeChecker();

  function makeFunctionId(filePath, startLine, name) {
    const safeName = name || "anonymous";
    return `${filePath}#L${startLine}:${safeName}`;
  }

  function isAllowedPath(filePath) {
    return ALLOWED_PATH_SEGMENTS.some((seg) => filePath.includes(seg));
  }

  function getKindFromDeclaration(decl) {
    if (Node.isFunctionDeclaration(decl)) return "function";
    if (Node.isMethodDeclaration(decl)) return "method";
    if (Node.isVariableDeclaration(decl)) {
      const init = decl.getInitializer();
      if (Node.isArrowFunction(init)) return "arrow";
      if (Node.isFunctionExpression(init)) return "functionExpr";
    }
    return null;
  }

  function addNodeFromDeclaration(decl) {
    if (!decl) return null;
    const kind = getKindFromDeclaration(decl);
    if (!kind) return null;
    const filePath = decl.getSourceFile().getFilePath();
    if (!isAllowedPath(filePath)) return null;

    const name = decl.getName ? decl.getName() || "anonymous" : "anonymous";
    const startLine = decl.getStartLineNumber();
    const endLine = decl.getEndLineNumber();
    const id = makeFunctionId(filePath, startLine, name);

    if (!nodes[id]) {
      let codeText = null;
      if (INCLUDE_CODE) {
        if (Node.isVariableDeclaration(decl)) {
          const parent = decl.getVariableStatement
            ? decl.getVariableStatement()
            : null;
          codeText = parent ? parent.getText() : decl.getText();
        } else {
          codeText = decl.getText();
        }
      }
      nodes[id] = {
        id,
        name,
        file: filePath,
        startLine,
        endLine,
        kind,
        ...(INCLUDE_CODE ? { code: codeText || "" } : {}),
      };
    }

    return id;
  }

  function resolveDeclarationFromNode(decl) {
    if (!decl) return null;
    if (Node.isFunctionDeclaration(decl)) return decl;
    if (Node.isMethodDeclaration(decl)) return decl;
    if (Node.isVariableDeclaration(decl)) {
      const init = decl.getInitializer();
      if (
        init &&
        (Node.isArrowFunction(init) || Node.isFunctionExpression(init))
      ) {
        return decl;
      }
    }
    return null;
  }

  function addEdge(fromId, toId) {
    if (!fromId || !toId) return;
    const key = `${fromId}=>${toId}`;
    if (edgeSeen.has(key)) return;
    edgeSeen.add(key);
    edges.push({ from: fromId, to: toId, kind: "call" });
  }

  function collectCallEdges(fnDecl, fromId) {
    const body = fnDecl.getBody();
    if (!body) return [];
    const calls = body.getDescendantsOfKind(SyntaxKind.CallExpression);
    const jsxOpenings = body.getDescendantsOfKind(
      SyntaxKind.JsxSelfClosingElement,
    );
    const jsxElements = body.getDescendantsOfKind(SyntaxKind.JsxOpeningElement);

    function resolveSymbolToTargets(symbol) {
      if (!symbol) return [];
      if (symbol.isAlias && symbol.isAlias()) {
        const aliased = symbol.getAliasedSymbol();
        if (aliased) symbol = aliased;
      }
      return symbol.getDeclarations();
    }

    calls.forEach((callExpr) => {
      const sig = checker.getResolvedSignature(callExpr);
      if (sig) {
        const decl = sig.getDeclaration();
        const target = resolveDeclarationFromNode(decl);
        const toId = addNodeFromDeclaration(target);
        if (toId) {
          addEdge(fromId, toId);
          return;
        }
      }

      let symbol = callExpr.getExpression().getSymbol();
      if (!symbol) return;
      if (symbol.isAlias && symbol.isAlias()) {
        const aliased = symbol.getAliasedSymbol();
        if (aliased) symbol = aliased;
      }

      const declarations = symbol.getDeclarations();
      declarations.forEach((decl) => {
        const target = resolveDeclarationFromNode(decl);
        const toId = addNodeFromDeclaration(target);
        if (toId) addEdge(fromId, toId);
      });
    });

    function handleJsxTagName(tagName) {
      if (!tagName) return;
      // Only consider identifiers (Component), not intrinsic tags (div)
      if (!Node.isIdentifier(tagName)) return;
      const text = tagName.getText();
      if (!text || text[0] !== text[0].toUpperCase()) return;
      const symbol = tagName.getSymbol();
      const declarations = resolveSymbolToTargets(symbol);
      declarations.forEach((decl) => {
        const target = resolveDeclarationFromNode(decl);
        const toId = addNodeFromDeclaration(target);
        if (toId) addEdge(fromId, toId);
      });
    }

    jsxOpenings.forEach((jsx) => {
      handleJsxTagName(jsx.getTagNameNode());
    });

    jsxElements.forEach((jsx) => {
      handleJsxTagName(jsx.getTagNameNode());
    });
  }

  // Funciones internas
  const roots = [];
  const internalFunctions = sourceFile ? sourceFile.getFunctions() : [];
  internalFunctions.forEach((fn) => {
    const id = addNodeFromDeclaration(fn);
    if (!id) return;
    roots.push(id);
    collectCallEdges(fn, id);
  });

  // Imports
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
            const id = addNodeFromDeclaration(exportedFn);
            if (!id) return;
            roots.push(id);
            collectCallEdges(exportedFn, id);
          }
        });
      }
    });
  }

  const result = {
    mainFile: {
      path: SRC_FILE,
      ...(INCLUDE_CODE ? { code: mainCode } : {}),
    },
    nodes,
    edges,
    roots,
    includeCode: INCLUDE_CODE,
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
