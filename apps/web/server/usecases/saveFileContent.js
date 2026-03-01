import fs from "fs";
import path from "path";

export function createSaveFileContentUseCase() {
  return function saveFileContent({ filePath, content, startLine, endLine }) {
    if (!filePath || typeof content !== "string") {
      return { status: 400, body: { error: "Invalid payload" } };
    }

    const absPath = path.resolve(filePath);
    if (!absPath.startsWith(path.resolve("."))) {
      return { status: 400, body: { error: "Path not allowed" } };
    }

    try {
      if (
        typeof startLine === "number" &&
        typeof endLine === "number" &&
        Number.isInteger(startLine) &&
        Number.isInteger(endLine)
      ) {
        if (startLine < 1 || endLine < startLine) {
          return { status: 400, body: { error: "Invalid range" } };
        }

        const fileContent = fs.readFileSync(absPath, "utf8");
        const eol = fileContent.includes("\r\n") ? "\r\n" : "\n";
        const hasTrailingEol =
          fileContent.endsWith("\n") || fileContent.endsWith("\r\n");
        const lines = fileContent.split(/\r?\n/);

        if (endLine > lines.length) {
          return { status: 400, body: { error: "Range out of bounds" } };
        }

        const replacementLines = content.split(/\r?\n/);
        lines.splice(startLine - 1, endLine - startLine + 1, ...replacementLines);

        let nextContent = lines.join(eol);
        if (hasTrailingEol && !nextContent.endsWith(eol)) {
          nextContent += eol;
        }

        fs.writeFileSync(absPath, nextContent, "utf8");
      } else {
        fs.writeFileSync(absPath, content, "utf8");
      }

      return { status: 200, body: { ok: true } };
    } catch {
      return { status: 500, body: { error: "Write failed" } };
    }
  };
}
