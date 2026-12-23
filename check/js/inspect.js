// Reads a real server's CapabilityStatement or a real export manifest and says what a
// client needs to know. It runs where the file is: in this page, or in Node through
// tools/check-bulk.mjs. It never opens the links in a manifest or returns them.
import { VERSIONS, compare } from "./bulk-rules.js";

const GUIDE = /hl7\.org\/fhir\/uv\/bulkdata\//;

function nearestRules(version) {
  if (VERSIONS.includes(version)) return version;
  if (/^[45]\./.test(version || "")) return "4.0.0";
  // 2.0.0 is not modeled. It is reported as found, and no version is assumed for it.
  return /^3\./.test(version || "") ? "3.0.0" : /^1\./.test(version || "") ? "1.0.0" : null;
}

function inspectCapability(statement) {
  const operations = [];
  for (const rest of statement.rest || []) {
    for (const operation of rest.operation || []) operations.push({ on: "server", ...operation });
    for (const resource of rest.resource || []) for (const operation of resource.operation || []) operations.push({ on: resource.type, ...operation });
  }
  const exports = operations.filter((operation) => /export/i.test(operation.definition || "") || /^export/i.test(operation.name || ""))
    .map((operation) => ({ on: String(operation.on), name: String(operation.name || "").slice(0, 60), version: /\|([\w.-]{1,30})$/.exec(operation.definition || "")?.[1] || null }));
  const instantiates = (statement.instantiates || []).filter((url) => GUIDE.test(url));
  const isFour = instantiates.some((url) => /CapabilityStatement\/bulk-export(\||$)/.test(url));
  const pinned = instantiates.map((url) => /\|([\w.-]{1,30})$/.exec(url)?.[1]).find(Boolean);
  const named = [...new Set([...exports.map((entry) => entry.version), pinned].filter(Boolean))];
  const versions = [...new Set(named.map(nearestRules).filter(Boolean))];
  if (!versions.length && isFour) versions.push("4.0.0");
  const notes = [];
  if (!exports.length && !instantiates.length) notes.push("It advertises no Bulk Data export.");
  else if (!named.length && !isFour) notes.push("It advertises an export but no version. Ask the partner which one before you test.");
  if (named.some((version) => !nearestRules(version))) notes.push(`It names a version this check doesn't model: ${named.filter((version) => !nearestRules(version)).join(", ")}.`);
  if (versions.length > 1) notes.push(`It offers more than one version. Call each by its own operation name: ${exports.map((entry) => `$${entry.name} is ${entry.version || "unversioned"}`).join(", ")}.`);
  return { ok: true, kind: "CapabilityStatement", versions, exports: exports.slice(0, 12), notes };
}

function inspectManifest(manifest) {
  const count = (list) => (Array.isArray(list) ? list.length : 0);
  const types = [...new Set(manifest.output.map((file) => String(file?.type || "unknown").slice(0, 60)))];
  const four = "outcome" in manifest || "manifestType" in manifest;
  const versions = four ? ["4.0.0"] : "error" in manifest ? ["1.0.0", "3.0.0"] : [];
  const notes = [];
  if (count(manifest.outcome)) notes.push(`${count(manifest.outcome)} file(s) in "outcome". A client that reads only "error" sees none of them. Open them: each entry can be an error, a warning or information.`);
  if (count(manifest.error)) notes.push(`${count(manifest.error)} file(s) in "error". Open them to see what failed.`);
  if (!count(manifest.outcome) && !count(manifest.error)) notes.push("It lists no failure files.");
  if (!four && !("error" in manifest)) notes.push("It has neither \"error\" nor \"outcome\". Versions up to 3.0.0 require \"error\", and 4.0.0 makes \"outcome\" optional.");
  notes.push(types.includes("Provenance") ? "Provenance is included." : "There is no Provenance file, so nothing here says where each record came from.");
  return { ok: true, kind: "export manifest", versions, resourceTypes: types.slice(0, 40), files: manifest.output.length, failureFiles: count(manifest.outcome) + count(manifest.error), hasProvenance: types.includes("Provenance"), needsToken: manifest.requiresAccessToken === true, notes };
}

export function inspectText(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, reason: "That isn't valid JSON. Paste the whole CapabilityStatement or manifest." };
  }
  if (data?.resourceType === "CapabilityStatement") return inspectCapability(data);
  if (Array.isArray(data?.output) && !data.resourceType) return inspectManifest(data);
  return { ok: false, reason: "This looks like neither a CapabilityStatement nor an export manifest. Don't paste patient records here." };
}

/** What a client's settings would do with the versions a file points to. */
export function inspectForClient(report, settings) {
  return report.versions.map((version) => ({ version, breaks: compare(version, settings).filter((check) => check.result !== "works").map((check) => ({ area: check.area, result: check.result, what: check.what })) }));
}
