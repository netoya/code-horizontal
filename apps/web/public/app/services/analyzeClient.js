export async function analyzeFromFile(path, nodeId) {
  const response = await fetch("/analyze/from-file", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      path,
      nodeId,
    }),
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    const message = payload.error || "Analyze failed";
    throw new Error(message);
  }

  return response.json();
}
