// One handoff being prepared: the partner's version, the client's settings, the last test
// and the review. Any change makes a new version, and a review belongs to one version, so
// nobody signs off on settings that changed afterwards.
import { AREAS, SETTINGS, TYPICAL_CLIENT, VERSIONS, RULES, compare, objections, safeSettings, settingsProblem } from "./bulk-rules.js";
import { runHandoff, runSummary } from "./simulator.js";
import { inspectText, inspectForClient } from "./inspect.js";

const refuse = (reason, field) => ({ ok: false, reason, ...(field ? { field } : {}) });

export class HandoffDesk {
  constructor() {
    this.partner = { version: "4.0.0", source: "sample default" };
    this.settings = { ...TYPICAL_CLIENT };
    this.version = 1;
    this.run = null;
    this.review = { status: "draft" };
    this.inspected = null;
  }

  changed() {
    this.version += 1;
    this.run = null;
    this.review = this.review.status === "draft" ? { status: "draft" } : { status: "draft", note: "The setup changed, so the earlier review no longer counts." };
  }

  words(settings = this.settings) {
    return Object.fromEntries(AREAS.map((area) => [area, `${SETTINGS[area].label}: ${SETTINGS[area].options[settings[area]]}`]));
  }

  getState() {
    return {
      setupVersion: this.version,
      partner: { version: this.partner.version, name: RULES[this.partner.version].name, source: this.partner.source },
      client: { settings: { ...this.settings }, inWords: this.words() },
      lastTest: this.run ? runSummary(this.run) : null,
      review: { ...this.review },
      inspectedFile: this.inspected,
      about: "Tests use 84 made-up records for 6 made-up members. CMS-0057-F names Bulk Data 1.0.0 for the Provider Access and Payer-to-Payer APIs, with a January 1, 2027 date for most affected plans.",
    };
  }

  compareVersions({ versions, settings } = {}) {
    const client = { ...this.settings, ...(settings || {}) };
    const bad = settingsProblem(client);
    if (bad) return refuse(bad, "settings");
    return {
      ok: true,
      client: this.words(client),
      versions: (versions?.length ? versions : VERSIONS).map((version) => ({
        version, name: RULES[version].name,
        checks: compare(version, client).map(({ area, result, what, rule }) => ({ area, result: { works: "works", loud: "breaks with an error", silent: "breaks with no error" }[result], why: what, rule })),
      })),
    };
  }

  findSafeSettings({ versions, settings } = {}) {
    const client = { ...this.settings, ...(settings || {}) };
    const bad = settingsProblem(client);
    if (bad) return refuse(bad, "settings");
    const list = versions?.length ? versions : VERSIONS;
    return { ok: true, versions: list, ...safeSettings(list, client) };
  }

  challenge() {
    const list = objections(this.partner.version, this.settings, this.run);
    return { ok: true, setupVersion: this.version, strongest: list[0] || null, others: list.slice(1, 6), summary: list.length ? `${list.length} objections.` : "No objection left: this client was tested, and it works with every version checked. That covers four rules, not mapping, consent, member matching or load." };
  }

  setPartner({ version, source }) {
    if (!VERSIONS.includes(version)) return refuse(`Pick one of ${VERSIONS.join(", ")}.`, "version");
    if (version !== this.partner.version || (source && source !== this.partner.source)) {
      this.partner = { version, source: source || "chosen on this page" };
      this.changed();
    }
    return { ok: true, ...this.getState() };
  }

  setClient(settings) {
    const client = { ...this.settings, ...settings };
    const bad = settingsProblem(client);
    if (bad) return refuse(bad, "settings");
    if (AREAS.some((area) => client[area] !== this.settings[area])) {
      this.settings = client;
      this.changed();
    }
    return { ok: true, ...this.getState() };
  }

  test() {
    this.run = runHandoff(this.partner.version, this.settings);
    return { ok: true, setupVersion: this.version, ...runSummary(this.run) };
  }

  inspect(text) {
    const report = inspectText(text);
    this.inspected = report.ok ? { ...report, forThisClient: inspectForClient(report, this.settings) } : null;
    return report.ok ? this.inspected : report;
  }

  checkSubmit({ expectedVersion }) {
    if (expectedVersion !== this.version) return refuse("The setup changed. Read it again before you send it for review.", "expectedVersion");
    if (this.review.status === "waiting") return refuse("This setup is already with the reviewer.");
    if (this.review.status === "approved") return refuse("This setup is already approved.");
    if (!this.run) return refuse("Run the test first. A reviewer needs a result to look at.");
    return { ok: true, summary: { "Partner runs": `Bulk Data ${this.partner.version}`, ...Object.fromEntries(AREAS.map((area) => [SETTINGS[area].label, SETTINGS[area].options[this.settings[area]]])), "Test result": runSummary(this.run).ending } };
  }

  submit(args) {
    const check = this.checkSubmit(args);
    if (!check.ok) return check;
    this.review = { status: "waiting", setupVersion: this.version };
    return { ok: true, status: "waiting for a person to review", setupVersion: this.version };
  }

  // Only the reviewer's buttons on the page call this. It is not an agent action.
  decide({ approve, version, note }) {
    if (this.review.status !== "waiting" || version !== this.version) return refuse("This setup changed. Look at it again.");
    if (approve && this.run?.ending !== "clean") return refuse("The test still shows a break, so this can't be approved. Send it back.");
    if (!approve && !note?.trim()) return refuse("Say what needs to change.", "note");
    this.review = { status: approve ? "approved" : "returned", setupVersion: this.version, ...(note?.trim() ? { note: note.trim() } : {}) };
    return { ok: true };
  }

  /** A test plan a data team can paste into a ticket. */
  plan() {
    const objection = this.challenge();
    const lines = [
      `# ChartTransfer record transfer check, setup ${this.version}`, "",
      `Partner: FHIR Bulk Data Access ${this.partner.version} (${this.partner.source})`,
      `Review: ${this.review.status}${this.review.note ? `. ${this.review.note}` : ""}`, "",
      "## Client settings", "", ...AREAS.map((area) => `- ${SETTINGS[area].label}: ${SETTINGS[area].options[this.settings[area]]}`), "",
      "## Result on synthetic data", "",
      ...(this.run ? [`${runSummary(this.run).clientReports} ${runSummary(this.run).whatHappened}`, "", ...this.run.checks.map((check) => `- ${check.area}: ${{ works: "works", loud: "BREAKS WITH AN ERROR", silent: "BREAKS WITH NO ERROR" }[check.result]}. ${check.what}`)] : ["Not run."]), "",
      "## Strongest objection", "", objection.strongest ? objection.strongest.objection : objection.summary, "",
      "## Run these against the partner's test server", "",
      "1. Read the CapabilityStatement before kick-off. Pass: the client uses a method that server accepts.",
      "2. Export a group with one record you know will fail. Pass: the client reports that failure.",
      "3. Count Provenance. Pass: there is provenance for the records you received, on every job.",
      "4. Download files with the token your scheduled job really uses. Pass: no 403.", "",
      "Source for the rules: https://github.com/HL7/bulk-data, tags v1.0.0, 3.0.0 and 4.0.0.",
    ];
    return `${lines.join("\n")}\n`;
  }
}
