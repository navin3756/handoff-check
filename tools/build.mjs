// Fills in the two sites' addresses, copies shared files and builds both agent networks.
//   node tools/build.mjs --check https://a.example --partner https://b.example --skill <agentify-website folder>
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const option = (name) => process.argv[process.argv.indexOf(`--${name}`) + 1];
const [checkUrl, partnerUrl, skill] = ["check", "partner", "skill"].map((name) => (process.argv.includes(`--${name}`) ? option(name).replace(/\/$/, "") : ""));
if (!checkUrl || !partnerUrl || !skill) throw new Error("Give --check, --partner and --skill.");

const SITES = {
  check: { url: checkUrl, network: "handoff_check", front: "handoff_lead", brand: "ChartTransfer", primary: "#17233b", peers: [new URL(partnerUrl).origin],
    description: "I check whether your Bulk Data client would lose records from another health plan without telling you.",
    tools: ["get_handoff_state", "compare_versions", "find_safe_settings", "challenge_plan", "set_partner_version", "set_client_settings", "run_handoff_test", "submit_for_review"] },
  partner: { url: partnerUrl, network: "harborstone_exchange_desk", front: "harborstone_exchange_desk", brand: "Harborstone exchange desk", primary: "#155e56", peers: [],
    description: "I tell other health plans which Bulk Data version Harborstone runs and what its exports expect.", tools: ["get_exchange_profile"] },
};

for (const [folder, site] of Object.entries(SITES)) {
  const out = path.join(root, folder);
  const source = readFileSync(path.join(out, `${site.network}.hocon.tmpl`), "utf8").replaceAll("{{PARTNER_URL}}", partnerUrl);
  writeFileSync(path.join(out, `${site.network}.hocon`), source);
  const queries = JSON.parse(/"sample_queries": (\[[\s\S]*?\])/.exec(source)[1]);
  const manifest = {
    brand: site.brand,
    networks: [{ name: site.network, front_man: site.front, hocon: `./${site.network}.network.json`, description: site.description, tags: ["healthcare", "fhir", "interoperability"], sample_queries: queries }],
    llm_router: { base_url: `${site.url}/api/v1`, publisher_funded: true, mock: false, byok_router: "https://api.otari.ai/api/v1" },
    allowed_peers: site.peers,
    peer_policy: { mode: "closed", deny_origins: [], note: site.peers.length ? "Calls only the partner sites in allowed_peers, after the visitor agrees, plus page-local actions." : "Local agents and page-local actions only." },
    agent_mcp: { protocol: "nsdeploy-agent-mcp/v1", network: site.network, front_man: site.front, available: false, reason: "This is a static bundle; a public MCP facade requires an application host." },
    theme: { primary: site.primary },
    linking: { protocol: "nsdeploy-link/v1", exports: [{ network: site.network, front_man: site.front, aliases: [...new Set([site.network, site.front])], url: site.network }], imports: [], link_updates: { mode: "browser-local" } },
    deployment: { mode: "static", self_contained_runtime: true, browser_mock: false, direct_byok: true, direct_mcp_requires_cors: true, public_mcp_facade: false },
    actions: { version: 1, module: "./site-actions.js", bridge: "./bridge/action-bridge.html", agentTools: site.tools },
  };
  writeFileSync(path.join(out, "agent-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(path.join(out, "links.json"), `${JSON.stringify({ version: 1, networks: { [site.network]: {} } }, null, 2)}\n`);
  if (existsSync(path.join(out, "runtime"))) rmSync(path.join(out, "runtime"), { recursive: true });
  cpSync(path.join(skill, "runtime"), path.join(out, "runtime"), { recursive: true });
  mkdirSync(path.join(out, "api/v1/chat"), { recursive: true });
  cpSync(path.join(root, "shared/scripted-guide.mjs"), path.join(out, "api/v1/chat/completions.mjs"));
  const cors = { key: "Access-Control-Allow-Origin", value: "*" };
  writeFileSync(path.join(out, "vercel.json"), `${JSON.stringify({ headers: [
    ...["agent-manifest.json", `${site.network}.network.json`, "links.json", "agent-mcp.json", ".well-known/(.*)", ...(folder === "partner" ? ["fhir/metadata.json"] : [])].map((file) => ({ source: `/${file}`, headers: [cors] })),
    { source: "/runtime/sandbox-worker.js", headers: [{ key: "Content-Security-Policy", value: "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'" }] },
    { source: "/(.*)", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }] },
  ] }, null, 2)}\n`);
  if (folder === "partner") {
    cpSync(path.join(root, "check/fonts"), path.join(out, "fonts"), { recursive: true });
    writeFileSync(path.join(out, "styles.css"), `${readFileSync(path.join(root, "check/styles.css"), "utf8").replaceAll("#17233b", "#155e56").replace("--ink: #155e56", "--ink: #12302d")}\n.work section > * + * { margin-top: 12px; }\n#version { font-size: 1.7rem; }\nmain { padding-top: 28px; }\n`);
  }
  process.stdout.write(execFileSync("node", [path.join(skill, "scripts/build_network.mjs"), path.join(out, `${site.network}.hocon`), "--manifest", path.join(out, "agent-manifest.json")], { encoding: "utf8" }));
}
