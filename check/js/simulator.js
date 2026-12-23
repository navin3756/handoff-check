// Runs one plan-to-plan export between a sample client and a sample server, in the page.
// Every person and record is made up. Nothing here sends a request anywhere.
import { RULES, AREAS, compare } from "./bulk-rules.js";

const MEMBERS = 6;
// Records per sample member, by FHIR resource type.
const PER_MEMBER = { Patient: 1, Coverage: 1, Encounter: 3, Condition: 2, MedicationRequest: 2, ExplanationOfBenefit: 5 };
// The old plan can't export these. One of them is a prior authorization.
const FAILS = { type: "ExplanationOfBenefit", member: 4, count: 5 };
const BASE = "https://old-plan.example/fhir";

export function sampleRecords() {
  const records = [];
  for (const [type, count] of Object.entries(PER_MEMBER)) {
    for (let member = 1; member <= MEMBERS; member += 1) {
      for (let number = 1; number <= count; number += 1) {
        const fails = type === FAILS.type && member === FAILS.member && number <= FAILS.count;
        records.push({ id: `${type}-${member}-${number}`, type, member, fails, priorAuth: fails && number === 1 });
      }
    }
  }
  return records;
}

const scopes = "system/*.rs?_security:not=restricted";

/**
 * Run the export as the client's settings say, against a server on the given version.
 *
 * :return: The messages exchanged, what the client reports, what really happened, and the
 *     four checks. A loud break stops the run where it would stop a real one.
 */
