import { Keypair } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { snapshotWithReader, type BalanceReader } from "../src/index.js";

const a = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 1)).publicKey();
const b = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 2)).publicKey();
const holders = [{ address: a, jurisdiction: "US" }, { address: b }];

describe("snapshotWithReader", () => {
  it("uses the ledger the balances were read from", async () => {
    const snap = await snapshotWithReader(async () => ({ balance: 5n, ledger: 77 }), holders);
    expect(snap.recordLedger).toBe(77);
    expect(snap.totalBalance).toBe(10n);
    expect(snap.holders.find((h) => h.address === a)?.jurisdiction).toBe("US");
  });

  it("retries until every read comes from one ledger", async () => {
    let calls = 0;
    const read: BalanceReader = async () => ({ balance: 1n, ledger: ++calls <= 1 ? 10 : 11 });
    const snap = await snapshotWithReader(read, holders);
    expect(snap.recordLedger).toBe(11);
    expect(calls).toBe(4);
  });

  it("gives up when the ledger keeps moving", async () => {
    let ledger = 0;
    const read: BalanceReader = async () => ({ balance: 1n, ledger: ++ledger });
    await expect(snapshotWithReader(read, holders, { attempts: 2 })).rejects.toThrow(/spanned/);
    await expect(snapshotWithReader(read, holders, { maxLedgerSpan: 1 })).resolves.toHaveProperty(
      "totalBalance",
      2n,
    );
  });

  it("rejects an empty list", async () => {
    await expect(snapshotWithReader(async () => ({ balance: 1n, ledger: 1 }), [])).rejects.toThrow(
      /empty/,
    );
  });
});
