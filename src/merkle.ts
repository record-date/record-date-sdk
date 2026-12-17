import { createHash } from "node:crypto";
import { Address, StrKey, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { isValidHolderAddress } from "./holders.js";

/** One payable line of a distribution. Amounts are in the payout asset's smallest unit. */
export interface Leaf {
  holder: string;
  net: bigint;
  withholding: bigint;
}

export interface MerkleTree {
  /** 32-byte root passed to `create_action`. */
  root: Uint8Array;
  /** Proof (sibling hashes, leaf to root) for each input leaf, in input order. */
  proofs: Uint8Array[][];
  /** Leaf hashes in input order. */
  leafHashes: Uint8Array[];
}

const I128_MAX = (1n << 127n) - 1n;
const U64_MAX = (1n << 64n) - 1n;

export function sha256(data: Uint8Array): Uint8Array {
  return new Uint8Array(createHash("sha256").update(data).digest());
}

export function toHex(b: Uint8Array): string {
  return Buffer.from(b).toString("hex");
}

export function fromHex(h: string): Uint8Array {
  if (h.length % 2 !== 0 || /[^0-9a-fA-F]/.test(h)) throw new Error("invalid hex");
  return new Uint8Array(Buffer.from(h, "hex"));
}

function u64ScVal(value: bigint, name: string): xdr.ScVal {
  if (value < 0n || value > U64_MAX) throw new Error(`${name} is not a u64: ${value}`);
  return nativeToScVal(value, { type: "u64" });
}

/**
 * The id the contract assigns to `create_action(issuer, ..., nonce)`: the first 8 bytes of
 * `sha256(xdr((contract, issuer, nonce)))`, big endian. Computed offline so leaves can be built
 * before the action exists.
 */
export function deriveActionId(contractId: string, issuer: string, nonce: bigint): bigint {
  if (!StrKey.isValidContract(contractId)) throw new Error(`invalid contract id: ${contractId}`);
  const val = xdr.ScVal.scvVec([
    new Address(contractId).toScVal(),
    new Address(issuer).toScVal(),
    u64ScVal(nonce, "nonce"),
  ]);
  return Buffer.from(sha256(val.toXDR())).readBigUInt64BE(0);
}

/**
 * XDR of the Rust tuple `(holder: Address, net: i128, withholding: i128, action_id: u64)`, which
 * is what the contract hashes. A Soroban tuple is an `ScVal` vector.
 */
export function leafXdr(leaf: Leaf, actionId: bigint): Uint8Array {
  if (!isValidHolderAddress(leaf.holder)) throw new Error(`invalid holder address: ${leaf.holder}`);
  for (const amount of [leaf.net, leaf.withholding]) {
    if (amount < 0n || amount > I128_MAX) throw new Error(`amount out of range: ${amount}`);
  }
  const val = xdr.ScVal.scvVec([
    new Address(leaf.holder).toScVal(),
    nativeToScVal(leaf.net, { type: "i128" }),
    nativeToScVal(leaf.withholding, { type: "i128" }),
    u64ScVal(actionId, "actionId"),
  ]);
  return new Uint8Array(val.toXDR());
}

/** `leaf = sha256(xdr((holder, net, withholding, action_id)))` */
export function leafHash(leaf: Leaf, actionId: bigint): Uint8Array {
  return sha256(leafXdr(leaf, actionId));
}

/** `node = sha256(min(a, b) || max(a, b))` */
export function hashPair(a: Uint8Array, b: Uint8Array): Uint8Array {
  const [lo, hi] = Buffer.compare(a, b) <= 0 ? [a, b] : [b, a];
  return sha256(Buffer.concat([lo, hi]));
}

/** Build a tree over pre-hashed leaves. An unpaired node moves up a level unchanged. */
export function buildTreeFromHashes(leafHashes: Uint8Array[]): Omit<MerkleTree, "leafHashes"> {
  if (leafHashes.length === 0) throw new Error("cannot build a tree with no leaves");
  const proofs: Uint8Array[][] = leafHashes.map(() => []);
  let positions = leafHashes.map((_, i) => i);
  let level = leafHashes.slice();
  while (level.length > 1) {
    positions.forEach((pos, leafIdx) => {
      const sibling = level[pos ^ 1];
      if (sibling) proofs[leafIdx]!.push(sibling);
    });
    const next: Uint8Array[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const a = level[i]!;
      const b = level[i + 1];
      next.push(b ? hashPair(a, b) : a);
    }
    positions = positions.map((p) => p >> 1);
    level = next;
  }
  return { root: level[0]!, proofs };
}

export function buildMerkleTree(leaves: readonly Leaf[], actionId: bigint): MerkleTree {
  const leafHashes = leaves.map((l) => leafHash(l, actionId));
  return { ...buildTreeFromHashes(leafHashes), leafHashes };
}

export function verifyProof(root: Uint8Array, leaf: Uint8Array, proof: Uint8Array[]): boolean {
  let acc = leaf;
  for (const sibling of proof) acc = hashPair(acc, sibling);
  return Buffer.compare(acc, root) === 0;
}
