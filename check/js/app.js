// The page. Buttons and the assistant call the same HandoffDesk, so they can't disagree.
import { AREAS, RULES, SETTINGS, VERSIONS, compare } from "./bulk-rules.js";
import { HandoffDesk } from "./handoff-desk.js";

const TYPE_NAMES = { Patient: "Members", Coverage: "Coverage", Encounter: "Visits", Condition: "Conditions", MedicationRequest: "Prescriptions", ExplanationOfBenefit: "Claims and prior authorizations" };
const AREA_NAMES = { kickoff: "Starting the export", failures: "Seeing failures", provenance: "Knowing the source", token: "Downloading files" };
const RESULT_WORDS = { works: "Works", loud: "Breaks with an error", silent: "Breaks silently" };

const SAMPLES = {
  capability: { resourceType: "CapabilityStatement", status: "active", kind: "instance", fhirVersion: "4.0.1", rest: [{ mode: "server", resource: [{ type: "Group", operation: [
    { name: "export", definition: "http://hl7.org/fhir/uv/bulkdata/OperationDefinition/group-export|3.0.0" },
    { name: "export-v4", definition: "http://hl7.org/fhir/uv/bulkdata/OperationDefinition/group-export|4.0.0" }] }] }] },
  manifest: { transactionTime: "2027-01-04T08:00:00Z", requiresAccessToken: true, output: [
    { type: "Patient", url: "https://old-plan.example/files/1" }, { type: "ExplanationOfBenefit", url: "https://old-plan.example/files/2" }],
  outcome: [{ type: "OperationOutcome", url: "https://old-plan.example/files/3" }] },
};

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") node.className = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key in node && typeof value !== "string") node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.filter((child) => child !== null && child !== undefined && child !== ""));
  return node;
}
const $ = (selector) => document.querySelector(selector);

class HandoffPage {
  constructor() {
    this.desk = new HandoffDesk();
    this.role = "team";
    $("#partner-version").append(...VERSIONS.map((version) => el("option", { value: version }, `${version} (${RULES[version].name.split(",")[0]})`)));
    $("#partner-version").addEventListener("change", (event) => this.setPartner({ version: event.target.value }));
    $("#run-test").addEventListener("click", () => this.test());
    $("#find-fix").addEventListener("click", () => this.showFix());
    $("#inspect-run").addEventListener("click", () => this.inspect($("#inspect-text").value));
    for (const button of document.querySelectorAll("[data-sample]")) {
      button.addEventListener("click", () => {
        $("#inspect-text").value = JSON.stringify(SAMPLES[button.dataset.sample], null, 2);
        this.inspect($("#inspect-text").value);
      });
    }
    for (const button of document.querySelectorAll("[data-role]")) button.addEventListener("click", () => this.setRole(button.dataset.role));
    // Open on a finished test, so the problem is on screen before anyone clicks.
    this.desk.test();
    this.render();
  }

  // What the assistant's actions and the page's controls both call.
  getState() { return this.desk.getState(); }
  compareVersions(args) { return this.desk.compareVersions(args); }
  findSafeSettings(args) { return this.desk.findSafeSettings(args); }
  challenge() { return this.desk.challenge(); }
  checkSubmit(args) { return this.desk.checkSubmit(args); }

  after(result) {
    this.render();
    return result;
  }
  setPartner(args) { $("#fix-result").replaceChildren(); return this.after(this.desk.setPartner(args)); }
  setClient(args) { $("#fix-result").replaceChildren(); return this.after(this.desk.setClient(args)); }
  test() { return this.after(this.desk.test()); }
  submit(args) { return this.after(this.desk.submit(args)); }

  setRole(role) {
    this.role = role;
    for (const button of document.querySelectorAll("[data-role]")) button.setAttribute("aria-pressed", String(button.dataset.role === role));
    this.renderReview();
    if (role === "reviewer") $("#review").scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }

  render() {
    $("#partner-version").value = this.desk.partner.version;
    this.renderResult();
    this.renderChecks();
    this.renderReview();
  }

