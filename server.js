import express from "express";
import { WebSocketServer } from "ws";
import chokidar from "chokidar";
import { Project, SyntaxKind } from "ts-morph";
import path from "path";
import fs from "fs";

const app = express();
app.use(express.static("public"));

const server = app.listen(3000, () => {
  console.log("Server running on http://localhost:3000");
});

const wss = new WebSocketServer({ server });

// TS Project
const project = new Project({
  tsConfigFilePath: undefined,
});

const SRC_FILE = "src/index.ts";

function analyze() {
  const existingMain = project.getSourceFile(SRC_FILE);
  if (existingMain) {
    project.removeSourceFile(existingMain);
  }

  const sourceFile = project.addSourceFileAtPath(SRC_FILE);

  const mainCode = sourceFile.getFullText();

  // Funciones internas
  const internalFunctions = sourceFile.getFunctions().map((fn) => ({
    name: fn.getName(),
    code: fn.getText(),
  }));

  // Imports
  const externalFunctions = [];

  sourceFile.getImportDeclarations().forEach((importDecl) => {
    const modulePath = importDecl.getModuleSpecifierValue();
    const resolvedPath = path.resolve(
      path.dirname(SRC_FILE),
      modulePath + ".ts",
    );

    if (fs.existsSync(resolvedPath)) {
      const importedFile = project.addSourceFileAtPath(resolvedPath);

      importDecl.getNamedImports().forEach((namedImport) => {
        const name = namedImport.getName();
        const exportedFn = importedFile.getFunction(name);

        if (exportedFn) {
          externalFunctions.push({
            name,
            file: resolvedPath,
            code: exportedFn.getText(),
          });
        }
      });
    }
  });

  return {
    mainFile: {
      path: SRC_FILE,
      code: mainCode,
    },
    internalFunctions,
    externalFunctions,
  };
}

function broadcast(data) {
  const json = JSON.stringify(data);
  wss.clients.forEach((client) => {
    if (client.readyState === 1) {
      client.send(json);
    }
  });
}

// Watcher
chokidar.watch(SRC_FILE).on("change", () => {
  console.log("File changed, reanalyzing...");
  const result = analyze();
  broadcast(result);
});

// Enviar al conectar
wss.on("connection", (ws) => {
  const result = analyze();
  ws.send(JSON.stringify(result));
});
