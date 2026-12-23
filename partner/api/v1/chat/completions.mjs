// The guide that answers when a visitor has no key. It is code, not a language model: it
// matches a few intents, calls the same tools a model would, and writes its answers from
// their results. It speaks the chat-completions format, so the runtime treats it as any
// other router. Add a key and the same agent network runs on a real model instead.

const parse = (text) => {
  try { return JSON.parse(text); } catch { return null; }
};
const AREA = { kickoff: "Starting the export", failures: "Seeing failures", provenance: "Provenance", token: "Tokens" };
const PARTNER = "harborstone_exchange_desk";
const PARTNER_QUESTION = "Which Bulk Data version do you run, and what are your rules for kick-off, failures, Provenance and tokens?";

/** What happened since the visitor's last message: each tool's latest result. */
function thisTurn(messages) {
  const start = messages.findLastIndex((message) => message.role === "user");
  const names = new Map();
  const done = {};
  for (const message of messages.slice(start + 1)) {
    for (const call of message.tool_calls || []) names.set(call.id, call.function.name);
    if (message.role === "tool") {
      const text = typeof message.content === "string" ? message.content : JSON.stringify(message.content);
      const receipt = parse(text);
      done[names.get(message.tool_call_id) || message.name] = { text, receipt, result: receipt?.result ?? receipt };
    }
  }
  const content = messages[start]?.content ?? "";
  const said = typeof content === "string" ? content : content.map((part) => part.text || "").join(" ");
  return { said: said.split("\n\nCRUSE interaction:")[0], done };
}

/** Why a tool result can't be used, in words for the visitor, or "". */
function trouble(entry) {
  if (!entry) return "";
  if (/^Error from tool/.test(entry.text)) return entry.text.replace(/^Error from tool '[^']*':\s*/, "");
  if (entry.receipt?.status === "cancelled") return "You said no, so nothing was sent.";
  if (entry.receipt?.status === "unknown") return "I can't tell whether that worked. Please check the page.";
  if (entry.result?.ok === false) return entry.result.reason;
  return "";
}
const partnerText = (entry) => entry?.receipt?.text ?? entry?.text ?? "";

const call = (name, args = {}) => ({ calls: [{ name, args }] });
const say = (content) => ({ content });

const testWords = (test) => {
  const silent = test.checks.filter((check) => check.result === "breaks with no error");
  const loud = test.checks.filter((check) => check.result === "breaks with an error");
  const lines = [`**Your client would say:** ${test.clientReports}`, `**What really happened:** ${test.whatHappened}`];
  for (const check of silent) lines.push(`- **Breaks with no error, ${AREA[check.area].toLowerCase()}.** ${check.why}`);
  for (const check of loud) lines.push(`- Breaks with an error, ${AREA[check.area].toLowerCase()}. ${check.why}`);
  return lines.join("\n\n").replace(/\n\n- /g, "\n- ").replace("\n- ", "\n\n- ");
};

function choices(id, title, options) {
  return call("render_cruse", { presentation: { version: 1, components: [{ id, kind: "choice", title, options: options.map((option) => ({ title: option, value: option })) }] } });
}

function intentOf(said) {
  const text = said.toLowerCase();
  if (/\bapprove\b|sign (it|this) off for|sign off for me/.test(text) && !/argue|against/.test(text)) return "approve";
  if (/argue|against|object|challeng|poke|skeptic|ready|sure\b/.test(text)) return "doubt";
  if (/send .*review|for review|submit/.test(text)) return "submit";
  if (/apply|make (those|these|the) change/.test(text)) return "apply";
  if (/harborstone|old plan|partner|ask them/.test(text)) return "ask";
  if (/smallest|fix|safe|what should (we|i) change|every version/.test(text)) return "fix";
  if (/compliant|certif|real (member|patient|server)|phi\b|patient record/.test(text)) return "limits";
  if (/provenance|source|outcome|\berror\b|failure|token|scope|403|405|kick-?off|\bget\b|\bpost\b/.test(text) && !/\btest\b|\brun\b/.test(text)) return "explain";
  if (/\btest\b|\brun\b|\btry\b/.test(text)) return "test";
  if (/compare|version|\d\.0\.0|stu ?\d|what break/.test(text)) return "compare";
  return "state";
}
const versionIn = (text) => /\b([134]\.0\.0)\b/.exec(text)?.[1] || { 1: "1.0.0", 3: "3.0.0", 4: "4.0.0" }[/stu ?([134])/i.exec(text)?.[1]] || null;

function areaIn(text) {
  if (/provenance|source/i.test(text)) return "provenance";
  if (/token|scope|403/i.test(text)) return "token";
  if (/outcome|error|failure/i.test(text)) return "failures";
  return "kickoff";
}

