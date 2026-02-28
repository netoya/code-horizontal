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

export function createWsClient({ url, onPayload, onError }) {
  const ws = new WebSocket(url);

  ws.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      if (!isPayload(data)) return;
      onPayload(data);
    } catch (err) {
      if (onError) onError(err);
    }
  };

  ws.onerror = (event) => {
    if (onError) onError(event);
  };

  return ws;
}
