# Preflight

Check a proposed email before a rep, sequence or agent acts.<br>
ZoomInfo tells you what changed. Preflight decides who should act.<br>
Try a fictional batch, revoke an approval and race two senders. Nothing gets sent.

## Install locally

Use Node.js 24 LTS with built-in SQLite. Open a terminal in this folder. No dependencies for sample mode.
For Claude Code, run these two lines from the project where you want the local registration.

```sh
node check.mjs && node test.mjs
claude mcp add --transport stdio preflight -- node "$PWD/server.mjs"
```

For any MCP client with local standard input/output support, run these two lines instead.
Paste the second line's output into the client's local configuration, merging existing servers.
Keep the generated machine path private. Restart the client and enable Preflight.

```sh
node check.mjs && node test.mjs
node -e 'console.log(JSON.stringify({mcpServers:{preflight:{command:process.execPath,args:[require("node:path").resolve("server.mjs")]}}},null,2))'
```

Remote-only clients need an authenticated gateway. This package has no public listener.
For CI, use `node check.mjs && node test.mjs` with no credentials. Both use only invented inputs.

## Try a revocation

Ask your client to start a replay. Pass its returned `replay_id` alongside this contact list to `clearance_check`.

```json
{"contacts":[{"domain":"kitebay.example","role":"VP Finance","channel":"email"}]}
```

Keep the returned `results[0].approval_id`. Call `use_approval` with it. Apply `replay_agreement` to that replay and retry the **same ID**.
Expect `approved: false`, `status: expired` and a handoff to the Lumenfold account manager.
Use `why` with the same domain, role and replay ID for the agreement alone. Omit the replay ID for the separately supplied current parent.
Repeat with `reedvale.example` as a control. Its approval stands.

## Tool reference

| Name | Input | Result |
| --- | --- | --- |
| clearance_check | contacts, optional replay_id | Ordered results for 1 to 50 sample drafts. Only clear results get approval IDs. Unknown drafts return no decision. |
| use_approval | approval_id | Recomputes against current local evidence. Inspect approved, status, issued_version and evidence_version. A clear decision alone cannot revive an expired ID. |
| why | domain, role, optional replay_id | Winner, ordered chain, sources, dates, route, suggested handoff and any locally accepted review for this evidence version. |
| start_replay | {} | New isolated replay before the fictional agreement. |
| replay_agreement | replay_id | Applies the agreement irreversibly within that replay. |
| reserve_recipient | requester set to rep or agent | One separate Reedvale Director of Finance slot for 60 seconds. Returns granted, holder and retry_at. |
| live_parent_check | domain | Optional, only when configured below. Reads one live hierarchy and returns hold or reroute. No approval. |

Each contact needs domain, role and channel (email, linkedin or call). Only exact sample drafts exist. All included drafts use email.
The server returns text and structured results. Treat errors, missing data and unknown IDs as no permission.
The local review function is available only to a trusted embedding application via `openStore().call('accept_review', args, true)`.
See test.mjs for the evidence version, question and reviewer. Clients cannot approve their own edits through MCP.

## Connect your own ZoomInfo account

