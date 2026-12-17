import { Address } from "@stellar/stellar-sdk";
import { HolderBalance, isValidHolderAddress, normalizeHolders } from "./holders.js";
import { RpcConfig, simulate } from "./rpc.js";

/** Holder balances frozen at a record ledger. */
export interface Snapshot {
  recordLedger: number;
  holders: HolderBalance[];
  /** Sum of the listed balances. This is the token supply only if the list is complete. */
  totalBalance: bigint;
}

/** Build a snapshot from balances you already have (an indexer, a registrar export, ...). */
export function createSnapshot(recordLedger: number, holders: readonly HolderBalance[]): Snapshot {
  if (!Number.isInteger(recordLedger) || recordLedger <= 0 || recordLedger > 0xffff_ffff) {
    throw new Error("recordLedger must be a positive 32-bit integer");
  }
  const normalized = normalizeHolders(holders);
  return {
    recordLedger,
    holders: normalized,
    totalBalance: normalized.reduce((s, h) => s + h.balance, 0n),
  };
}

export interface ListedHolder {
  address: string;
  jurisdiction?: string;
}

export interface RpcSnapshotOptions {
  /**
   * Largest accepted difference between the first and last ledger the balances were read from.
   * The default, 0, requires every balance to come from the same ledger. Raising it is only safe
   * if the token cannot move during the read (for example transfers are paused).
   */
  maxLedgerSpan?: number;
  /** Passes over the holder list before giving up (default 5). */
  attempts?: number;
  /** Parallel balance reads (default 10). */
  concurrency?: number;
}

export interface BalanceRead {
  balance: bigint;
  ledger: number;
}

export type BalanceReader = (address: string) => Promise<BalanceRead>;

/**
 * Read every listed holder's balance through `read` and require the answers to fall within
 * `maxLedgerSpan` ledgers. The snapshot's record ledger is the last ledger read.
 */
export async function snapshotWithReader(
  read: BalanceReader,
  holders: readonly ListedHolder[],
  options: RpcSnapshotOptions = {},
): Promise<Snapshot> {
  const { maxLedgerSpan = 0, attempts = 5, concurrency = 10 } = options;
  if (holders.length === 0) throw new Error("holder list is empty");
  if (concurrency < 1 || attempts < 1) throw new Error("concurrency and attempts must be >= 1");
  for (const h of holders) {
    if (!isValidHolderAddress(h.address)) throw new Error(`invalid holder address: ${h.address}`);
  }
  let span = 0;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const reads: BalanceRead[] = [];
    for (let i = 0; i < holders.length; i += concurrency) {
      const batch = holders.slice(i, i + concurrency);
      reads.push(...(await Promise.all(batch.map((h) => read(h.address)))));
    }
    const ledgers = reads.map((r) => r.ledger);
    const last = ledgers.reduce((a, b) => Math.max(a, b));
    span = last - ledgers.reduce((a, b) => Math.min(a, b));
    if (span <= maxLedgerSpan) {
      return createSnapshot(
        last,
        holders.map((h, i) => ({
          address: h.address,
          jurisdiction: h.jurisdiction,
          balance: reads[i]!.balance,
        })),
      );
    }
  }
  throw new Error(
    `balances spanned ${span} ledgers (allowed ${maxLedgerSpan}) after ${attempts} attempts`,
  );
}

/**
 * Snapshot a SEP-41 token (including a Stellar Asset Contract) for a known holder list by
 * simulating `balance(holder)`.
 *
 * RPC only serves current state, so this records balances as of *now*: run it at the record date.
 * A Stellar Asset Contract fails for a `G...` account with no trustline; remove such accounts
 * from the list.
 */
export async function snapshotFromRpc(
  cfg: RpcConfig,
  tokenId: string,
  holders: readonly ListedHolder[],
  options?: RpcSnapshotOptions,
): Promise<Snapshot> {
  return snapshotWithReader(
    async (address) => {
      const { value, ledger } = await simulate(cfg, tokenId, "balance", [
        new Address(address).toScVal(),
      ]);
      if (typeof value !== "bigint") throw new Error(`balance(${address}) did not return an i128`);
      return { balance: value, ledger };
    },
    holders,
    options,
  );
}