export function runHandoff(version, settings) {
  const rule = RULES[version];
  const checks = compare(version, settings);
  const by = Object.fromEntries(checks.map((check) => [check.area, check]));
  const records = sampleRecords();
  const trace = [];
  const say = (from, title, body) => trace.push({ from, title, body: typeof body === "string" ? body : JSON.stringify(body, null, 2) });
  const stop = (status, reason) => ({
    version, settings: { ...settings }, trace, checks, records: records.map((record) => ({ ...record, arrived: false, provenance: false })),
    client: { status: "Stopped", failures: null, provenance: null, message: reason },
    truth: { sent: records.length, arrived: 0, lost: records.length, provenance: 0, priorAuthLost: true },
    ending: "loud", httpStatus: status,
  });

  if (settings.kickoff === "read-first") {
    say("client", "GET /metadata", "Accept: application/fhir+json");
    say("server", "200 OK", { resourceType: "CapabilityStatement", rest: [{ mode: "server", resource: [{ type: "Group", operation: [{ name: "export", definition: `http://hl7.org/fhir/uv/bulkdata/OperationDefinition/group-export|${version}` }] }] }] });
  }
  const method = settings.kickoff === "read-first" ? (rule.kickoff.post ? "post" : "get") : settings.kickoff;
  const types = [...Object.keys(PER_MEMBER), "Provenance"];
  const asks = [];
  if (settings.provenance === "type") asks.push(["_type", types]);
  if (settings.provenance === "associated") asks.push(["includeAssociatedData", ["RelevantProvenanceResources"]]);
  const headers = `Accept: application/fhir+json\nPrefer: respond-async\nAuthorization: Bearer <kick-off token, scopes ${scopes}>`;
  if (method === "get") {
    const query = asks.map(([name, values]) => `${name}=${values.join(",")}`).join("&");
    say("client", `GET /Group/moving-members/$export${query ? `?${query}` : ""}`, headers);
  } else {
    // In 4.0.0 each value is its own parameter: uri for _type, Coding for includeAssociatedData.
    const four = version === "4.0.0";
    const parameter = asks.flatMap(([name, values]) => (four ? values : [values.join(",")]).map((value) => {
      if (name === "_type") return { name, [four ? "valueUri" : "valueString"]: value };
      return four ? { name, valueCoding: { system: "http://terminology.hl7.org/CodeSystem/include-associated-data", code: value } } : { name, valueCode: value };
    }));
    say("client", "POST /Group/moving-members/$export", `${headers}\n\n${JSON.stringify({ resourceType: "Parameters", ...(parameter.length ? { parameter } : {}) }, null, 2)}`);
  }
  if (by.kickoff.result !== "works") {
    say("server", "405 Method Not Allowed", `Allow: ${method === "get" ? "POST" : "GET"}`);
    return stop(405, "The export was refused. HTTP 405.");
  }
  if (by.provenance.result === "loud") {
    say("server", "400 Bad Request", { resourceType: "OperationOutcome", issue: [{ severity: "error", code: "not-supported", diagnostics: "includeAssociatedData is not supported" }] });
    return stop(400, "The export was refused. HTTP 400.");
  }
  say("server", "202 Accepted", `Content-Location: ${BASE}/export-status/1`);

  const good = records.filter((record) => !record.fails);
  const sendsProvenance = settings.provenance !== "assume" || rule.provenance.byDefault;
  const output = Object.keys(PER_MEMBER).map((type) => ({ type, url: `${BASE}/files/${type}.ndjson`, count: good.filter((record) => record.type === type).length }));
  if (sendsProvenance) output.push({ type: "Provenance", url: `${BASE}/files/Provenance.ndjson`, count: good.length });
  const failed = [{ type: "OperationOutcome", url: `${BASE}/files/failures.ndjson`, count: FAILS.count }];
  const manifest = {
    transactionTime: "2027-01-04T08:00:00Z",
    ...(version === "4.0.0" ? {} : { request: `${BASE}/Group/moving-members/$export` }),
    requiresAccessToken: true, output, [rule.failures.field]: failed,
  };
  say("client", "GET /export-status/1", "Accept: application/json");
  say("server", "200 OK, the manifest", manifest);

  const fileToken = settings.token === "same" ? `<kick-off token, scopes ${scopes}>` : "<standing token, scopes system/*.cruds>";
  say("client", `GET /files/… (${output.length} files)`, `Authorization: Bearer ${fileToken}`);
  if (by.token.result !== "works") {
    say("server", "403 Forbidden", { resourceType: "OperationOutcome", issue: [{ severity: "error", code: "forbidden", diagnostics: "Token scopes differ from the kick-off token's" }] });
    return stop(403, "The files were refused. HTTP 403.");
  }
  say("server", "200 OK", `${output.length} NDJSON files, ${output.reduce((sum, file) => sum + file.count, 0)} lines`);

  const reads = settings.failures === "both" ? ["error", "outcome"] : [settings.failures];
  const seen = reads.reduce((sum, field) => sum + (manifest[field]?.[0]?.count || 0), 0);
  if (seen) {
    say("client", "GET /files/failures.ndjson", `Authorization: Bearer ${fileToken}`);
    say("server", "200 OK, first line", { resourceType: "OperationOutcome", issue: [{ severity: "error", code: "exception", diagnostics: `ExplanationOfBenefit/${FAILS.member}-1 could not be exported` }] });
  }
  const silentBreaks = checks.filter((check) => check.result === "silent");
  return {
    version, settings: { ...settings }, trace, checks,
    records: records.map((record) => ({ ...record, arrived: !record.fails, provenance: !record.fails && sendsProvenance })),
    client: { status: "Completed", failures: seen, provenance: sendsProvenance, message: seen ? `Export complete with ${seen} failures to follow up.` : "Export complete. 0 failures." },
    truth: { sent: records.length, arrived: good.length, lost: FAILS.count, provenance: sendsProvenance ? good.length : 0, priorAuthLost: true },
    ending: silentBreaks.length ? "silent" : "clean", httpStatus: 200,
  };
}

/** A run in a few lines, for the assistant and the test plan. */
export function runSummary(run) {
  return {
    partnerVersion: run.version,
    ending: { loud: "stopped with an error", silent: "completed, but hid a problem", clean: "completed, and the client saw everything" }[run.ending],
    clientReports: run.client.message,
    whatHappened: run.ending === "loud" ? "No records arrived." : `${run.truth.arrived} of ${run.truth.sent} sample records arrived. ${run.truth.lost} failed, one of them a prior authorization. Provenance arrived for ${run.truth.provenance}.`,
    checks: run.checks.map((check) => ({ area: check.area, result: { works: "works", loud: "breaks with an error", silent: "breaks with no error" }[check.result], why: check.what })),
  };
}

export { AREAS };
