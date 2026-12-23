// What Handoff Check shares with other agent sites: two calculations over HL7's public
// rules. They read nothing from this page or its visitor, so any site may call them.
import { HandoffDesk } from "../js/handoff-desk.js";
import { SCHEMAS } from "../js/action-schemas.js";

const share = (name, description, run) => ({ name, description, effect: "read", availability: "bridge", callerOrigins: ["*"], inputSchema: SCHEMAS.compare, execute: (args) => run(new HandoffDesk(), args) });

export function registerActions(actions) {
  actions.register(share("compare_versions", "Check a Bulk Data client's settings against the rules of versions 1.0.0, 3.0.0 and 4.0.0. Returns each rule and whether the client works, breaks with an error or breaks with no error. Settings left out come from a typical client.", (desk, args) => desk.compareVersions(args)));
  actions.register(share("find_safe_settings", "Find the fewest client changes that work with every Bulk Data version given, or all three.", (desk, args) => desk.findSafeSettings(args)));
}
