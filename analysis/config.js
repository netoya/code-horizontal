import fs from "fs";
import path from "path";
import { ts } from "ts-morph";

export const SCRIPT_EXTS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"];
export const ALLOWED_PATH_SEGMENTS = ["/src/"];
export const INCLUDE_CODE = true;
export const enabledExtractors = ["roots", "calls", "jsx"];

export function getEntryFile() {
  const tsx = path.resolve("src/index.tsx");
  if (fs.existsSync(tsx)) return tsx;
  return path.resolve("src/index.ts");
}

export function resolveLocalImport(fromFile, modulePath) {
  if (!modulePath.startsWith(".")) return null;

  const basePath = path.resolve(path.dirname(fromFile), modulePath);
  const hasExt = path.extname(basePath).length > 0;

  if (hasExt) {
    return fs.existsSync(basePath) ? basePath : null;
  }

  for (const ext of SCRIPT_EXTS) {
    const candidate = basePath + ext;
    if (fs.existsSync(candidate)) return candidate;
  }

  for (const ext of SCRIPT_EXTS) {
    const candidate = path.join(basePath, "index" + ext);
    if (fs.existsSync(candidate)) return candidate;
  }

  return null;
}

export function getProjectOptions() {
  const tsConfigPath = path.resolve("tsconfig.json");
  if (fs.existsSync(tsConfigPath)) {
    return { tsConfigFilePath: tsConfigPath };
  }

  return {
    tsConfigFilePath: undefined,
    compilerOptions: {
      jsx: ts.JsxEmit.Preserve,
      moduleResolution: ts.ModuleResolutionKind.NodeJs,
    },
  };
}
