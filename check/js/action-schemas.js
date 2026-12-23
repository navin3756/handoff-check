// Input shapes shared by the page's actions and the bridge, so both accept the same calls.
import { AREAS, SETTINGS, VERSIONS } from "./bulk-rules.js";

const settings = Object.fromEntries(AREAS.map((area) => [area, {
  type: "string", enum: Object.keys(SETTINGS[area].options),
  description: `${SETTINGS[area].label}: ${Object.entries(SETTINGS[area].options).map(([value, words]) => `${value} = ${words}`).join("; ")}.`,
}]));
const object = (properties, required = []) => ({ type: "object", additionalProperties: false, properties, ...(required.length ? { required } : {}) });

export const SCHEMAS = {
  none: object({}),
  client: object(settings),
  compare: object({
    versions: { type: "array", items: { type: "string", enum: VERSIONS }, minItems: 1, maxItems: 3, description: "Versions to check. Leave out for all three." },
    settings: object(settings),
  }),
  partner: object({
    version: { type: "string", enum: VERSIONS, description: "The version the old plan runs." },
    source: { type: "string", maxLength: 80, description: "Who said so, such as \"Harborstone's assistant\"." },
  }, ["version"]),
  submit: object({ expectedVersion: { type: "integer", minimum: 1, description: "setupVersion from website_get_handoff_state in this turn." } }, ["expectedVersion"]),
};
