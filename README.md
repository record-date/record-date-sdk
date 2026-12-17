# record-date-sdk

TypeScript SDK for dividends, coupons and redemption proceeds on Stellar: snapshot holders at a
record ledger, compute entitlements and withholding, build a Merkle tree, publish the root to the
[distribution contract](https://github.com/record-date/record-date-contracts), and claim.

[![CI](https://github.com/record-date/record-date-sdk/actions/workflows/ci.yml/badge.svg)](https://github.com/record-date/record-date-sdk/actions/workflows/ci.yml)

## Why it matters for Stellar

Tokenized funds, bonds and equities need corporate actions. SEP-41 tokens keep no balance history, so
"who held what at the record date" is assembled off-chain. This SDK turns a holder list into a funded
on-chain action that any holder (or relayer) can claim against, with optional per-jurisdiction
withholding. Bring your own RPC endpoint; no hosted service.

## Install

```sh
# from npm, once the first release is published:
npm install @record-date/sdk
# or from source:
git clone https://github.com/record-date/record-date-sdk
cd record-date-sdk
npm install
npm run build
```

Requires Node 22.12 or later. Pair with
[record-date-contracts](https://github.com/record-date/record-date-contracts) for the on-chain side.

## 5-minute quick start

Given a holder list and balances you already trust (registrar export, indexer, …):

```ts
import { Keypair, Networks } from "@stellar/stellar-sdk";
import {
  createSnapshot,
  computeEntitlements,
  publishDistribution,
  claim,
  serializeDistribution,
} from "@record-date/sdk";

const snapshot = createSnapshot(12_345_678, [
  { address: "G...", balance: 1_000_0000000n, jurisdiction: "US" },
  { address: "G...", balance: 250_0000000n, jurisdiction: "BR" },
]);

const leaves = computeEntitlements(
  snapshot,
  { numerator: 25n, denominator: 1000n }, // 2.5%
  { default: 0, byJurisdiction: { US: 3000 } }, // 30% withholding in the US
);

const cfg = {
  rpcUrl: process.env.STELLAR_RPC_URL!,
  networkPassphrase: Networks.TESTNET,
  contractId: process.env.DISTRIBUTION_CONTRACT_ID!,
};

const issuer = Keypair.fromSecret(process.env.ISSUER_SECRET!);
const { distribution } = await publishDistribution(cfg, {
  issuer,
  token: "C...", // regulated token (recorded for auditors)
  payoutAsset: "C...", // SEP-41 payout asset
  recordLedger: snapshot.recordLedger,
  expiresAt: BigInt(Math.floor(Date.now() / 1000) + 7 * 24 * 3600),
  nonce: 1n,
  leaves,
});

console.log(serializeDistribution(distribution));
await claim(cfg, issuer, distribution, leaves[0]!.holder);
```

### End-to-end coupon on testnet

```sh
# Build the distribution Wasm once (sibling clone of record-date-contracts)
(cd ../record-date-contracts && stellar contract build)

cp .env.example .env   # optional overrides; examples generate throwaway keys
npm run example:coupon
```

`examples/coupon-payment.ts` issues a test SEP-41 bond and dollar asset via Friendbot, snapshots
holders, publishes the Merkle root with funding, and claims for every holder. See also
`examples/dividend-with-withholding.ts`.

## API reference

| Module | Exports | Role |
|---|---|---|
| `holders` | `normalizeHolders`, `isValidHolderAddress` | Validate and sort a provided holder list |
| `snapshot` | `createSnapshot`, `snapshotFromRpc`, `snapshotWithReader` | Freeze balances at a record ledger |
| `withholding` | `withholdingBps`, `computeWithholding` | Basis-point table by jurisdiction |
| `entitlements` | `computeEntitlements`, `totalFunding` | `gross = balance × rate`, net and withholding |
| `merkle` | `deriveActionId`, `leafHash`, `buildMerkleTree`, `verifyProof` | Sorted-pair SHA-256 tree matching the contract |
| `distribution` | `buildDistribution`, `serializeDistribution`, `parseDistribution` | Claim file (root + proofs) |
| `publish` | `publishDistribution`, `getAction` | Fund and register `create_action` |
| `claim` | `claim`, `isClaimed`, `reclaimExpired` | Submit proofs; reclaim after expiry |
| `report` | `withholdingSummary` | Aggregate withholding by jurisdiction |
| `rpc` | `simulate`, `invoke`, `newServer` | Thin Stellar RPC helpers |

### Merkle scheme (must match the contract)

```text
action_id = first 8 bytes, big endian, of sha256(xdr((contract, issuer, nonce)))
leaf      = sha256(xdr((holder: Address, net: i128, withholding: i128, action_id: u64)))
node      = sha256(min(a, b) || max(a, b))
```

`test/vectors.json` is a copy of `vectors/vectors.json` in the contracts repo; both suites assert the
same digests.

## Configuration

The library takes configuration as function arguments. Examples read these env vars (names only in
`.env.example`):

| Variable | Meaning | Default |
|---|---|---|
| `STELLAR_RPC_URL` | Stellar RPC endpoint | `https://soroban-testnet.stellar.org` |
| `STELLAR_NETWORK_PASSPHRASE` | Network passphrase | Testnet |
| `FRIENDBOT_URL` | Friendbot for throwaway keys | `https://friendbot.stellar.org` |
| `STELLAR_ALLOW_HTTP` | Allow plain HTTP RPC (local only) | unset |
| `DISTRIBUTION_CONTRACT_ID` | Deployed distribution contract | deploy from Wasm |
| `DISTRIBUTION_WASM` | Path to built Wasm | sibling contracts release path |

Secrets are never accepted as library arguments beyond a `Keypair` you construct yourself. Examples
generate throwaway keys; do not put production secrets in `.env`.

## Compatibility

| | |
|---|---|
| `@stellar/stellar-sdk` | 17.5.0 (pinned) |
| Node | >= 22.12 |
| Companion contracts | `record-date-contracts` 0.1.x, `soroban-sdk` 30 |
| Networks | testnet and local (Quickstart). Mainnet is refused by the examples |

## Security notes

- Not audited. Do not use with real funds.
- The contract cannot check that your tree is correct; it only pays what the published root promises,
  up to the funded `total`. Audit the claim file before publishing.
- `snapshotFromRpc` reads **current** balances. Run it at the record date, or supply balances from a
  historical source via `createSnapshot` / `snapshotWithReader`.
- Aggregate each holder into a single leaf: the contract allows one claim per holder per action.
- Muxed addresses (`M...` / `W...`) are not supported.

See [SECURITY.md](SECURITY.md).

## Contributing and license

See [CONTRIBUTING.md](CONTRIBUTING.md). Starter Wave backlog: [docs/wave-issues.md](docs/wave-issues.md).
Licensed under [Apache-2.0](LICENSE).

## Documentation

Concepts with worked numbers, guides per reader type and references are in the
[Record Date docs](https://github.com/record-date/record-date-contracts/tree/main/docs), kept with the
contracts. This repository's backlog is [docs/wave-issues.md](docs/wave-issues.md).

## Maintainer

Maintained by [@record-date](https://github.com/record-date) on GitHub. Open an issue or a pull
request in this repository.

## Contributors

<a href="https://github.com/record-date/record-date-sdk/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=record-date/record-date-sdk" alt="Contributors" />
</a>
