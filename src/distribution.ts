import { totalFunding } from "./entitlements.js";
import {
  Leaf,
  buildMerkleTree,
  deriveActionId,
  fromHex,
  leafHash,
  toHex,
  verifyProof,
} from "./merkle.js";

export interface DistributionEntry extends Leaf {
  proof: Uint8Array[];
}

/**
 * Everything a holder or relayer needs to claim. The issuer publishes it (see
 * `serializeDistribution`); the chain stores only the root.
 */
export interface Distribution {
  contractId: string;
  issuer: string;
  nonce: bigint;
  actionId: bigint;
  root: Uint8Array;
  /** Amount `create_action` moves into the contract. */
  total: bigint;
  entries: DistributionEntry[];
}

export function buildDistribution(
  contractId: string,
  issuer: string,
  nonce: bigint,
  leaves: readonly Leaf[],
): Distribution {
  const holders = new Set(leaves.map((l) => l.holder));
  if (holders.size !== leaves.length) {
    throw new Error("duplicate holder: the contract pays each holder once per action");
  }
  if (leaves.some((l) => l.net + l.withholding <= 0n)) {
    throw new Error("every leaf must pay a positive amount");
  }
  const actionId = deriveActionId(contractId, issuer, nonce);
  const tree = buildMerkleTree(leaves, actionId);
  return {
    contractId,
    issuer,
    nonce,
    actionId,
    root: tree.root,
    total: totalFunding(leaves),
    entries: leaves.map((l, i) => ({
      holder: l.holder,
      net: l.net,
      withholding: l.withholding,
      proof: tree.proofs[i]!,
    })),
  };
}

export function findEntry(distribution: Distribution, holder: string): DistributionEntry {
  const entry = distribution.entries.find((e) => e.holder === holder);
  if (!entry) throw new Error(`no entitlement for ${holder}`);
  return entry;
}

/** JSON form of a distribution. Amounts and ids are decimal strings; hashes are hex. */
export function serializeDistribution(d: Distribution): string {
  return JSON.stringify(
    {
      version: 1,
      contractId: d.contractId,
      issuer: d.issuer,
      nonce: d.nonce.toString(),
      actionId: d.actionId.toString(),
      root: toHex(d.root),
      total: d.total.toString(),
      entries: d.entries.map((e) => ({
        holder: e.holder,
        net: e.net.toString(),
        withholding: e.withholding.toString(),
        proof: e.proof.map(toHex),
      })),
    },
    null,
    2,
  );
}

function str(value: unknown, field: string): string {
  if (typeof value !== "string") throw new Error(`distribution file: ${field} must be a string`);
  return value;
}

function int(value: unknown, field: string): bigint {
  const s = str(value, field);
  if (!/^\d+$/.test(s)) throw new Error(`distribution file: ${field} must be a decimal integer`);
  return BigInt(s);
}

/**
 * Parse and check a distribution file: the action id must match the contract, issuer and nonce,
 * every proof must lead to the root, and the amounts must add up to `total`. This shows the file
 * is internally consistent; compare `root` with the on-chain action to know it is the real one.
 */
export function parseDistribution(json: string): Distribution {
  const raw = JSON.parse(json) as Record<string, unknown>;
  if (raw.version !== 1) throw new Error("distribution file: unsupported version");
  if (!Array.isArray(raw.entries)) throw new Error("distribution file: entries must be an array");
  const d: Distribution = {
    contractId: str(raw.contractId, "contractId"),
    issuer: str(raw.issuer, "issuer"),
    nonce: int(raw.nonce, "nonce"),
    actionId: int(raw.actionId, "actionId"),
    root: fromHex(str(raw.root, "root")),
    total: int(raw.total, "total"),
    entries: (raw.entries as Record<string, unknown>[]).map((e) => {
      if (!Array.isArray(e.proof)) throw new Error("distribution file: proof must be an array");
      return {
        holder: str(e.holder, "holder"),
        net: int(e.net, "net"),
        withholding: int(e.withholding, "withholding"),
        proof: e.proof.map((p) => fromHex(str(p, "proof"))),
      };
    }),
  };
  if (deriveActionId(d.contractId, d.issuer, d.nonce) !== d.actionId) {
    throw new Error("distribution file: actionId does not match contract, issuer and nonce");
  }
  for (const e of d.entries) {
    if (!verifyProof(d.root, leafHash(e, d.actionId), e.proof)) {
      throw new Error(`distribution file: invalid proof for ${e.holder}`);
    }
  }
  if (totalFunding(d.entries) !== d.total) {
    throw new Error("distribution file: entries do not add up to total");
  }
  return d;
}
