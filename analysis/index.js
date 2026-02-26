import { buildGraph } from "./graph.js";
import { rootsExtractor } from "./extractors/roots.js";
import { callsExtractor } from "./extractors/calls.js";
import { jsxExtractor } from "./extractors/jsx.js";

export function runAnalysis(project, entryFile, config) {
  const extractors = [rootsExtractor, callsExtractor, jsxExtractor].map((ex) => ({
    ...ex,
    enabled: config.enabledExtractors.includes(ex.name),
  }));

  return buildGraph(project, entryFile, config, extractors);
}
