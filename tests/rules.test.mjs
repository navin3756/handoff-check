import test from "node:test";
import assert from "node:assert/strict";
import { VERSIONS, AREAS, SETTINGS, TYPICAL_CLIENT, compare, safeSettings, objections } from "../check/js/bulk-rules.js";
import { runHandoff, sampleRecords } from "../check/js/simulator.js";
import { inspectText } from "../check/js/inspect.js";
import { HandoffDesk } from "../check/js/handoff-desk.js";

const old = { kickoff: "get", failures: "error", provenance: "assume", token: "standing" };
const results = (version, settings) => compare(version, settings).map((check) => check.result).join();

test("a client that works on 1.0.0 and 3.0.0 breaks four ways on 4.0.0, two of them silently", () => {
  assert.equal(results("1.0.0", old), "works,works,works,works");
  assert.equal(results("3.0.0", old), "works,works,works,works");
  assert.equal(results("4.0.0", old), "loud,silent,silent,loud");
});
test("includeAssociatedData is not a fix for 1.0.0, but _type is a fix everywhere", () => {
  assert.equal(compare("1.0.0", { ...old, provenance: "associated" })[2].result, "loud");
  for (const version of VERSIONS) assert.equal(compare(version, { ...old, provenance: "type" })[2].result, "works");
});
test("safe settings work on every version and change as little as possible", () => {
  const safe = safeSettings(VERSIONS, old);
  assert.equal(safe.combinationsTried, 54);
  assert.deepEqual(safe.settings, { kickoff: "read-first", failures: "both", provenance: "type", token: "same" });
  assert.equal(safe.changes.length, 4);
  assert.equal(safeSettings(VERSIONS, TYPICAL_CLIENT).changes.length, 2);
  assert.equal(safeSettings(VERSIONS, safe.settings).changes.length, 0);
});
test("every client and version: the simulator ends the way the rules say", () => {
  let combos = [{}];
  for (const area of AREAS) combos = combos.flatMap((c) => Object.keys(SETTINGS[area].options).map((o) => ({ ...c, [area]: o })));
  for (const version of VERSIONS) for (const settings of combos) {
    const run = runHandoff(version, settings);
    const kinds = run.checks.map((check) => check.result);
    assert.equal(run.ending, kinds.includes("loud") ? "loud" : kinds.includes("silent") ? "silent" : "clean", JSON.stringify([version, settings]));
    if (run.ending === "clean") { assert.equal(run.client.failures, run.truth.lost); assert.equal(run.truth.provenance, run.truth.arrived); }
    if (run.checks[1].result === "silent" && run.ending === "silent") assert.equal(run.client.failures, 0);
  }
});
test("sample data adds up", () => {
  const records = sampleRecords();
  assert.equal(records.length, 84);
  assert.equal(records.filter((record) => record.fails).length, 5);
  assert.equal(records.filter((record) => record.priorAuth).length, 1);
});
test("inspect reads versions from a two-version CapabilityStatement", () => {
  const report = inspectText(JSON.stringify({ resourceType: "CapabilityStatement", rest: [{ resource: [{ type: "Group", operation: [
    { name: "export", definition: "http://hl7.org/fhir/uv/bulkdata/OperationDefinition/group-export|3.0.0" },
    { name: "export-v4", definition: "http://hl7.org/fhir/uv/bulkdata/OperationDefinition/group-export|4.0.0" }] }] }] }));
  assert.deepEqual(report.versions, ["3.0.0", "4.0.0"]);
  assert.match(report.notes.join(), /\$export-v4 is 4\.0\.0/);
});
test("inspect never returns a manifest's links, and refuses patient records", () => {
  const report = inspectText(JSON.stringify({ transactionTime: "x", requiresAccessToken: true, output: [{ type: "Patient", url: "https://secret.example/abc" }], outcome: [{ type: "OperationOutcome", url: "https://secret.example/def" }] }));
  assert.deepEqual(report.versions, ["4.0.0"]);
  assert.equal(report.failureFiles, 1);
  assert.equal(report.hasProvenance, false);
  assert.doesNotMatch(JSON.stringify(report), /secret/);
  assert.equal(inspectText(JSON.stringify({ resourceType: "Patient" })).ok, false);
  assert.equal(inspectText("{").ok, false);
});
test("a review belongs to one setup, needs a test, and can't approve a break", () => {
  const desk = new HandoffDesk();
  assert.match(desk.submit({ expectedVersion: 1 }).reason, /Run the test/);
  desk.test();
  assert.equal(desk.submit({ expectedVersion: 2 }).ok, false);
  assert.equal(desk.submit({ expectedVersion: 1 }).ok, true);
  assert.match(desk.decide({ approve: true, version: 1 }).reason, /still shows a break/);
  assert.equal(desk.decide({ approve: false, version: 1, note: "" }).ok, false);
  assert.equal(desk.decide({ approve: false, version: 1, note: "Read both" }).ok, true);
  desk.setClient({ failures: "both", provenance: "type" });
  assert.equal(desk.version, 2); assert.equal(desk.run, null); assert.equal(desk.review.status, "draft");
  desk.test(); desk.submit({ expectedVersion: 2 });
  assert.equal(desk.decide({ approve: true, version: 2 }).ok, true);
  assert.equal(desk.challenge().strongest, null);
  desk.setPartner({ version: "1.0.0" });
  assert.equal(desk.review.status, "draft"); assert.match(desk.review.note, /no longer counts/);
});
test("the first objection is a silent break with the current partner", () => {
  const list = objections("4.0.0", TYPICAL_CLIENT, {});
  assert.match(list[0].objection, /^With this partner/); assert.equal(list[0].kind, "breaks with no error");
});
