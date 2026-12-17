import { StrKey } from "@stellar/stellar-sdk";

/** A holder and their balance of the regulated token at the record ledger. */
export interface HolderBalance {
  /** `G...` account or `C...` contract address. Muxed addresses are not supported. */
  address: string;
  /** Balance in the token's smallest unit. */
  balance: bigint;
  /** Key into the withholding table, e.g. an ISO 3166-1 alpha-2 code such as "US". */
  jurisdiction?: string;
}

export function isValidHolderAddress(address: string): boolean {
  return StrKey.isValidEd25519PublicKey(address) || StrKey.isValidContract(address);
}

/**
 * Normalise a provided holder list: validate addresses, reject duplicates and negative balances,
 * drop zero balances, and sort by address so the same input always gives the same tree.
 */
export function normalizeHolders(holders: readonly HolderBalance[]): HolderBalance[] {
  const seen = new Set<string>();
  const out: HolderBalance[] = [];
  for (const h of holders) {
    if (!isValidHolderAddress(h.address)) throw new Error(`invalid holder address: ${h.address}`);
    if (h.balance < 0n) throw new Error(`negative balance for ${h.address}`);
    if (seen.has(h.address)) throw new Error(`duplicate holder: ${h.address}`);
    seen.add(h.address);
    if (h.balance > 0n) out.push({ ...h });
  }
  return out.sort((a, b) => (a.address < b.address ? -1 : a.address > b.address ? 1 : 0));
}