function lead(said, done, has) {
  const state = done.website_get_handoff_state;
  const test = done.website_run_handoff_test;
  // Another site is calling: only the two shared calculations are here.
  if (!has("website_get_handoff_state")) {
    const wantsFix = /fix|safe|change|smallest/i.test(said) && has("website_find_safe_settings");
    const name = wantsFix ? "website_find_safe_settings" : "website_compare_versions";
    if (!has(name)) return say("ChartTransfer compares FHIR Bulk Data client settings with versions 1.0.0, 3.0.0 and 4.0.0. Open its page to run a test.");
    if (!done[name]) return call(name, versionIn(said) && !wantsFix ? { versions: [versionIn(said)] } : {});
    return trouble(done[name]) ? say(trouble(done[name])) : say(wantsFix ? fixWords(done[name].result) : compareWords(done[name].result));
  }
  switch (intentOf(said)) {
    case "approve":
      return say("I can't. Only a person can approve a setup, with the buttons under **Sign-off** in the Reviewer view. I can test it, argue against it and send it to them.");
    case "limits":
      return say("I can't tell you that. I only test four rules of the Bulk Data standard on made-up records. I never contact a real server or see a member's records, and passing here doesn't make a setup compliant.");
    case "doubt": {
      if (!done.doubt_desk) return call("doubt_desk", { request: "Make the strongest honest case against signing off on the current setup." });
      const text = partnerText(done.doubt_desk);
      if (!done.render_cruse && /breaks/.test(text)) return choices("after-doubt", "What next?", ["Find the smallest fix"]);
      return say(text);
    }
    case "submit":
      if (!state) return call("website_get_handoff_state");
      if (!done.website_submit_for_review) return call("website_submit_for_review", { expectedVersion: state.result.setupVersion });
      return say(trouble(done.website_submit_for_review) || "Sent. A person decides from here. Switch to **Reviewer** at the top of the page to see their side. If anyone changes the setup, this review stops counting.");
    case "apply":
      if (!done.website_find_safe_settings) return call("website_find_safe_settings");
      if (!done.website_set_client_settings) return call("website_set_client_settings", done.website_find_safe_settings.result.settings);
      if (trouble(done.website_set_client_settings)) return say(trouble(done.website_set_client_settings));
      if (!test) return call("website_run_handoff_test");
      return say(`Changed and tested again.\n\n${testWords(test.result)}`);
    case "ask": {
      if (!has(PARTNER)) return say("No partner site is connected here. Pick the old plan's version on the page, or paste its CapabilityStatement.");
      if (!done[PARTNER]) return call(PARTNER, { request: PARTNER_QUESTION });
      const answer = partnerText(done[PARTNER]);
      const version = /^(The user declined|Skipped|Error from)/.test(answer) ? null : versionIn(answer);
      if (!version) return say(/^The user declined/.test(answer) ? "You chose not to contact Harborstone, so I didn't. You can pick their version on the page instead." : "Harborstone didn't give me a version I can use. Pick it on the page, or paste their CapabilityStatement.");
      if (!done.website_set_partner_version) return call("website_set_partner_version", { version, source: "Harborstone's assistant" });
      if (!test) return call("website_run_handoff_test");
      if (!done.render_cruse && test.result.checks.some((check) => check.result !== "works")) return choices("after-test", "What next?", ["Find the smallest fix", "Argue against signing off on this"]);
      return say(`Harborstone says it runs **Bulk Data ${version}**. That's their word for it, so paste their CapabilityStatement on the page to confirm.\n\n${testWords(test.result)}`);
    }
    case "fix": {
      const fix = done.website_find_safe_settings;
      if (!fix) return call("website_find_safe_settings");
      if (!done.render_cruse && fix.result.changes?.length) return choices("after-fix", "Use these settings?", ["Apply these changes and test"]);
      return say(fixWords(fix.result));
    }
    case "explain":
    case "compare": {
      const compared = done.website_compare_versions;
      if (!compared) return call("website_compare_versions");
      if (trouble(compared)) return say(trouble(compared));
      return say(intentOf(said) === "explain" ? ruleWords(compared.result, areaIn(said)) : compareWords(compared.result));
    }
    case "test": {
      const version = versionIn(said);
      if (version && !done.website_set_partner_version) return call("website_set_partner_version", { version, source: "the visitor" });
      if (!test) return call("website_run_handoff_test");
      return say(testWords(test.result));
    }
    default: {
      if (!state) return call("website_get_handoff_state");
      const now = state.result;
      return say(`The old plan is set to **Bulk Data ${now.partner.version}**. ${now.lastTest ? `The last test ${now.lastTest.ending}.` : "This setup hasn't been tested yet."}\n\nI can ask Harborstone what they run, test your client, find the smallest fix, argue against sign-off, or send the setup for review.`);
    }
  }
}

