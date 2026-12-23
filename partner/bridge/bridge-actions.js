// The one read other sites may use. It returns only what the public page shows.
import { PROFILE } from "../js/profile.js";

export function registerActions(actions) {
  actions.register({ name: "get_exchange_profile", description: "Read which Bulk Data version Harborstone runs, its rules for kick-off, failures, Provenance and tokens, and the link to its CapabilityStatement. Call it before you answer anything about Harborstone's exports.", effect: "read", availability: "bridge", callerOrigins: ["*"], inputSchema: { type: "object", properties: {}, additionalProperties: false }, execute: () => ({ ...PROFILE, rules: [...PROFILE.rules] }) });
}
