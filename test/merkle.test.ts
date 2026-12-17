import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildMerkleTree,
  deriveActionId,
  fromHex,
  hashPair,
  leafHash,
  toHex,
  verifyProof,
  type Leaf,
} from "../src/index.js";

interface RawLeaf {
  holder: string;
  net: string;
  withholding: string;
}

/** Identical to `vectors/vectors.json` in record-date-contracts, which the contract tests read. */
const vectors = JSON.parse(readFileSync(new URL("./vectors.json", import.meta.url), "utf8")) as {
  actions: { name: string; contract: string; issuer: string; nonce: string; actionId: string }[];
  leaves: (RawLeaf & { name: string; actionId: string; leafHash: string })[];
  tree: { actionId: string; root: string; entries: (RawLeaf & { proof: string[] })[] };
};

const toLeaf = (l: RawLeaf): Leaf => ({
  holder: l.holder,
  net: BigInt(l.net),
  withholding: BigInt(l.withholding),
});

describe("shared vectors (same file the contract tests use)", () => {
  for (const v of vectors.actions) {
    it(`action id: ${v.name}`, () => {
      expect(deriveActionId(v.contract, v.issuer, BigInt(v.nonce))).toBe(BigInt(v.actionId));
    });
  }

  for (const v of vectors.leaves) {
    it(`leaf hash: ${v.name}`, () => {
      expect(toHex(leafHash(toLeaf(v), BigInt(v.actionId)))).toBe(v.leafHash);
    });
  }

  it("tree root and proofs", () => {
    const { tree } = vectors;
    const built = buildMerkleTree(tree.entries.map(toLeaf), BigInt(tree.actionId));
    expect(toHex(built.root)).toBe(tree.root);
    expect(built.proofs.map((p) => p.map(toHex))).toEqual(tree.entries.map((e) => e.proof));
  });
});

describe("merkle tree", () => {
  const holder = vectors.leaves[0]!.holder;
  const make = (n: number): Leaf[] =>
    Array.from({ length: n }, (_, i) => ({
      holder,
      net: BigInt(1000 + i),
      withholding: BigInt(i),
    }));

  for (const n of [1, 2, 3, 4, 5, 7, 8, 13, 100]) {
    it(`every proof verifies for ${n} leaves`, () => {
      const tree = buildMerkleTree(make(n), 3n);
      tree.leafHashes.forEach((leaf, i) => {
        expect(verifyProof(tree.root, leaf, tree.proofs[i]!)).toBe(true);
      });
    });
  }

  it("rejects tampered leaves and binds the action id", () => {
    const leaves = make(5);
    const tree = buildMerkleTree(leaves, 3n);
    const tampered = leafHash({ ...leaves[2]!, net: 9999n }, 3n);
    expect(verifyProof(tree.root, tampered, tree.proofs[2]!)).toBe(false);
    expect(toHex(buildMerkleTree(leaves, 4n).root)).not.toBe(toHex(tree.root));
  });

  it("hashPair is order independent", () => {
    const a = fromHex("00".repeat(32));
    const b = fromHex("ff".repeat(32));
    expect(toHex(hashPair(a, b))).toBe(toHex(hashPair(b, a)));
  });

  it("rejects out-of-range input", () => {
    const base = { holder, net: 1n, withholding: 0n };
    expect(() => leafHash({ ...base, net: -1n }, 0n)).toThrow(/out of range/);
    expect(() => leafHash({ ...base, withholding: 1n << 127n }, 0n)).toThrow(/out of range/);
    expect(() => leafHash(base, 1n << 64n)).toThrow(/u64/);
    expect(() => leafHash({ ...base, holder: "nope" }, 0n)).toThrow(/invalid holder/);
    expect(() => buildMerkleTree([], 0n)).toThrow(/no leaves/);
    expect(() => fromHex("abc")).toThrow(/invalid hex/);
    expect(() => deriveActionId(holder, holder, 0n)).toThrow(/invalid contract/);
  });
});