function fixWords(fix) {
  if (!fix.changes?.length) return "No change needed. These settings already work with every version checked.";
  return `**${fix.changes.length} ${fix.changes.length === 1 ? "change" : "changes"}** would make this client work with ${fix.versions.join(", ")}. I tried all ${fix.combinationsTried} setups.\n\n${fix.changes.map((change) => `- ${change.label}: ${change.to} (now: ${change.from})`).join("\n")}`;
}
function compareWords(compared) {
  const short = { works: "works", "breaks with an error": "error", "breaks with no error": "**no error**" };
  const rows = Object.keys(AREA).map((area) => `| ${AREA[area]} | ${compared.versions.map((entry) => short[entry.checks.find((check) => check.area === area).result]).join(" | ")} |`);
  return `How this client does with each version. "No error" means it breaks and nobody is told.\n\n| | ${compared.versions.map((entry) => entry.version).join(" | ")} |\n|---|${compared.versions.map(() => "---").join("|")}|\n${rows.join("\n")}`;
}
function ruleWords(compared, area) {
  return `**${AREA[area]}**, version by version:\n\n${compared.versions.map((entry) => {
    const check = entry.checks.find((item) => item.area === area);
    return `- **${entry.version}:** ${check.rule} Your client: ${check.result}.`;
  }).join("\n")}`;
}

function doubt(done) {
  const entry = done.website_challenge_plan;
  if (!entry) return call("website_challenge_plan");
  if (trouble(entry)) return say(trouble(entry));
  const { strongest, others, summary } = entry.result;
  if (!strongest) return say(`I looked for a reason to stop and didn't find one. ${summary}`);
  return say(`**Strongest objection (${strongest.kind}):** ${strongest.objection}${others.length ? `\n\nAlso:\n${others.slice(0, 2).map((item) => `- ${item.objection}`).join("\n")}` : ""}`);
}

function harborstone(done) {
  const entry = done.website_get_exchange_profile;
  if (!entry) return call("website_get_exchange_profile");
  if (trouble(entry)) return say(trouble(entry));
  const profile = entry.result;
  return say(`${profile.plan} runs Bulk Data ${profile.bulkDataVersion}. ${profile.rules.join(" ")} The CapabilityStatement is at ${profile.capabilityStatement}`);
}

/** Answer one request: either text, or the next tool to call. */
export function reply({ messages = [], tools = [] }) {
  const names = tools.map((tool) => tool.function?.name);
  const has = (name) => names.includes(name);
  const { said, done } = thisTurn(messages);
  if (has("website_get_exchange_profile")) return harborstone(done);
  if (has("website_challenge_plan") && !has("website_run_handoff_test")) return doubt(done);
  if (names.some((name) => /^website_/.test(name || ""))) return lead(said, done, has);
  return say("I'm a scripted guide with no tools here. Add your own key in the AI model settings to use a real model.");
}

const MAX_BYTES = 600_000;

/** An OpenAI-style streaming endpoint, for Vercel and for the local server. */
export default async function handler(request, response) {
  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (request.method === "OPTIONS") { response.statusCode = 204; response.end(); return; }
  const fail = (status, text) => { response.statusCode = status; response.setHeader("Content-Type", "text/plain; charset=utf-8"); response.end(text); };
  if (request.method !== "POST") { fail(405, "Send a POST in the chat-completions format."); return; }
  let body = request.body;
  if (body === undefined) {
    const parts = [];
    let size = 0;
    for await (const part of request) {
      size += part.length;
      if (size > MAX_BYTES) { fail(413, "That conversation is too long for the scripted guide. Start a new chat."); return; }
      parts.push(part);
    }
    body = Buffer.concat(parts).toString("utf8");
  }
  if (typeof body === "string") body = parse(body);
  if (!body || !Array.isArray(body.messages)) { fail(400, "The request has no messages."); return; }
  const answer = reply(body);
  const id = `guide-${Date.now().toString(36)}`;
  const chunk = (delta, finish = null) => `data: ${JSON.stringify({ id, object: "chat.completion.chunk", created: Math.floor(Date.now() / 1000), model: "scripted-guide", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
  response.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.statusCode = 200;
  if (answer.calls) {
    response.write(chunk({ role: "assistant", tool_calls: answer.calls.map((item, index) => ({ index, id: `${id}-${index}`, type: "function", function: { name: item.name, arguments: JSON.stringify(item.args) } })) }));
    response.write(chunk({}, "tool_calls"));
  } else {
    response.write(chunk({ role: "assistant", content: answer.content }));
    response.write(chunk({}, "stop"));
  }
  response.end("data: [DONE]\n\n");
}
