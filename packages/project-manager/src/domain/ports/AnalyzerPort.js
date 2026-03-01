/**
 * @typedef {Object} AnalyzerPort
 * @property {(input?: {
 *   entryFile?: string,
 *   includeCode?: boolean,
 *   allowedPathSegments?: string[],
 *   enabledExtractors?: string[],
 *   cwd?: string,
 *   forceRefresh?: boolean
 * }) => { result: any, relatedFiles: string[] }} analyzeGraphFromEntry
 * @property {() => any} getProjectGraph
 * @property {(filePath: string) => any} getFileGraph
 * @property {(filePath: string) => boolean} hasFileInfo
 */

export const AnalyzerPort = {};
