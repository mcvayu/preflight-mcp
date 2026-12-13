# Security and data boundaries

This is a local demonstration. Never connect it directly to a sender. It has no network listener, login checks, tenant isolation or final dispatch step.
A client can skip the check. A valid sample ID is reusable, and a role is not a unique recipient. Do not treat sample clearance as consent.

Use fictional inputs only in sample mode. The client sees the request, evidence and result. Its own retention policies apply.
SQLite stores replay state, approval IDs, domain, role, channel, evidence fingerprints, review text and reservation state until you manage retention.
Limit filesystem access. Keep database files, sidecars, configuration, logs, OAuth stores and client settings outside version control.
Do not put sensitive notes in review text.

The optional bridge sends an allowed domain to ZoomInfo for enrichment. The bridge handles OAuth and receives the provider response.
Preflight reads it in memory and returns only the mapped context and decision to your client. The local approval store never saves this result.
Review bridge provenance, storage, logs and access with your administrator. Use least privilege, individual sign-in and per-call confirmation.
Disable the adapter if data rights, account matching or provider availability are uncertain.

Before production, require trusted sender identity, recipient-level consent and suppression, a fresh source check and human approval at the sending boundary.
Reject errors, stale inputs, missing evidence, replays and bypasses. Bind a single use to exact content, channel, destination and policy.
Coordinate reservation and dispatch atomically. Record decisions, exceptions and approver identities under a defined retention policy. Never override do-not-contact.

Report issues privately through the repository owner's security reporting channel. Include a minimal fictional reproduction only. Never publish account details or access material.