  renderResult() {
    const { run } = this.desk;
    const body = $("#result-body");
    $("#run-test").textContent = run ? "Run it again" : "Run the test";
    if (!run) {
      body.replaceChildren(el("p", { class: "empty" }, "The setup changed. Run the test to see what this client would report, and what would really arrive."));
      return;
    }
    const { truth, client } = run;
    const loud = run.ending === "loud";
    const left = el("div", { class: "says" },
      el("h3", {}, "Your client says"),
      el("p", { class: "big" }, client.status),
      el("p", {}, loud ? client.message : client.failures ? `${client.failures} failures to follow up` : "0 failures"));
    const right = el("div", { class: `truth ${run.ending}` },
      el("h3", {}, "What really happened"),
      el("p", { class: "big" }, loud ? "Nothing arrived" : `${truth.arrived} of ${truth.sent} records arrived`),
      el("p", {}, loud ? "Annoying, but you'd notice." : run.ending === "clean" ? "5 records failed, your client knows, and every record has its source." : "5 records failed for one member, including a prior authorization."),
      !loud && run.checks[1].result === "silent" ? el("p", { class: "gap" }, "Nobody was told.") : null,
      !loud && !truth.provenance ? el("p", { class: "gap" }, "No record says where it came from.") : null);
    const grid = el("div", { class: `grid ${truth.provenance ? "" : "unsourced"}`, role: "img", "aria-label": loud ? "No records arrived." : `${truth.arrived} records arrived and ${truth.lost} are missing.` });
    for (const [type, name] of Object.entries(TYPE_NAMES)) {
      const cells = run.records.filter((record) => record.type === type);
      grid.append(el("div", { class: "group" }, el("span", { class: "group-name" }, name),
        el("span", { class: "cells" }, ...cells.map((record) => el("i", { class: record.arrived ? "in" : "out", title: `Member ${record.member}${record.priorAuth ? ", prior authorization" : ""}: ${record.arrived ? "arrived" : "missing"}` })))));
    }
    const legend = el("p", { class: "legend" }, el("i", { class: "in" }), "arrived with its source ", el("i", { class: "in bare" }), "arrived, source unknown ", el("i", { class: "out" }), "missing");
    const trace = el("details", { class: "trace" }, el("summary", {}, `See the ${run.trace.length} messages`),
      ...run.trace.map((message) => el("div", { class: `message ${message.from}` }, el("p", {}, el("b", {}, message.from === "client" ? "New plan" : "Old plan"), ` ${message.title}`), el("pre", {}, message.body))));
    body.replaceChildren(el("div", { class: "receipts" }, left, right), grid, legend, trace);
  }

  renderChecks() {
    const checks = compare(this.desk.partner.version, this.desk.settings);
    $("#checks").replaceChildren(...checks.map((check) => {
      const id = `set-${check.area}`;
      const select = el("select", { id }, ...Object.entries(SETTINGS[check.area].options).map(([value, words]) => el("option", { value }, words)));
      select.value = check.setting;
      select.addEventListener("change", () => {
        this.setClient({ [check.area]: select.value });
        $(`#${id}`).focus();
      });
      return el("div", { class: `check ${check.result}` },
        el("h3", {}, AREA_NAMES[check.area]),
        el("div", { class: "does" }, el("label", { for: id }, SETTINGS[check.area].label), select),
        el("p", { class: "rule" }, el("b", {}, `${this.desk.partner.version}: `), check.rule),
        el("p", { class: "verdict" }, el("strong", {}, RESULT_WORDS[check.result]), ` ${check.what}`));
    }));
  }

  showFix() {
    const fix = this.desk.findSafeSettings({});
    const box = $("#fix-result");
    if (!fix.changes.length) {
      box.replaceChildren(el("p", {}, `No change needed. These settings work with ${VERSIONS.join(", ")}.`));
      return;
    }
    box.replaceChildren(
      el("p", {}, `${fix.changes.length} ${fix.changes.length === 1 ? "change makes" : "changes make"} this client work with every version here. Tried all ${fix.combinationsTried} setups.`),
      el("ul", {}, ...fix.changes.map((change) => el("li", {}, `${change.label}: `, el("s", {}, change.from), ` ${change.to}`))),
      el("button", { type: "button", class: "primary", onclick: () => { this.setClient(fix.settings); this.test(); } }, "Apply and test"));
  }

