import { Entitlement } from "./entitlements.js";

export interface WithholdingSummary {
  jurisdiction: string;
  holders: number;
  gross: bigint;
  withheld: bigint;
}

/** Aggregate withholding per jurisdiction ("UNKNOWN" when unset). */
export function withholdingSummary(entitlements: Entitlement[]): WithholdingSummary[] {
  const map = new Map<string, WithholdingSummary>();
  for (const e of entitlements) {
    const key = e.jurisdiction ?? "UNKNOWN";
    const s = map.get(key) ?? { jurisdiction: key, holders: 0, gross: 0n, withheld: 0n };
    s.holders += 1;
    s.gross += e.gross;
    s.withheld += e.withholding;
    map.set(key, s);
  }
  return [...map.values()].sort((a, b) => a.jurisdiction.localeCompare(b.jurisdiction));
}
