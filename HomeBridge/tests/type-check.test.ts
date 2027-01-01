// =============================================================================
// The suite type-checks the product.
//
// Why this file exists. `npm test` is `tsx --test tests/*.test.ts`. tsx strips
// the types with esbuild and never checks them, so until now a file could say
//
//   const probe: number = "not a number";
//
// and the whole suite would pass while `tsc --noEmit` rejected it. The project
// already owns the check: `npm run build` is
// `tsc --noEmit && vite build && tsc -p server/tsconfig.json`. The only gap was
// that the suite never ran it, so "N of N tests pass" did not mean the product
// compiles, and several write-ups have used the number as though it did.
//
// So this runs the compiler the build gate runs, over the same two project
// files, and fails as named tests rather than as a wall of compiler output
// before any test gets to run.
//
// The cost, measured on one laptop over three runs each: 10.8s before, 12.1s
// after, so about 1.3 seconds on a suite of eleven. Putting the same two passes
// in front of the test script instead measured 14.8s, because they then run one
// after another with nothing else happening, where here node's test runner is
// already running the database files in parallel around them. Each project file
// is compiled exactly once, with `--listFiles` added so that the one run yields
// both the diagnostics and the list of files it looked at: an earlier version
// that started a separate run for the list measured 14.5s and bought nothing.
//
// The second project file matters as much as the first. tsconfig.json resolves
// modules as a bundler does; server/tsconfig.json resolves them as Node does,
// which is how the server is actually built and run, and an import that only a
// bundler could resolve is caught there and nowhere else. `--noEmit` is added
// to it here because the build writes `build/` and a test should not.
// =============================================================================
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");

type Result = {
  code: number;
  /** Every file of this project the compiler looked at, repo-relative. */
  files: string[];
  /** Everything the compiler said that was not a file path. */
  diagnostics: string;
};

const compile = (args: string[]): Promise<Result> =>
  new Promise((resolve) => {
    execFile(
      process.execPath,
      [tsc, "--noEmit", "--listFiles", ...args],
      { cwd: repoRoot, maxBuffer: 64 * 1024 * 1024 },
      (error, stdout, stderr) => {
        const code =
          error === null ? 0 : typeof error.code === "number" ? error.code : 1;
        const files: string[] = [];
        const said: string[] = [];
        for (const raw of `${stdout}${stderr}`.split("\n")) {
          const line = raw.trim();
          if (!line) continue;
          // --listFiles prints absolute paths; diagnostics are printed relative
          // to the working directory, so the two never collide.
          if (line.startsWith(repoRoot)) {
            if (!line.includes("node_modules/")) files.push(line.slice(repoRoot.length));
          } else {
            said.push(line);
          }
        }
        resolve({ code, files, diagnostics: said.join("\n") });
      },
    );
  });

// Started here, outside the tests, so the two compilers overlap instead of
// queueing. Neither promise rejects, so neither can become an unhandled one.
const whole = compile([]);
const server = compile(["-p", "server/tsconfig.json"]);

const report = (label: string, { code, diagnostics }: Result) =>
  `${label} reported type errors, so the product does not compile.\n` +
  `This is the same check \`npm run build\` runs. Exit code ${code}.\n\n` +
  (diagnostics || "(the compiler said nothing, which is itself worth looking at)");

test("the whole project type-checks, the way the build gate checks it", async () => {
  const result = await whole;
  assert.equal(result.code, 0, report("tsc --noEmit", result));
  // A compiler that found no files would also exit 0, which would make the
  // assertion above vacuous. tsconfig.json includes five directories, so the
  // run must have reached all five.
  for (const dir of ["client/", "shared/", "server/", "scripts/", "tests/"]) {
    assert.ok(
      result.files.some((f) => f.startsWith(dir)),
      `tsconfig.json compiled nothing under ${dir}, so the check above proved nothing. ` +
        `It compiled ${result.files.length} file(s) of this project.`,
    );
  }
  // And this file itself, because a check that skipped the tests would not have
  // caught the probe that prompted it.
  assert.ok(
    result.files.includes("tests/type-check.test.ts"),
    "tsconfig.json does not include this test file, so a type error in the tests would pass.",
  );
});

test("the server type-checks under Node's own module resolution", async () => {
  const result = await server;
  assert.equal(result.code, 0, report("tsc -p server/tsconfig.json --noEmit", result));
  assert.ok(
    result.files.some((f) => f.startsWith("server/src/")),
    "server/tsconfig.json compiled nothing under server/src/, so the check above proved nothing.",
  );
  assert.ok(
    result.files.some((f) => f.startsWith("shared/")),
    "server/tsconfig.json compiled nothing under shared/, which it includes on purpose: " +
      "the server and the browser share those files, and only this pass resolves them as Node does.",
  );
});

// Measured, not assumed: with the two tests above in place, putting the
// whole-file suppression comment at the top of client/src/lib.tsx and the probe
// underneath it left the suite green. That comment silences an entire file, so
// the compiler agrees the project is clean and both guards above are blind to
// it. No file in this project has ever carried one and there is no reason for
// one here. The single-line form is deliberately left alone, because banning
// that would be banning a correct thing.
//
// The spelling is assembled below rather than written out, and that is not
// tidiness: the first version of this test spelled it in this comment and then
// failed on this very file. The guard working on its own author is recorded in
// make-it-work/ROUND-TYPES.md.
const suppression = ["@", "ts", "-", "nocheck"].join("");

test("no file switches the type-checker off for itself", async () => {
  const { files } = await whole;
  assert.ok(files.length > 0, "listed no files of this project, so this test proved nothing");
  const silenced: string[] = [];
  for (const file of files) {
    const text = await readFile(repoRoot + file, "utf8");
    if (text.includes(suppression)) silenced.push(file);
  }
  assert.deepEqual(
    silenced,
    [],
    `these files carry ${suppression}, which turns the type-checker off for them, ` +
      "so the checks above cannot see inside them: " +
      silenced.join(", "),
  );
});
