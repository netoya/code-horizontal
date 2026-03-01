function getLanguageFromFilename(filename) {
  if (!filename) return "typescript";
  if (filename.endsWith(".tsx")) return "typescript";
  if (filename.endsWith(".ts")) return "typescript";
  if (filename.endsWith(".jsx")) return "javascript";
  if (filename.endsWith(".js")) return "javascript";
  return "plaintext";
}

export function createModelRegistry(monaco) {
  let typeLibDisposables = [];

  function getOrCreateFileModel(filename, code) {
    if (!filename) return null;
    const uri = monaco.Uri.file(filename);
    const existing = monaco.editor.getModel(uri);
    if (existing) {
      if (existing.getValue() !== (code || "")) {
        existing.setValue(code || "");
      }
      return existing;
    }

    return monaco.editor.createModel(
      code || "",
      getLanguageFromFilename(filename),
      uri,
    );
  }

  function disposeTypeLibs() {
    typeLibDisposables.forEach((d) => d.dispose());
    typeLibDisposables = [];
  }

  function refreshTypeLibraries(data) {
    disposeTypeLibs();

    if (!data || !data.nodes || !data.mainFile || !data.mainFile.path) {
      return;
    }

    const snippetsByFile = new Map();
    const mainPath = data.mainFile.path;

    Object.values(data.nodes).forEach((node) => {
      if (!node || !node.file || !node.code) return;
      if (node.file === mainPath) return;

      if (!snippetsByFile.has(node.file)) {
        snippetsByFile.set(node.file, []);
      }
      snippetsByFile.get(node.file).push(node.code.trim());
    });

    snippetsByFile.forEach((snippets, filename) => {
      const uniqueSnippets = [...new Set(snippets.filter(Boolean))];
      if (uniqueSnippets.length === 0) return;

      const libContent = uniqueSnippets.join("\n\n");
      const fileUri = monaco.Uri.file(filename).toString();

      typeLibDisposables.push(
        monaco.languages.typescript.typescriptDefaults.addExtraLib(
          libContent,
          fileUri,
        ),
      );
      typeLibDisposables.push(
        monaco.languages.typescript.javascriptDefaults.addExtraLib(
          libContent,
          fileUri,
        ),
      );
    });
  }

  return {
    getLanguageFromFilename,
    getOrCreateFileModel,
    refreshTypeLibraries,
    disposeTypeLibs,
  };
}
