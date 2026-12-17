/** Withholding rates in basis points (1 bp = 0.01%), by jurisdiction key. */
export interface WithholdingTable {
  /** Applied to holders with no jurisdiction or one that is not listed. */
  default: number;
  byJurisdiction?: Record<string, number>;
}

export function withholdingBps(table: WithholdingTable | undefined, jurisdiction?: string): number {
  if (!table) return 0;
  const listed =
    jurisdiction !== undefined &&
    table.byJurisdiction !== undefined &&
    Object.hasOwn(table.byJurisdiction, jurisdiction);
  const bps = listed ? table.byJurisdiction![jurisdiction]! : table.default;
  if (!Number.isInteger(bps) || bps < 0 || bps > 10_000) {
    throw new Error(`invalid withholding bps: ${bps}`);
  }
  return bps;
}

/** Withholding amount, rounded down. `net` is `gross` minus this, so the two always add up. */
export function computeWithholding(gross: bigint, bps: number): bigint {
  return (gross * BigInt(bps)) / 10_000n;
}
