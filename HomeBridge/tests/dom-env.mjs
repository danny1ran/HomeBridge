// Test-only module hook. The client is built by Vite, which replaces
// `import.meta.env` with real values; plain Node leaves it undefined, so a
// module that reads it throws on import and cannot be rendered. This rewrites
// that one expression to a test-supplied object, for files under client/src
// only, and touches nothing else. No product file changes, and nothing here is
// loaded by the build or by the browser.
export function load(url, context, nextLoad) {
  // Vite turns a stylesheet import into a side effect on the page. Node has no
  // idea what a .css file is, so a component that imports one cannot be
  // imported at all. The harness attaches the real stylesheet itself; here the
  // import only has to resolve to something.
  if (url.endsWith(".css"))
    return { format: "module", shortCircuit: true, source: "export default {};" };
  const result = nextLoad(url, context);
  if (!url.includes("/client/src/") || !result.source) return result;
  const source = result.source.toString();
  if (!source.includes("import.meta.env")) return result;
  return {
    ...result,
    source: source.split("import.meta.env").join("(globalThis.__RN_CLIENT_ENV__ ?? {})"),
  };
}
