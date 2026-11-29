// Runs the test suite before `wrangler deploy` (see "build" in wrangler.jsonc).
// A failing test stops the deploy, so the previous version stays live.
// If this Node has no built-in SQLite (needed by the fake database), it warns
// and lets the deploy continue rather than blocking every deploy.
import { spawnSync } from "node:child_process";

const probe = spawnSync(process.execPath, ["--experimental-sqlite", "-e", "require('node:sqlite')"], { stdio: "ignore" });
if (probe.status !== 0) {
  console.warn(`WARNING: node ${process.version} has no node:sqlite – tests skipped. Set Node 22+ for the build.`);
  process.exit(0);
}
const r = spawnSync(process.execPath, ["--experimental-sqlite", "test/run.mjs"], { encoding: "utf8" });
const out = (r.stdout || "") + (r.stderr || "");
const fails = out.split("\n").filter((l) => /^FAIL|Error/.test(l));
const oks = out.split("\n").filter((l) => /^ok/.test(l)).length;
if (r.status !== 0 || fails.length) {
  console.error(out);
  console.error(`Tests failed (${fails.length}) – not deploying.`);
  process.exit(1);
}
console.log(`All ${oks} tests passed.`);
