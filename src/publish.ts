import { Address, Keypair, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { Distribution, buildDistribution } from "./distribution.js";
import { Leaf, toHex } from "./merkle.js";
import { RpcConfig, invoke, simulate } from "./rpc.js";

export interface ClientConfig extends RpcConfig {
  /** Deployed distribution contract (`C...`). */
  contractId: string;
}

export interface PublishParams {
  issuer: Keypair;
  /** Token whose holders are entitled (recorded on-chain for auditors). */
  token: string;
  /** SEP-41 token contract the payout is made in. */
  payoutAsset: string;
  recordLedger: number;
  /** Unix time in seconds after which claims stop. */
  expiresAt: bigint;
  /** Any number this issuer has not used before on this contract. */
  nonce: bigint;
  leaves: readonly Leaf[];
}

export interface PublishResult {
  distribution: Distribution;
  hash: string;
}

/** Arguments of `create_action`, in contract order. */
export function createActionArgs(p: PublishParams, distribution: Distribution): xdr.ScVal[] {
  return [
    new Address(p.issuer.publicKey()).toScVal(),
    new Address(p.token).toScVal(),
    new Address(p.payoutAsset).toScVal(),
    nativeToScVal(p.recordLedger, { type: "u32" }),
    nativeToScVal(distribution.root, { type: "bytes" }),
    nativeToScVal(distribution.total, { type: "i128" }),
    nativeToScVal(p.expiresAt, { type: "u64" }),
    nativeToScVal(p.nonce, { type: "u64" }),
  ];
}

/**
 * Build the tree, then fund and register the action in one transaction.
 *
 * Save the returned distribution (`serializeDistribution`): holders need it to claim. It can be
 * rebuilt from the same contract, issuer, nonce and leaves in the same order.
 */
export async function publishDistribution(
  cfg: ClientConfig,
  p: PublishParams,
): Promise<PublishResult> {
  const distribution = buildDistribution(cfg.contractId, p.issuer.publicKey(), p.nonce, p.leaves);
  const { value, hash } = await invoke(
    cfg,
    p.issuer,
    cfg.contractId,
    "create_action",
    createActionArgs(p, distribution),
  );
  if (value !== distribution.actionId) {
    throw new Error(
      `contract returned action id ${String(value)}, expected ${distribution.actionId}`,
    );
  }
  return { distribution, hash };
}

export interface Action {
  issuer: string;
  token: string;
  payoutAsset: string;
  recordLedger: number;
  /** Hex. */
  merkleRoot: string;
  total: bigint;
  expiresAt: bigint;
  claimedNet: bigint;
  withheld: bigint;
  reclaimed: boolean;
}

export async function getAction(cfg: ClientConfig, actionId: bigint): Promise<Action> {
  const { value } = await simulate(cfg, cfg.contractId, "get_action", [
    nativeToScVal(actionId, { type: "u64" }),
  ]);
  const a = value as Record<string, unknown>;
  return {
    issuer: a.issuer as string,
    token: a.token as string,
    payoutAsset: a.payout_asset as string,
    recordLedger: a.record_ledger as number,
    merkleRoot: toHex(a.merkle_root as Uint8Array),
    total: a.total as bigint,
    expiresAt: a.expires_at as bigint,
    claimedNet: a.claimed_net as bigint,
    withheld: a.withheld as bigint,
    reclaimed: a.reclaimed as boolean,
  };
}
