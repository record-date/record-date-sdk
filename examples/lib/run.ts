/**
 * The full corporate action: issue a security and a payout asset, snapshot holders, compute
 * entitlements, publish the Merkle root with its funding, and claim for every holder.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
import {
  claim,
  computeEntitlements,
  getAction,
  publishDistribution,
  serializeDistribution,
  snapshotFromRpc,
  totalFunding,
  withholdingSummary,
  type RateSpec,
  type WithholdingTable,
} from "../../src/index.js";
import { distributionClient, formatAmount, fund, issueAsset, loadEnv } from "./testnet.js";

export interface Scenario {
  name: string;
  securityCode: string;
  payoutCode: string;
  /** Holdings in stroops of the security. */
  holders: { balance: bigint; jurisdiction: string }[];
  rate: RateSpec;
  withholding?: WithholdingTable;
}

export async function runScenario(s: Scenario): Promise<void> {
  const env = loadEnv();
  const issuer = Keypair.random();
  const holders = s.holders.map((h) => ({ ...h, key: Keypair.random() }));

  console.log(`[${s.name}] funding ${holders.length + 1} throwaway accounts`);
  await fund(env, issuer, ...holders.map((h) => h.key));

  console.log("issuing the security and payout assets");
  const token = await issueAsset(
    env,
    issuer,
    s.securityCode,
    holders.map((h) => ({ account: h.key, stroops: h.balance })),
  );
  // Holders need a trustline to the payout asset before a claim can pay them. The issuer of a
  // classic asset has an unlimited balance of it, so it can fund the action directly.
  const payoutAsset = await issueAsset(
    env,
    issuer,
    s.payoutCode,
    holders.map((h) => ({ account: h.key, stroops: 0n })),
  );
  const cfg = await distributionClient(env, issuer);
  console.log(`distribution contract: ${cfg.contractId}`);

  const snapshot = await snapshotFromRpc(
    cfg,
    token,
    holders.map((h) => ({ address: h.key.publicKey(), jurisdiction: h.jurisdiction })),
  );
  const entitlements = computeEntitlements(snapshot, s.rate, s.withholding);
  console.log(
    `record ledger ${snapshot.recordLedger}, funding ${formatAmount(totalFunding(entitlements))}`,
  );
  for (const row of withholdingSummary(entitlements)) {
    console.log(
      `  ${row.jurisdiction}: gross ${formatAmount(row.gross)}, withheld ${formatAmount(row.withheld)}`,
    );
  }

  const { distribution, hash } = await publishDistribution(cfg, {
    issuer,
    token,
    payoutAsset,
    recordLedger: snapshot.recordLedger,
    expiresAt: BigInt(Math.floor(Date.now() / 1000) + 7 * 24 * 3600),
    nonce: BigInt(Date.now()),
    leaves: entitlements,
  });
  mkdirSync("dist/examples", { recursive: true });
  const file = `dist/examples/${s.name}.json`;
  writeFileSync(file, serializeDistribution(distribution));
  console.log(`published action ${distribution.actionId} (tx ${hash}); claim file: ${file}`);

  for (const entry of distribution.entries) {
    // The issuer acts as relayer here; a holder could submit their own claim instead.
    const result = await claim(cfg, issuer, distribution, entry.holder);
    console.log(`claimed ${formatAmount(entry.net)} for ${entry.holder} (tx ${result.hash})`);
  }

  const action = await getAction(cfg, distribution.actionId);
  console.log(
    `done: paid ${formatAmount(action.claimedNet)}, withheld ${formatAmount(action.withheld)} of ${formatAmount(action.total)}`,
  );
  if (action.claimedNet + action.withheld !== action.total) {
    throw new Error("action is not fully paid");
  }
}
