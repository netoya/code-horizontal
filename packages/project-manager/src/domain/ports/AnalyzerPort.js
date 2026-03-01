/**
 * @typedef {Object} AnalyzerPort
 * @property {(input?: {
 *   entryFile?: string,
 *   includeCode?: boolean,
 *   allowedPathSegments?: string[],
 *   enabledExtractors?: string[],
 *   cwd?: string
 * }) => { result: any, relatedFiles: string[] }} analyzeGraphFromEntry
 */

export const AnalyzerPort = {};
