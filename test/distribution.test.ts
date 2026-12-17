import { Keypair, StrKey, scValToNative } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import {
  ContractCallError,
  buildDistribution,
  claimArgs,
  createActionArgs,
  findEntry,
  parseDistribution,
  serializeDistribution,
  toHex,
  type Leaf,
} from "../src/index.js";

const contractId = StrKey.encodeContract(Buffer.alloc(32, 7));
const token = StrKey.encodeContract(Buffer.alloc(32, 8));
const issuer = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 1));
const holders = [2, 3, 4].map((n) => Keypair.fromRawEd25519Seed(Buffer.alloc(32, n)).publicKey());
const leaves: Leaf[] = holders.map((holder, i) => ({
  holder,
  net: BigInt(100 * (i + 1)),
  withholding: BigInt(i),
}));

const build = () => buildDistribution(contractId, issuer.publicKey(), 5n, leaves);

type Raw = Record<string, unknown> & { entries: Record<string, unknown>[] };

describe("distribution", () => {
  it("totals net plus withholding", () => {
    expect(build().total).toBe(603n);
  });

  it("rejects duplicate holders and empty payouts", () => {
    expect(() =>
      buildDistribution(contractId, issuer.publicKey(), 1n, [leaves[0]!, leaves[0]!]),
    ).toThrow(/duplicate holder/);
    expect(() =>
      buildDistribution(contractId, issuer.publicKey(), 1n, [
        { holder: holders[0]!, net: 0n, withholding: 0n },
      ]),
    ).toThrow(/positive amount/);
  });

  it("round-trips through JSON", () => {
    const d = build();
    expect(parseDistribution(serializeDistribution(d))).toEqual(d);
  });

  it("rejects an edited file", () => {
    const edit = (change: (raw: Raw) => void) => {
      const raw = JSON.parse(serializeDistribution(build())) as Raw;
      change(raw);
      return () => parseDistribution(JSON.stringify(raw));
    };
    expect(edit((r) => Object.assign(r, { total: "604" }))).toThrow(/add up/);
    expect(edit((r) => Object.assign(r, { nonce: "6" }))).toThrow(/actionId/);
    expect(edit((r) => Object.assign(r.entries[0]!, { net: "101" }))).toThrow(/invalid proof/);
    expect(edit((r) => Object.assign(r, { version: 2 }))).toThrow(/version/);
  });

  it("finds a holder's entry", () => {
    expect(findEntry(build(), holders[1]!).net).toBe(200n);
    expect(() => findEntry(build(), issuer.publicKey())).toThrow(/no entitlement/);
  });
});

describe("contract arguments", () => {
  it("orders create_action arguments like the contract", () => {
    const d = build();
    const args = createActionArgs(
      {
        issuer,
        token,
        payoutAsset: token,
        recordLedger: 42,
        expiresAt: 99n,
        nonce: 5n,
        leaves,
      },
      d,
    ).map((a) => scValToNative(a) as unknown);
    expect(args).toHaveLength(8);
    expect(args[0]).toBe(issuer.publicKey());
    expect(args[3]).toBe(42);
    expect(toHex(args[4] as Uint8Array)).toBe(toHex(d.root));
    expect(args.slice(5)).toEqual([603n, 99n, 5n]);
  });

  it("orders claim arguments like the contract", () => {
    const d = build();
    const args = claimArgs(d.actionId, d.entries[2]!).map((a) => scValToNative(a) as unknown);
    expect(args.slice(0, 4)).toEqual([d.actionId, holders[2], 300n, 2n]);
    expect((args[4] as Uint8Array[]).map(toHex)).toEqual(d.entries[2]!.proof.map(toHex));
  });
});

describe("ContractCallError", () => {
  it("names errors raised by the distribution contract", () => {
    const e = new ContractCallError("claim", "HostError: Error(Contract, #4)\nlog");
    expect(e.code).toBe(4);
    expect(e.reason).toBe("AlreadyClaimed");
    expect(e.message).toBe("claim failed: AlreadyClaimed");
  });

  it("does not name errors from a nested token call", () => {
    const e = new ContractCallError(
      "claim",
      "HostError: Error(Contract, #13)\ncontract call failed",
    );
    expect(e.code).toBe(13);
    expect(e.reason).toBeUndefined();
  });
});
