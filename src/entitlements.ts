import { Leaf } from "./merkle.js";
import { Snapshot } from "./snapshot.js";
import { WithholdingTable, computeWithholding, withholdingBps } from "./withholding.js";

export interface Entitlement extends Leaf {
  gross: bigint;
  jurisdiction?: string;
}

/** Payout units per token unit, as a fraction: 5/100 pays 0.05 for each unit held. */
export interface RateSpec {
  numerator: bigint;
  denominator: bigint;
}

/**
 * `gross = balance * rate` (rounded down), `withholding = gross * bps(jurisdiction)`,
 * `net = gross - withholding`. Holders whose gross rounds to zero are omitted.
 *
 * Both amounts are in smallest units. If the token and the payout asset use different decimals,
 * include the conversion in `rate`.
 */
export function computeEntitlements(
  snapshot: Snapshot,
  rate: RateSpec,
  withholding?: WithholdingTable,
): Entitlement[] {
  if (rate.denominator <= 0n || rate.numerator < 0n) throw new Error("invalid rate");
  const out: Entitlement[] = [];
  for (const h of snapshot.holders) {
    const gross = (h.balance * rate.numerator) / rate.denominator;
    if (gross === 0n) continue;
    const w = computeWithholding(gross, withholdingBps(withholding, h.jurisdiction));
    out.push({
      holder: h.address,
      gross,
      withholding: w,
      net: gross - w,
      jurisdiction: h.jurisdiction,
    });
  }
  return out;
}

/** Funding an action needs: the sum of `net + withholding` over all leaves. */
export function totalFunding(leaves: readonly Leaf[]): bigint {
  return leaves.reduce((s, e) => s + e.net + e.withholding, 0n);
}
