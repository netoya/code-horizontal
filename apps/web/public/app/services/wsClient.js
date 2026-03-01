function isObject(value) {
  return value && typeof value === "object";
}

function isPayload(data) {
  if (!isObject(data)) return false;
  if (!isObject(data.mainFile) || typeof data.mainFile.path !== "string") {
    return false;
  }
  if (!isObject(data.nodes) || !Array.isArray(data.roots) || !Array.isArray(data.edges)) {
    return false;
  }
  return true;
}

function isEnvelope(data) {
  return data && typeof data === "object" && typeof data.type === "string";
}

export function createWsClient({ url, onPayload, onBlocksUpdate, onError }) {
  const ws = new WebSocket(url);

  ws.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      if (isEnvelope(data)) {
        if (data.type === "graph.full" && isPayload(data.graph)) {
          onPayload(data.graph);
          return;
        }
        if (data.type === "blocks.update" && isPayload(data.graph)) {
          if (typeof onBlocksUpdate === "function") {
            onBlocksUpdate(data.graph, data.changedFilePath || null);
          }
          return;
        }
      }
      if (!isPayload(data)) return;
      onPayload(data);
    } catch (err) {
      if (onError) onError(err);
    }
  };

  ws.onerror = (event) => {
    if (onError) onError(event);
  };

  return {
    socket: ws,
    send: (message) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      ws.send(JSON.stringify(message));
    },
  };
}