The six sample tools stay offline. For a **live parent check**, Preflight acts as a second MCP client.
It calls ZoomInfo's Enrich Companies through an optional, independently installed `mcp-remote` stdio bridge.
An existing ZoomInfo connection in another client does not share its login with Preflight.
Check the [provider setup](https://gtm.ai/docs) and [tool costs](https://gtm.ai/docs/mcp/tools) before starting.
This adapter is tested against a simulated exchange only. Your plan must expose the required tool and domain fields.

1. Have your administrator approve and pin the bridge on your PATH. Confirm the provider endpoint in zoom.mjs with your administrator. Use your own operating system account.
2. Run `node zoom.mjs` in a terminal. The bridge opens ZoomInfo's sign-in flow on first use. Use your own OAuth login. The command requests the enrichment schema only. Never put credentials in this project.
3. Check that `enrich_companies` accepts a domain string or array as its only required argument. Match the argument and response paths below to the actual schema. If no output schema is supplied, verify paths using a permitted test lookup in your own client. Do not commit a response. If the tool needs other arguments, or lacks a parent domain, leave the adapter off until mapped.
4. Store the following **illustrative** JSON in a private file outside the checkout. Replace the examples with an approved test domain and your own parent-to-owner mapping. Keep credentials out of this file. The paths are relative to structured content or the first JSON text result. Use an empty rows path for a top-level array.

```json
{
  "allowed": ["kitebay.example"],
  "domainArgument": "domains",
  "rows": "data",
  "domainField": "domain",
  "parentField": "parent.domain",
  "parents": {"lumenfold.example": {"status": "customer", "owner": "Account lead"}}
}
```

5. Set `PREFLIGHT_PARENT_CONFIG` in the local MCP server's environment to the full private file path. Restart. Require confirmation per call. Ask for `live_parent_check` with the approved domain. A lookup can consume credits. Confirm the returned parent with the account owner before acting. Unset the variable and restart to disable.
6. Only an exact single-company match with a distinct parent is accepted. A customer parent reroutes, a competitor or unmapped parent holds. Missing fields and ambiguous matches return errors. No live results enter sample approvals. This narrow check cannot authorize outreach.

## Policy and configuration

Edit `rules()` in sample.js for enabled flags and parameters. Keep the synthetic batch for regression tests.
The first match wins in the order below. All matches remain in the evidence chain. Dates use inclusive UTC day windows relative to the sample date. Recheck after a hold.

| Priority | Rules in order |
| --- | --- |
| Hold | I6 do not contact (always enforced), I7 competitor, I1 customer, Z2 layoff within 30 days or WARN filing within 60, Z1 competitor acquisition or parent |
| Reroute | I9 meeting within 7 days, I2 open deal, I3 owned account, I8 partner, Z1 customer family, W1 former customer employee, W2 overlapping employment |
| Hold for review | I4 account touch within 14 days, I5 decline within 90, Z6 headcount outside 200 to 5,000 or industry missing “software”, Z7 zero roles, E1 adverse news within 7 or breach or non-reliance notice within 30 |
| Escalate | Z5 Analytics topic score of at least 70 goes to an account executive |
| Clear with context | G1 federal award within 30 days, W3 common investor, Z3 new leader in function within 90 days, Z4 funding within 90, Z8 hiring in function within 60 |

Z1 considers dated acquisitions within 365 days and current hierarchy separately. Z2 can hold through 30 days after a WARN effective date.
No match clears a known sample draft. Missing data can hide a match. This is a demonstration policy.
`engine.compare(Sample.build())` drops Z, W, G and resolved public records on the off side. Independent news stays.
The designed batch stops 14 of 50 off and 31 on. The difference is a scenario test, never a forecast.

Set `PREFLIGHT_DB` to a private SQLite file shared by local processes, or `:memory:` for one transient process. Default is preflight.sqlite beside the server.
Approvals bind the sample draft, rules, date, account, related calendar, touches, exclusions and fired evidence. They can be retried. There is no automatic time limit on approvals.
The separate reservation uses a transaction and expires by time. It does not gate batch approvals.
A deployment needs verified identities, shared atomic reservations, enforced sender checks, human review, source freshness limits and a durable audit log. See [SECURITY.md](SECURITY.md).

## About the builder

I'm Michael Cabacungan at Vayu, and I built Preflight because my own team's reps and agents kept stepping on each other. I've used ZoomInfo at Unifi Labs, Codo AI, Broadlume, Slate AI and now Vayu. I was a champion and power user each time and kept advocating for ZoomInfo even when it wasn't cool and Clay was the default.

## How it was built

I built Preflight and the demo this week, Dec 12 to 13, 2026. Claude Code orchestrated Claude Opus 5.5 workers. Codex ran GPT-6.3 Astra as both builder and judge.

**Codex**

By 6:07 a.m. Pacific on Dec 13, 28 of 30 runs had finished successfully. The 2 failed runs reported no usage. The completed runs used 58,260,499 tokens in total. That includes 57,715,094 input tokens (55,302,016 cached) and 545,405 output tokens. Later work falls outside this count.

**Claude workers**

The 14 workers used 429,769,184 input tokens and 1,969,026 output tokens across 981 calls. Input includes 422,767,759 tokens read from cache, 6,999,363 written to cache and 2,062 other tokens. The count includes each message ID once and excludes the orchestration session.

**Code**

The demo totaled 5,763 lines. The app accounted for 2,295, the MCP server and local bridge for 265 and the film pipeline for 3,203. That includes comments, blank lines and film checks. It excludes separate test files, data, earlier versions and this public sample. The contest files were still untracked, with 0 commits at the time of the count.

**Tests and checks**

We reran 3 offline test suites. Python and JavaScript agreed on 2,500 decisions across 25 configurations. The MCP test covered 50 drafts, including retries and expired approvals. We counted 183 written checks across the test suites, including the browser and film checks. Each counts once, even if it runs in a loop or never runs.

<details><summary>Build sources and counting methods</summary>
<div class="inside small">
<dl>
<dt>Dates and models · BUILD_STATS.json</dt><dd><code>codex.first_start</code>, <code>codex.last_end</code>, <code>harness.orchestration</code>, <code>harness.builder_and_reviewer</code></dd>
<dt>Codex · BUILD_STATS.json</dt><dd><code>codex.runs</code>, <code>codex.status.DONE</code>, <code>codex.missing_usage.FAILED</code>, <code>codex.metered</code>, <code>codex.input_plus_output</code>, <code>codex.input_tokens</code>, <code>codex.cached_input_tokens</code>, <code>codex.output_tokens</code></dd>
<dt>Claude workers · CLAUDE_WORKER_TOTALS.json</dt><dd><code>agents</code>, <code>messages</code>, <code>total_input_all</code>, <code>cache_read</code>, <code>cache_create</code>, <code>input</code>, <code>output</code>, <code>note</code></dd>
<dt>Code · BUILD_STATS.json</dt><dd><code>code.total</code>, <code>code.app.lines</code>, <code>code.mcp_and_local_bridge.lines</code>, <code>code.film.lines</code>, <code>code.method</code>, <code>git.contest_including_scripts.commits</code>, <code>git.tracked_files</code></dd>
<dt>Tests and checks · BUILD_STATS.json</dt><dd><code>offline.suites_rerun</code>, <code>offline.decisions</code>, <code>offline.configurations</code>, <code>offline.mcp_drafts</code>, <code>checks.sites_total</code>, <code>checks.static_assertion_sites</code>, <code>checks.method</code></dd>
</dl>
<p>HOW_IT_WAS_BUILT.md describes the build window, what the line count includes and what the tests showed.</p>
</div>
</details>

## License

[Business Source License 1.1](LICENSE). The change license is Apache-2.0 on 2030-12-13.

Built for ZoomInfo's GTM.AI Build Contest. Thank you to Henry Schuck and the ZoomInfo team for the push to build it.
