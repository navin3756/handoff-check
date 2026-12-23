# Handoff Check

An open agentic website that finds where a plan-to-plan health data export loses records without an error.

When someone changes health plans, the old plan sends their records to the new one over HL7's FHIR Bulk Data API. Versions of that API disagree on four things: how an export starts, where failures are listed, whether Provenance is sent, and which token may download files. Two of the four break with no error at all.

## The agents

| Agent | Job |
| --- | --- |
| `handoff_lead` | Talks to the visitor, tests the setup, finds the smallest fix |
| `doubt_desk` | Makes the best honest case against signing off |
| `harborstone_exchange_desk` | The old plan's own agent, on its own site. Asked only after a consent card |

No agent can approve a setup. Only the Reviewer's buttons can, and a change to the setup cancels the review.

## For other builders

- `check/js/bulk-rules.js`: the rules of 1.0.0, 3.0.0 and 4.0.0 as plain functions, with no dependencies.
- `tools/check-bulk.mjs`: checks a CapabilityStatement or manifest on your machine and exits with 1 on a break, for CI.
- Any agentic site can call `handoff_check` for two shared reads, `compare_versions` and `find_safe_settings`.

## Run it

```shell
git clone https://github.com/cognizant-ai-labs/agentic-web ../agentic-web
node tools/build.mjs --check http://127.0.0.1:8080 --partner http://localhost:8081 --skill ../agentic-web/skills/agentify-website
node tools/serve.mjs
node --test "tests/*.test.mjs"
```

To publish, build with the two https addresses, then deploy `check/` and `partner/` as separate sites. `api/v1/chat/completions.mjs` is the scripted guide that answers visitors who have no key. It is code, not a model.

## Limits

- The rules come from HL7's source at tags v1.0.0, 3.0.0 and 4.0.0. Version 2.0.0 isn't modeled.
- Where 1.0.0 is silent (POST, `includeAssociatedData`), the sample server refuses the request. A real one may not.
- The test covers four rules on made-up records, not mapping, consent, member matching or load. It isn't compliance advice.
- With a visitor's own key, their messages and the setup on the page go to the AI provider they choose.

Harborstone Health Plan is fictional. Not affiliated with HL7 or CMS. MIT license.
