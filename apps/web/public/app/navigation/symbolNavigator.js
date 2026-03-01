import {
  getLastData,
  getNodeBlock,
  getNodeEditor,
  getRootBlock,
  getRootEditor,
  setSelectedId,
} from "../state/store.js";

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

function findByName(data, symbolName) {
  if (!symbolName || !data || !data.nodes) return null;
  const nodes = data.nodes || {};
  const roots = data.roots || [];

  const rootMatch = roots.find((id) => {
    const node = nodes[id];
    return node && node.name === symbolName;
  });
  if (rootMatch) return rootMatch;

  return (
    Object.keys(nodes).find((id) => {
      const node = nodes[id];
      return node && node.name === symbolName;
    }) || null
  );
}

function findByImportSpecifier(data, sourceFilename, lineContent, position) {
  if (!data || !data.nodes) return null;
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

  const resolvedNoExt = normalizeNoExt(resolveRelativeImportPath(sourceFilename, specifier));
  if (!resolvedNoExt) return null;

  const nodes = data.nodes || {};
  const roots = data.roots || [];

  const rootMatch = roots.find((id) => {
    const node = nodes[id];
    return node && normalizeNoExt(node.file) === resolvedNoExt;
  });
  if (rootMatch) return rootMatch;

  return (
    Object.keys(nodes).find((id) => {
      const node = nodes[id];
      return node && normalizeNoExt(node.file) === resolvedNoExt;
    }) || null
  );
}

export function resolveNodeAtPosition(editor, position, data, sourceFilename) {
  if (!data || !data.nodes) return null;
  const model = editor.getModel();
  if (!model || !position) return null;

  const lineContent = model.getLineContent(position.lineNumber) || "";
  const wordInfo = model.getWordAtPosition(position);
  const hoveredWord = wordInfo ? wordInfo.word : "";

  if (hoveredWord) {
    const byName = findByName(data, hoveredWord);
    if (byName) return byName;
  }

  return findByImportSpecifier(data, sourceFilename, lineContent, position);
}

export function focusNode(nodeId, { renderRelatedFunctions }) {
  if (!nodeId) return;
  const rootBlock = getRootBlock(nodeId);
  let block = rootBlock || getNodeBlock(nodeId);
  if (!block) return;

  if (rootBlock) {
    setSelectedId(nodeId);
    renderRelatedFunctions(nodeId);
  }
  block.scrollIntoView({ behavior: "smooth", block: "center" });

  const editor = getNodeEditor(nodeId) || getRootEditor(nodeId);
  if (editor) {
    editor.focus();
  }
}

export function getNodeForEditorPosition(editor, position, sourceFilename) {
  return resolveNodeAtPosition(editor, position, getLastData(), sourceFilename);
}
