// A deploy replaces the page files while a reader still has the old page open,
// so their next click asks for a file that is no longer there. Reloading fixes
// that one failure and nothing else, which is why it is worth telling apart
// from a page that simply threw. Kept apart from the boundary itself so it can
// be tested without pulling in the browser.
export function isMissingPageFile(error: unknown): boolean {
  const text =
    error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /ChunkLoadError|dynamically imported module|Importing a module script failed/i.test(
    text,
  );
}
