import fs from "fs";
import path from "path";
import { ts } from "ts-morph";

export const SCRIPT_EXTS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"];
export const DEFAULT_ALLOWED_PATH_SEGMENTS = ["/src/"];
export const DEFAULT_INCLUDE_CODE = true;
export const DEFAULT_ENABLED_EXTRACTORS = ["roots", "calls", "jsx"];

export function getEntryFile({ cwd = process.cwd(), entryFile } = {}) {
  if (entryFile) {
    return path.isAbsolute(entryFile) ? entryFile : path.resolve(cwd, entryFile);
  }

  const tsx = path.resolve(cwd, "src/index.tsx");
  if (fs.existsSync(tsx)) return tsx;
  return path.resolve(cwd, "src/index.ts");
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

export function getProjectOptions({ cwd = process.cwd(), tsConfigPath } = {}) {
  const resolvedTsConfig = tsConfigPath
    ? path.isAbsolute(tsConfigPath)
      ? tsConfigPath
      : path.resolve(cwd, tsConfigPath)
    : path.resolve(cwd, "tsconfig.json");

  if (fs.existsSync(resolvedTsConfig)) {
    return { tsConfigFilePath: resolvedTsConfig };
  }

  return {
    tsConfigFilePath: undefined,
    compilerOptions: {
      jsx: ts.JsxEmit.Preserve,
      moduleResolution: ts.ModuleResolutionKind.NodeJs,
    },
  };
}
