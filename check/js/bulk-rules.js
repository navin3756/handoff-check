// What each version of HL7's FHIR Bulk Data Access guide says about an export, and what
// that does to a client. Plain functions: no page, no network, no model. The page, the
// assistant, the bridge other sites call, the command-line tool and the tests share it.
//
// Rules read from the guide's own source, https://github.com/HL7/bulk-data, at tags
// v1.0.0 (2020-07-02), 3.0.0 (2025-11-19) and 4.0.0 (2026-12-08).

export const VERSIONS = ["1.0.0", "3.0.0", "4.0.0"];

export const RULES = {
  "1.0.0": {
    name: "STU 1, the version CMS-0057-F names",
    kickoff: { get: true, post: false, text: "Defines the kick-off as a GET. POST isn't described." },
    failures: { field: "error", text: "Failed resources are listed in the manifest's \"error\" array." },
    provenance: { byDefault: true, associated: false, text: "Never mentions Provenance. With no _type, a server returns every resource type it supports." },
    token: { exact: false, text: "A file request needs a valid access token." },
  },
  "3.0.0": {
    name: "STU 3",
    kickoff: { get: true, post: true, text: "Servers must accept GET and may accept POST." },
    failures: { field: "error", text: "Failed resources are listed in the manifest's \"error\" array." },
    provenance: { byDefault: true, associated: true, text: "Available Provenance must be included unless the request rules it out." },
    token: { exact: false, text: "The token's scopes must cover every resource being exported." },
  },
  "4.0.0": {
    name: "STU 4",
    kickoff: { get: false, post: true, text: "POST only. A server that doesn't accept GET must answer 405." },
    failures: { field: "outcome", text: "The \"error\" array is renamed \"outcome\". A partial export must point to its failures there." },
    provenance: { byDefault: false, associated: true, text: "Nothing is added unless the request asks, or the server's default export already has it." },
    token: { exact: true, text: "Status and file requests need the kick-off token's exact scopes. Broader or narrower gets a 403." },
  },
};

// How a client behaves. Each value says what the client does, in words a data team uses.
export const SETTINGS = {
  kickoff: {
    label: "Starts the export with",
    options: { get: "GET", post: "POST", "read-first": "What the server lists" },
  },
  failures: {
    label: "Looks for failures in",
    options: { error: "\"error\" only", outcome: "\"outcome\" only", both: "Both" },
  },
  provenance: {
    label: "Gets Provenance by",
    options: { assume: "Assuming it's included", associated: "includeAssociatedData", type: "Listing it in _type" },
  },
  token: {
    label: "Downloads files with",
    options: { same: "The kick-off token", standing: "A separate, broader token" },
  },
};

export const AREAS = Object.keys(SETTINGS);

// A client that already fixed the break everyone notices, and none of the quiet ones.
export const TYPICAL_CLIENT = { kickoff: "read-first", failures: "error", provenance: "assume", token: "same" };

export function settingsProblem(settings) {
  for (const area of AREAS) {
    if (!Object.hasOwn(SETTINGS[area].options, settings?.[area])) return `Set "${area}" to one of: ${Object.keys(SETTINGS[area].options).join(", ")}.`;
  }
  return "";
}

const works = (what) => ({ result: "works", what });
const loud = (what) => ({ result: "loud", what });
const silent = (what) => ({ result: "silent", what });

const CHECKS = {
  kickoff(rule, choice) {
    if (choice === "read-first") return works(`The client reads the server's CapabilityStatement and uses ${rule.kickoff.post ? "POST" : "GET"}.`);
    if (rule.kickoff[choice]) return works(`The server accepts ${choice.toUpperCase()}.`);
    return loud(choice === "get" ? "The server refuses GET with 405. The job never starts." : "This version doesn't describe POST, so the sample server refuses it. The job never starts.");
  },
  failures(rule, choice) {
    const { field } = rule.failures;
    if (choice === "both" || choice === field) return works(`The client reads "${field}", where this version lists failures.`);
    return silent(`Failures are in "${field}" and the client only reads "${choice}". It reports zero failures.`);
  },
  provenance(rule, choice) {
    if (choice === "type") return works("The request names Provenance along with every other type it wants.");
    if (choice === "associated") {
      return rule.provenance.associated ? works("The request asks for Provenance with includeAssociatedData.")
        : loud("This version has no includeAssociatedData, so the sample server refuses the request with 400.");
    }
    return rule.provenance.byDefault ? works("Provenance arrives without asking.")
      : silent("Nobody asked for Provenance, so it isn't sent. The export still completes.");
  },
  token(rule, choice) {
    if (choice === "same") return works("Files are requested with the kick-off token.");
    return rule.token.exact ? loud("The token's scopes don't match the kick-off token's, so file requests get 403.")
      : works("This version accepts a valid token that covers the data.");
  },
};

/** Check one client against one version, area by area. */
export function compare(version, settings) {
  const rule = RULES[version];
  return AREAS.map((area) => ({ area, setting: settings[area], rule: rule[area].text, ...CHECKS[area](rule, settings[area]) }));
}

/**
 * Find settings that work with every given version, changing as few as possible.
 *
 * It tries every combination, so "the fewest changes" is counted, not guessed.
 */
export function safeSettings(versions, settings) {
  let combos = [{}];
  for (const area of AREAS) {
    combos = combos.flatMap((combo) => Object.keys(SETTINGS[area].options).map((option) => ({ ...combo, [area]: option })));
  }
  const good = combos.filter((combo) => versions.every((version) => compare(version, combo).every((check) => check.result === "works")));
  const changed = (combo) => AREAS.filter((area) => combo[area] !== settings[area]);
  // Between equal counts, prefer what adapts to a server over what fits today's versions.
  const adapts = (combo) => (combo.kickoff === "read-first" ? 0 : 1) + (combo.failures === "both" ? 0 : 1) + (combo.provenance === "type" ? 0 : 1);
  good.sort((a, b) => changed(a).length - changed(b).length || adapts(a) - adapts(b));
  const best = good[0];
  return {
    combinationsTried: combos.length,
    combinationsThatWork: good.length,
    settings: best,
    changes: changed(best).map((area) => ({ area, label: SETTINGS[area].label, from: SETTINGS[area].options[settings[area]], to: SETTINGS[area].options[best[area]] })),
  };
}

/** The strongest case against signing off on this client, from the rules alone. */
export function objections(version, settings, lastRun) {
  const found = [];
  for (const other of VERSIONS) {
    for (const check of compare(other, settings)) {
      if (check.result === "works") continue;
      const now = other === version;
      found.push({
        weight: (now ? 4 : 0) + (check.result === "silent" ? 2 : 1),
        version: other,
        area: check.area,
        kind: check.result === "silent" ? "breaks with no error" : "breaks with an error",
        objection: `${now ? "With this partner" : `With a partner on ${other}`}: ${check.what}`,
      });
    }
  }
  if (!lastRun) found.push({ weight: 5, version, area: "evidence", kind: "not tested", objection: "No test has been run on the current settings, so there is nothing to sign off yet." });
  found.sort((a, b) => b.weight - a.weight);
  return found.map(({ weight, ...rest }) => rest);
}
