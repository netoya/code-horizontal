export async function loadTree(path) {
  const response = await fetch("/tree/load", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path }),
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error || "Tree load failed");
  }

  return response.json();
}
