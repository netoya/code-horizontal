import fs from "fs";
import path from "path";
import { ts } from "ts-morph";

export const SCRIPT_EXTS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"];
export const DEFAULT_ALLOWED_PATH_SEGMENTS = ["/src/"];
export const DEFAULT_INCLUDE_CODE = true;
export const DEFAULT_ENABLED_EXTRACTORS = ["roots", "calls", "jsx"];
const tsConfigCache = new Map();

export function getEntryFile({ cwd = process.cwd(), entryFile } = {}) {
  if (entryFile) {
    return path.isAbsolute(entryFile) ? entryFile : path.resolve(cwd, entryFile);
  }

  const tsx = path.resolve(cwd, "src/index.tsx");
  if (fs.existsSync(tsx)) return tsx;
  return path.resolve(cwd, "src/index.ts");
}

function resolveFilePath(basePath) {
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

function resolveTsConfigPath({ cwd = process.cwd(), tsConfigPath } = {}) {
  if (tsConfigPath) {
    return path.isAbsolute(tsConfigPath)
      ? tsConfigPath
      : path.resolve(cwd, tsConfigPath);
  }

  const tsConfig = path.resolve(cwd, "tsconfig.json");
  if (fs.existsSync(tsConfig)) return tsConfig;

  const jsConfig = path.resolve(cwd, "jsconfig.json");
  if (fs.existsSync(jsConfig)) return jsConfig;

  return tsConfig;
}

function getTsConfigAliasConfig({ cwd = process.cwd(), tsConfigPath } = {}) {
  const resolvedTsConfig = resolveTsConfigPath({ cwd, tsConfigPath });
  if (tsConfigCache.has(resolvedTsConfig)) {
    return tsConfigCache.get(resolvedTsConfig);
  }

  if (!fs.existsSync(resolvedTsConfig)) {
    const empty = { baseUrl: cwd, paths: {} };
    tsConfigCache.set(resolvedTsConfig, empty);
    return empty;
  }

  try {
    const readResult = ts.readConfigFile(resolvedTsConfig, ts.sys.readFile);
    const parsedConfig = ts.parseJsonConfigFileContent(
      readResult.config ?? {},
      ts.sys,
      path.dirname(resolvedTsConfig),
      undefined,
      resolvedTsConfig,
    );
    const baseUrl = parsedConfig.options?.baseUrl ?? cwd;
    const paths = parsedConfig.options?.paths ?? {};

    const result = { baseUrl, paths };
    tsConfigCache.set(resolvedTsConfig, result);
    return result;
  } catch {
    const empty = { baseUrl: cwd, paths: {} };
    tsConfigCache.set(resolvedTsConfig, empty);
    return empty;
  }
}

function applyWildcardPattern(pattern, value) {
  if (!pattern.includes("*")) {
    return pattern === value ? [""] : [];
  }

  const [prefix, suffix] = pattern.split("*");
  if (!value.startsWith(prefix)) return [];
  if (suffix && !value.endsWith(suffix)) return [];
  const wildcardValue = value.slice(prefix.length, value.length - suffix.length);
  return [wildcardValue];
}

function resolveAliasImport(modulePath, { cwd = process.cwd(), tsConfigPath } = {}) {
  const { baseUrl, paths } = getTsConfigAliasConfig({ cwd, tsConfigPath });
  const pathEntries = Object.entries(paths);

  for (const [aliasPattern, targetPatterns] of pathEntries) {
    const wildcards = applyWildcardPattern(aliasPattern, modulePath);
    if (wildcards.length === 0) continue;

    for (const wildcardValue of wildcards) {
      const targets = Array.isArray(targetPatterns)
        ? targetPatterns
        : [targetPatterns];

      for (const targetPattern of targets) {
        const target = String(targetPattern).replace("*", wildcardValue);
        const basePath = path.resolve(baseUrl, target);
        const resolved = resolveFilePath(basePath);
        if (resolved) return resolved;
      }
    }
  }

  if (modulePath.startsWith("@src/")) {
    const direct = path.resolve(cwd, "src", modulePath.slice("@src/".length));
    const resolved = resolveFilePath(direct);
    if (resolved) return resolved;
  }

  if (modulePath.startsWith("src/")) {
    const direct = path.resolve(cwd, modulePath);
    const resolved = resolveFilePath(direct);
    if (resolved) return resolved;
  }

  return null;
}

export function resolveLocalImport(
  fromFile,
  modulePath,
  { cwd = process.cwd(), tsConfigPath } = {},
) {
  if (!modulePath || typeof modulePath !== "string") return null;

  if (modulePath.startsWith(".")) {
    const basePath = path.resolve(path.dirname(fromFile), modulePath);
    return resolveFilePath(basePath);
  }

  return resolveAliasImport(modulePath, { cwd, tsConfigPath });
}

export function getProjectOptions({ cwd = process.cwd(), tsConfigPath } = {}) {
  const resolvedTsConfig = resolveTsConfigPath({ cwd, tsConfigPath });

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
