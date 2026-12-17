# Wave issues

The starter backlog for this repository. Each section is written to be finished and verified within
one Wave. `scripts/create-issues.sh` turns the sections into GitHub issues.

Test command for every issue unless stated otherwise:
`npm run typecheck && npm run lint && npm run format:check && npm test && npm run build`

```sh
scripts/create-issues.sh --dry-run
scripts/create-issues.sh --repo record-date/record-date-sdk
```

## 1. feat(holders): discover holders from transfer events across a ledger range (High, 200)

**Context.** Snapshots need a provided holder list today. Issuers want discovery from chain data so
they do not maintain a separate registrar export.

**Scope.** Add `discoverHolders(cfg, tokenId, { fromLedger, toLedger })` that pages RPC `getEvents`
(or an injected event reader) for SEP-41 transfer events, aggregates the unique addresses that
received tokens, and returns a `ListedHolder[]` ready for `snapshotFromRpc`.

**Hints.** Keep RPC behind an interface so unit tests use fixtures. Document RPC event retention
limits and that balances still need a state read. Handle mint and burn events, including the unified
events of CAP-0067 for classic assets.

**Acceptance criteria.**
- Unit tests with fixture events cover pagination, mint, burn and repeated transfers.
- The README documents the function and the retention caveat.
- A CHANGELOG entry is added.

**Tech stack.** TypeScript, @stellar/stellar-sdk, vitest.

## 2. feat(report): export a withholding CSV by jurisdiction (Medium, 150)

**Context.** `withholdingSummary` aggregates in memory; auditors want a file they can hand to tax
operations.

**Scope.** `exportWithholdingCsv(entitlements): string` with columns
`jurisdiction,holders,gross,withheld,net` (decimal strings), plus an example that writes the file
after `computeEntitlements`.

**Hints.** Reuse `withholdingSummary`. Keep amounts as integer strings in the payout asset's
smallest unit and document decimals separately.

**Acceptance criteria.**
- A snapshot test of the CSV output.
- The README documents the columns.

**Tech stack.** TypeScript, vitest.

## 3. feat(snapshot): add a historical balance reader for a fixed record ledger (Medium, 150)

**Context.** `snapshotFromRpc` reads current state. After the record date, transfers move balances,
so the snapshot must come from a historical source.

**Scope.** A `BalanceReader` adapter interface for a Galexie/data-lake export or an indexer API the
caller configures, plus one example adapter that reads a local JSON export, used through
`snapshotWithReader`.

**Hints.** Do not hardcode a hosted endpoint. Inject the reader.

**Acceptance criteria.**
- Tests cover rejection of a reader answering for the wrong ledger and a successful fixed-ledger
  read.
- The README explains current-state versus historical reads.

**Tech stack.** TypeScript, vitest.

## 4. feat(claim): add a relayer batch claim helper (Medium, 150)

**Context.** Issuers often pay the fee and claim for every holder.

**Scope.** `claimAll(cfg, submitter, distribution, { concurrency, skipClaimed })` that walks the
entries, skips already-claimed holders and returns per-holder results without aborting the batch on
one failure.

**Hints.** Reuse `claim` and `isClaimed`. Bound concurrency. Document fee implications.

**Acceptance criteria.**
- Unit tests with a fake `invoke` cover success, skipped and failed holders.
- The README documents the helper.

**Tech stack.** TypeScript, vitest.

## 5. test(vectors): check shared Merkle vectors against the contracts repo (Trivial, 100)

**Context.** `test/vectors.json` must stay identical to `vectors/vectors.json` in
record-date-contracts.

**Scope.** A script `scripts/sync-vectors.mjs` with an npm script `sync-vectors` that copies the file
from a path argument, and `--check` that fails with a clear message when the two differ.

**Hints.** Do not fetch over the network in unit tests; keep the checked-in copy.

**Acceptance criteria.**
- `npm run sync-vectors -- --check <path>` fails on a drifted copy and passes on an identical one.
- CONTRIBUTING mentions the command.

**Tech stack.** Node.js, TypeScript.

## 6. docs(examples): document a local Quickstart run for the coupon example (Trivial, 100)

**Context.** The README focuses on public testnet. Contributors without access to Friendbot can use
a local network.

**Scope.** A README subsection: run `stellar/quickstart` in local mode, set `STELLAR_RPC_URL`,
`FRIENDBOT_URL`, `STELLAR_ALLOW_HTTP=true` and `STELLAR_NETWORK_PASSPHRASE`, then `npm run
example:coupon`.

**Acceptance criteria.**
- The commands are copy-pasteable and were run by the author (state the result in the PR).
- The text says mainnet is refused by the examples.

**Tech stack.** Markdown, Docker, Stellar Quickstart.

**Test command.** `npm run example:coupon` against a local Quickstart network.

## 7. feat(cli): add a command that builds a claim file from a CSV (Medium, 150)

**Context.** Registrar exports are usually CSV. A small command would let an operator produce the
claim file without writing TypeScript.

**Scope.** `npx record-date build-claims holders.csv --rate 25/1000 --withholding withholding.json
--record-ledger N --issuer G... --nonce N --contract C...` writing the serialized distribution to a
file, using only existing library functions.

**Hints.** Add a `bin` entry and keep argument parsing dependency-free (`node:util` `parseArgs`).
Reject malformed rows with a line number.

**Acceptance criteria.**
- Tests cover a valid CSV, a malformed row and a duplicate holder.
- The README documents the command.

**Tech stack.** TypeScript, Node.js, vitest.
