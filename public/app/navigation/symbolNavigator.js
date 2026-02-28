import { getLastData, getRootBlock, getRootEditor, setSelectedId } from "../state/store.js";

function normalizeNoExt(filePath) {
  return (filePath || "").replace(/\.(tsx?|jsx?)$/i, "");
}

function resolveRelativeImportPath(baseFile, specifier) {
  if (!baseFile || !specifier) return null;
  if (!specifier.startsWith("./") && !specifier.startsWith("../")) {
    return null;
  }

  const baseParts = baseFile.split("/");
  baseParts.pop();

  const specParts = specifier.split("/");
  specParts.forEach((part) => {
    if (!part || part === ".") return;
    if (part === "..") {
      if (baseParts.length > 0) baseParts.pop();
      return;
    }
    baseParts.push(part);
  });

  return baseParts.join("/");
}

export function resolveClickTarget(editor, position, data) {
  if (!data || !data.nodes || !data.roots) return null;
  const model = editor.getModel();
  if (!model || !position) return null;

  const lineContent = model.getLineContent(position.lineNumber) || "";
  const wordInfo = model.getWordAtPosition(position);
  const clickedWord = wordInfo ? wordInfo.word : "";
  const mainPath = (data.mainFile && data.mainFile.path) || "";
  const roots = data.roots || [];
  const nodes = data.nodes || {};

  if (clickedWord) {
    const byName = roots.find((id) => {
      const node = nodes[id];
      return node && node.name === clickedWord;
    });
    if (byName) return byName;
  }

  if (!/^\s*import\b/.test(lineContent)) return null;

  const fromMatch = lineContent.match(/from\s+["']([^"']+)["']/);
  if (!fromMatch) return null;

  const specifier = fromMatch[1];
  const quoted = `"${specifier}"`;
  const quotedIdx = lineContent.indexOf(quoted);
  const singleQuoted = `'${specifier}'`;
  const singleQuotedIdx = lineContent.indexOf(singleQuoted);
  const specStart =
    quotedIdx >= 0 ? quotedIdx + 1 : singleQuotedIdx >= 0 ? singleQuotedIdx + 1 : -1;
  const specEnd = specStart >= 0 ? specStart + specifier.length : -1;

  const column0 = Math.max(0, position.column - 1);
  const clickedOnSpecifier =
    specStart >= 0 && specEnd >= 0 && column0 >= specStart && column0 <= specEnd;
  if (!clickedOnSpecifier) return null;

  const resolvedNoExt = normalizeNoExt(resolveRelativeImportPath(mainPath, specifier));
  if (!resolvedNoExt) return null;

  return (
    roots.find((id) => {
      const node = nodes[id];
      return node && normalizeNoExt(node.file) === resolvedNoExt;
    }) || null
  );
}

export function focusRoot(rootId, { renderRelatedFunctions }) {
  if (!rootId) return;

  const block = getRootBlock(rootId);
  if (!block) return;

  setSelectedId(rootId);
  renderRelatedFunctions(rootId);
  block.scrollIntoView({ behavior: "smooth", block: "center" });

  const editor = getRootEditor(rootId);
  if (editor) {
    editor.focus();
  }
}

export function getRootForMainEditorClick(editor, position) {
  return resolveClickTarget(editor, position, getLastData());
}
