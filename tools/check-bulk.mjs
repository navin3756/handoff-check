#!/usr/bin/env node
// Check a CapabilityStatement or an export manifest from your own machine. Nothing is sent.
//   node tools/check-bulk.mjs manifest.json
//   node tools/check-bulk.mjs metadata.json --failures both --provenance type --kickoff read-first --token same
// Exits with 1 when the client's settings would break, so it can run in CI.
import { readFileSync } from "node:fs";
import { AREAS, SETTINGS, TYPICAL_CLIENT, settingsProblem } from "../check/js/bulk-rules.js";
import { inspectText, inspectForClient } from "../check/js/inspect.js";

const args = process.argv.slice(2);
const settings = { ...TYPICAL_CLIENT };
let file = "";
for (let index = 0; index < args.length; index += 1) {
  const area = args[index].replace(/^--/, "");
  if (args[index].startsWith("--") && AREAS.includes(area)) settings[area] = args[index += 1];
  else file = args[index];
}
const bad = file ? settingsProblem(settings) : "Give a JSON file.";
if (bad) {
  console.error(`${bad}\nSettings: ${AREAS.map((area) => `--${area} ${Object.keys(SETTINGS[area].options).join("|")}`).join("  ")}`);
  process.exit(2);
}
const report = inspectText(readFileSync(file, "utf8"));
if (!report.ok) { console.error(report.reason); process.exit(2); }
console.log(`${report.kind}: ${report.versions.length ? `fits ${report.versions.join(" or ")}` : "no version found"}`);
for (const note of report.notes) console.log(`- ${note}`);
const breaks = inspectForClient(report, settings).flatMap((entry) => entry.breaks.map((item) => `${item.result === "silent" ? "BREAKS WITH NO ERROR" : "BREAKS WITH AN ERROR"} on ${entry.version}: ${item.what}`));
console.log(breaks.length ? breaks.join("\n") : report.versions.length ? "This client's settings work with it." : "");
process.exitCode = breaks.length ? 1 : 0;
