import { Address, Keypair, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { Distribution, DistributionEntry, findEntry } from "./distribution.js";
import { toHex } from "./merkle.js";
import { ClientConfig, getAction } from "./publish.js";
import { InvokeResult, invoke, simulate } from "./rpc.js";

/** Arguments of `claim`, in contract order. */
export function claimArgs(actionId: bigint, entry: DistributionEntry): xdr.ScVal[] {
  return [
    nativeToScVal(actionId, { type: "u64" }),
    new Address(entry.holder).toScVal(),
    nativeToScVal(entry.net, { type: "i128" }),
    nativeToScVal(entry.withholding, { type: "i128" }),
    xdr.ScVal.scvVec(entry.proof.map((p) => nativeToScVal(p, { type: "bytes" }))),
  ];
}

/**
 * Claim `holder`'s entitlement. `submitter` pays the fee and may be the holder or a relayer; the
 * payout goes to the holder either way. First checks that the on-chain root matches the file.
 */
export async function claim(
  cfg: ClientConfig,
  submitter: Keypair,
  distribution: Distribution,
  holder: string,
): Promise<InvokeResult> {
  if (distribution.contractId !== cfg.contractId) {
    throw new Error("distribution belongs to a different contract");
  }
  const entry = findEntry(distribution, holder);
  const action = await getAction(cfg, distribution.actionId);
  if (action.merkleRoot !== toHex(distribution.root)) {
    throw new Error("on-chain merkle root differs from the distribution file");
  }
  return invoke(cfg, submitter, cfg.contractId, "claim", claimArgs(distribution.actionId, entry));
}

export async function isClaimed(
  cfg: ClientConfig,
  actionId: bigint,
  holder: string,
): Promise<boolean> {
  const { value } = await simulate(cfg, cfg.contractId, "is_claimed", [
    nativeToScVal(actionId, { type: "u64" }),
    new Address(holder).toScVal(),
  ]);
  return value === true;
}

/** Return the unclaimed remainder of an expired action to its issuer. */
export async function reclaimExpired(
  cfg: ClientConfig,
  issuer: Keypair,
  actionId: bigint,
): Promise<InvokeResult> {
  return invoke(cfg, issuer, cfg.contractId, "reclaim_expired", [
    nativeToScVal(actionId, { type: "u64" }),
  ]);
}
