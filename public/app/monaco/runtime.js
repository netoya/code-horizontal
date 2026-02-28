export function initMonaco() {
  return new Promise((resolve) => {
    window.require.config({ paths: { vs: "/monaco/vs" } });
    window.require(["vs/editor/editor.main"], () => {
      const { monaco } = window;
      monaco.languages.typescript.typescriptDefaults.setCompilerOptions({
        jsx: monaco.languages.typescript.JsxEmit.Preserve,
        target: monaco.languages.typescript.ScriptTarget.ESNext,
        module: monaco.languages.typescript.ModuleKind.NodeNext,
        moduleResolution:
          monaco.languages.typescript.ModuleResolutionKind.NodeNext,
        allowImportingTsExtensions: true,
        esModuleInterop: true,
      });

      monaco.languages.typescript.javascriptDefaults.setCompilerOptions({
        target: monaco.languages.typescript.ScriptTarget.ESNext,
        module: monaco.languages.typescript.ModuleKind.NodeNext,
        moduleResolution:
          monaco.languages.typescript.ModuleResolutionKind.NodeNext,
      });

      resolve(monaco);
    });
  });
}
