// The operations the agents may call. Each one wraps what the page's own controls use.
// Approving a setup is not here on purpose: only a person can, with the page's buttons.
import { App } from "./js/app.js";
import { SCHEMAS } from "./js/action-schemas.js";

const page = App.page;

export function registerActions(actions) {
  actions.register({ name: "get_handoff_state", effect: "read", inputSchema: SCHEMAS.none, execute: () => page.getState(),
    description: "Read the setup on this page: its version number, the partner's Bulk Data version, the client's settings, the last test, the review status and findings from a pasted file. Call it before you describe the setup, and again in the turn you send it for review." });
  actions.register({ name: "compare_versions", effect: "read", inputSchema: SCHEMAS.compare, execute: (args) => page.compareVersions(args),
    description: "Check a client's settings against the rules of Bulk Data 1.0.0, 3.0.0 and 4.0.0. Returns each version's rule and whether the client works, breaks with an error or breaks with no error. Settings you leave out come from the page. Changes nothing. Use it for any question about what a version requires." });
  actions.register({ name: "find_safe_settings", effect: "read", inputSchema: SCHEMAS.compare, execute: (args) => page.findSafeSettings(args),
    description: "Find the fewest client changes that work with every version given, or all three. It tries every combination. Changes nothing. Returns the settings to pass to set_client_settings." });
  actions.register({ name: "challenge_plan", effect: "read", inputSchema: SCHEMAS.none, execute: () => page.challenge(),
    description: "List the objections to signing off on the setup as it stands, strongest first, from the rules and the last test. Changes nothing." });
  actions.register({ name: "set_partner_version", effect: "write", inputSchema: SCHEMAS.partner, execute: (args) => page.setPartner(args),
    description: "Set the Bulk Data version the old plan runs. Call it when the visitor names a version, or when the partner's assistant has just stated one. Any change clears the last test and the review." });
  actions.register({ name: "set_client_settings", effect: "write", inputSchema: SCHEMAS.client, execute: (args) => page.setClient(args),
    description: "Change how the visitor's client behaves. Call it only when the visitor asks for the change. Any change clears the last test and the review." });
  actions.register({ name: "run_handoff_test", effect: "write", inputSchema: SCHEMAS.none, execute: () => page.test(),
    description: "Run the current setup on made-up records in the page and show the result. Returns what the client reports and what really happened. Sends nothing anywhere. Call it when the visitor asks for a test, after any changes they asked for." });
  actions.register({ name: "submit_for_review", effect: "irreversible", inputSchema: SCHEMAS.submit, execute: (args) => page.submit(args),
    description: "Send this tested setup to the human reviewer. First call website_get_handoff_state in the same turn and pass its setupVersion. The browser asks the visitor to confirm. It does not approve anything, and nothing you can call does." });
}
