import { App } from "./js/app.js";

export const DESCRIPTION = "Read which Bulk Data version Harborstone runs, its rules for kick-off, failures, Provenance and tokens, and the link to its CapabilityStatement. Call it before you answer anything about Harborstone's exports.";

export function registerActions(actions) {
  actions.register({ name: "get_exchange_profile", description: DESCRIPTION, effect: "read", inputSchema: { type: "object", properties: {}, additionalProperties: false }, execute: () => App.page.getProfile() });
}
