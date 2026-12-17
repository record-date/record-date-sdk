import { describe, expect, it } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import {
  computeEntitlements,
  createSnapshot,
  totalFunding,
  withholdingSummary,
} from "../src/index.js";

const addr = () => Keypair.random().publicKey();

describe("snapshot", () => {
  it("drops zero balances, sorts, and totals supply", () => {
    const [a, b, c] = [addr(), addr(), addr()];
    const s = createSnapshot(100, [
      { address: a, balance: 10n },
      { address: b, balance: 0n },
      { address: c, balance: 5n },
    ]);
    expect(s.holders.length).toBe(2);
    expect(s.totalBalance).toBe(15n);
    expect(s.holders[0]!.address < s.holders[1]!.address).toBe(true);
  });
  it("rejects duplicates, bad addresses, negatives", () => {
    const a = addr();
    expect(() =>
      createSnapshot(1, [
        { address: a, balance: 1n },
        { address: a, balance: 1n },
      ]),
    ).toThrow(/duplicate/);
    expect(() => createSnapshot(1, [{ address: "nope", balance: 1n }])).toThrow(/invalid holder/);
    expect(() => createSnapshot(1, [{ address: a, balance: -1n }])).toThrow(/negative/);
    expect(() => createSnapshot(0, [])).toThrow();
  });
});

describe("entitlements", () => {
  it("applies rate and per-jurisdiction withholding; net + withholding == gross", () => {
    const [us, de, xx] = [addr(), addr(), addr()];
    const snap = createSnapshot(100, [
      { address: us, balance: 1_000_0000n, jurisdiction: "US" },
      { address: de, balance: 333_3333n, jurisdiction: "DE" },
      { address: xx, balance: 7n },
    ]);
    // 5% payout
    const ents = computeEntitlements(
      snap,
      { numerator: 5n, denominator: 100n },
      {
        default: 1000,
        byJurisdiction: { US: 3000, DE: 2637 },
      },
    );
    for (const e of ents) expect(e.net + e.withholding).toBe(e.gross);
    const byAddr = Object.fromEntries(ents.map((e) => [e.holder, e]));
    expect(byAddr[us]!.gross).toBe(50_0000n);
    expect(byAddr[us]!.withholding).toBe(15_0000n);
    expect(byAddr[xx]).toBeUndefined(); // 7 * 5/100 rounds to 0
    expect(totalFunding(ents)).toBe(ents.reduce((s, e) => s + e.gross, 0n));
    const sum = withholdingSummary(ents);
    expect(sum.map((s) => s.jurisdiction)).toEqual(["DE", "US"]);
  });
  it("rejects invalid rates and bps", () => {
    const snap = createSnapshot(1, [{ address: addr(), balance: 10n }]);
    expect(() => computeEntitlements(snap, { numerator: 1n, denominator: 0n })).toThrow();
    expect(() =>
      computeEntitlements(snap, { numerator: 1n, denominator: 1n }, { default: 10_001 }),
    ).toThrow();
  });
});
