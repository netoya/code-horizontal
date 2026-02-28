/**
 * @typedef {Object} MainFile
 * @property {string} path
 * @property {string=} code
 */

/**
 * @typedef {Object} NodeData
 * @property {string} id
 * @property {string} name
 * @property {string} file
 * @property {number} startLine
 * @property {number} endLine
 * @property {string=} code
 */

/**
 * @typedef {Object} EdgeData
 * @property {string} from
 * @property {string} to
 * @property {string} kind
 */

/**
 * @typedef {Object} AnalysisPayload
 * @property {MainFile} mainFile
 * @property {Record<string, NodeData>} nodes
 * @property {EdgeData[]} edges
 * @property {string[]} roots
 * @property {boolean=} includeCode
 */

/**
 * @typedef {Object} EditorMeta
 * @property {string} filename
 * @property {number|null} startLine
 * @property {number|null} endLine
 * @property {string} fnName
 */

export {};
