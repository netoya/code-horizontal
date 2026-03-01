function makeEdgeKey(edge) {
  return `${edge.from}=>${edge.to}:${edge.kind ?? "call"}`;
}

export function createProjectGraphStore() {
  const nodes = {};
  const edges = [];
  const edgeSeen = new Set();
  const nodeIdsByFile = new Map();
  const discoveredFiles = new Set();
  const rootsByEntrypoint = new Map();
  const relatedFilesByEntrypoint = new Map();
  const mainFileByEntrypoint = new Map();
  let includeCode = true;
  let updatedAt = null;

  function mergeGraph({ entryFile, mainFile, graph, relatedFiles }) {
    includeCode = graph.includeCode;
    updatedAt = Date.now();

    relatedFiles.forEach((filePath) => discoveredFiles.add(filePath));
    relatedFilesByEntrypoint.set(entryFile, [...relatedFiles]);
    rootsByEntrypoint.set(entryFile, [...graph.roots]);
    mainFileByEntrypoint.set(entryFile, { ...mainFile });

    Object.values(graph.nodes).forEach((node) => {
      nodes[node.id] = node;
      if (!nodeIdsByFile.has(node.file)) {
        nodeIdsByFile.set(node.file, new Set());
      }
      nodeIdsByFile.get(node.file).add(node.id);
    });

    graph.edges.forEach((edge) => {
      const key = makeEdgeKey(edge);
      if (edgeSeen.has(key)) return;
      edgeSeen.add(key);
      edges.push(edge);
    });
  }

  function getEntrypointGraph(entryFile) {
    const roots = rootsByEntrypoint.get(entryFile);
    if (!roots) return null;

    const visited = new Set();
    const queue = [...roots];
    const edgeSet = [];

    while (queue.length > 0) {
      const current = queue.shift();
      if (!current || visited.has(current)) continue;
      visited.add(current);

      edges.forEach((edge) => {
        if (edge.from !== current) return;
        edgeSet.push(edge);
        if (!visited.has(edge.to)) {
          queue.push(edge.to);
        }
      });
    }

    const scopedNodes = {};
    visited.forEach((id) => {
      if (nodes[id]) scopedNodes[id] = nodes[id];
    });

    return {
      mainFile: mainFileByEntrypoint.get(entryFile) ?? { path: entryFile },
      nodes: scopedNodes,
      edges: edgeSet,
      roots: [...roots],
      includeCode,
    };
  }

  function getFileGraph(filePath) {
    const ids = nodeIdsByFile.get(filePath);
    if (!ids || ids.size === 0) return null;

    const nodeIdSet = new Set(ids);
    const fileNodes = {};
    nodeIdSet.forEach((id) => {
      if (nodes[id]) fileNodes[id] = nodes[id];
    });

    const fileEdges = edges.filter(
      (edge) => nodeIdSet.has(edge.from) || nodeIdSet.has(edge.to),
    );

    return {
      file: filePath,
      nodes: fileNodes,
      edges: fileEdges,
    };
  }

  function getSnapshot() {
    const fileIndex = {};
    nodeIdsByFile.forEach((ids, filePath) => {
      fileIndex[filePath] = Array.from(ids);
    });

    const rootsIndex = {};
    rootsByEntrypoint.forEach((roots, filePath) => {
      rootsIndex[filePath] = [...roots];
    });

    return {
      nodes: { ...nodes },
      edges: [...edges],
      discoveredFiles: Array.from(discoveredFiles),
      nodeIdsByFile: fileIndex,
      rootsByEntrypoint: rootsIndex,
      includeCode,
      updatedAt,
    };
  }

  return {
    mergeGraph,
    getEntrypointGraph,
    getFileGraph,
    getSnapshot,
    hasEntrypoint: (entryFile) => rootsByEntrypoint.has(entryFile),
    getEntrypointRelatedFiles: (entryFile) =>
      relatedFilesByEntrypoint.get(entryFile) ?? [],
    hasFileInfo: (filePath) => nodeIdsByFile.has(filePath),
  };
}
