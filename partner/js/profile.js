// Harborstone Health Plan is fictional. This is what its data exchange team publishes.
export const PROFILE = {
  plan: "Harborstone Health Plan",
  fictional: true,
  bulkDataVersion: "4.0.0",
  standard: "HL7 FHIR Bulk Data Access, STU 4",
  capabilityStatement: new URL("../fhir/metadata.json", import.meta.url).href,
  rules: [
    "Kick-off is POST only, and a GET gets 405.",
    "Failures are listed in the manifest's \"outcome\" array, not \"error\".",
    "Provenance is sent only when the request asks for it.",
    "Status and file requests need a token with the kick-off token's exact scopes, or they get 403.",
  ],
  testing: "Test exports run weekdays with made-up members only.",
};
