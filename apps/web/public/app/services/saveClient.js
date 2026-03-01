export async function saveToServer(filename, text, startLine, endLine) {
  const res = await fetch("/save", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      path: filename,
      content: text,
      startLine,
      endLine,
    }),
  });

  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    const msg = payload.error || "Save failed";
    throw new Error(msg);
  }
}