  renderReview() {
    const { review, version, run } = this.desk;
    const body = $("#review-body");
    const words = { draft: "Not sent for review yet.", waiting: "Waiting for a reviewer.", returned: "Sent back for changes.", approved: "Approved." };
    const parts = [el("p", { class: `status ${review.status}` }, el("strong", {}, `Setup ${version}. `), words[review.status], review.note ? ` ${review.note}` : "")];
    const message = el("p", { class: "message-line", role: "alert" });
    if (this.role === "reviewer") {
      const { strongest, summary } = this.desk.challenge();
      parts.push(el("p", {}, el("b", {}, "Strongest objection: "), strongest ? strongest.objection : summary));
      if (review.status === "waiting") {
        const note = el("input", { id: "review-note", type: "text", maxlength: "200" });
        const decide = (approve) => () => {
          const result = this.desk.decide({ approve, version, note: note.value });
          if (result.ok) this.renderReview();
          else message.textContent = result.reason;
        };
        parts.push(el("label", { for: "review-note" }, "Note to the data team"), note,
          el("div", { class: "row" }, el("button", { type: "button", class: "primary", onclick: decide(true) }, "Approve this setup"), el("button", { type: "button", onclick: decide(false) }, "Send it back")));
      } else if (review.status === "draft") parts.push(el("p", {}, "Nothing to decide yet. The data team sends a tested setup first."));
      parts.push(el("p", { class: "small" }, "Only these buttons approve a setup. The assistant has no action for it."));
    } else {
      if (["draft", "returned"].includes(review.status)) {
        parts.push(el("div", { class: "row" }, el("button", { type: "button", class: "primary", onclick: () => {
          const result = this.desk.submit({ expectedVersion: this.desk.version });
          if (result.ok) this.renderReview();
          else message.textContent = result.reason;
        } }, "Send for review")));
      }
      if (review.status === "waiting") parts.push(el("p", { class: "small" }, "Switch to Reviewer at the top to see their side."));
    }
    if (run) parts.push(el("div", { class: "row" }, el("button", { type: "button", class: "plain", onclick: () => this.download() }, "Download the test plan")));
    body.replaceChildren(...parts, message);
  }

  download() {
    const link = el("a", { href: URL.createObjectURL(new Blob([this.desk.plan()], { type: "text/markdown" })), download: `charttransfer-setup-${this.desk.version}.md` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  inspect(text) {
    const report = this.desk.inspect(text);
    const box = $("#inspect-result");
    if (!report.ok) {
      box.replaceChildren(el("p", { class: "problem" }, report.reason));
      return;
    }
    const breaks = report.forThisClient.flatMap((entry) => entry.breaks.map((item) => el("li", { class: item.result }, `${entry.version}: ${item.what}`)));
    box.replaceChildren(
      el("p", {}, el("strong", {}, `${report.kind === "export manifest" ? "Export manifest" : "CapabilityStatement"}. `), report.versions.length ? `Fits version ${report.versions.join(" or ")}.` : "No version found."),
      el("ul", {}, ...report.notes.map((note) => el("li", {}, note))),
      breaks.length ? el("div", {}, el("p", {}, "What your client's settings would hit:"), el("ul", {}, ...breaks)) : el("p", {}, report.versions.length ? "Your client's settings work with it." : ""),
      report.versions.length ? el("div", { class: "row" }, ...report.versions.map((version) => el("button", { type: "button", onclick: () => { this.setPartner({ version, source: `read from a ${report.kind}` }); this.test(); $("#result-title").scrollIntoView({ block: "start" }); } }, `Test against ${version}`))) : null);
  }
}

export class App {
  static page = typeof document === "undefined" ? null : new HandoffPage();
}
