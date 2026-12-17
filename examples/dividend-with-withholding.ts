/**
 * Dividend of 0.12 per share with per-jurisdiction withholding, on testnet with throwaway keys:
 * `npm run example:dividend`. The rates are made-up illustration values, not tax guidance.
 */
import { runScenario } from "./lib/run.js";

await runScenario({
  name: "dividend",
  securityCode: "TEQTY",
  payoutCode: "TUSD",
  holders: [
    { balance: 500_0000000n, jurisdiction: "US" },
    { balance: 300_0000000n, jurisdiction: "DE" },
    { balance: 125_0000000n, jurisdiction: "NG" },
  ],
  rate: { numerator: 12n, denominator: 100n },
  withholding: { default: 1000, byJurisdiction: { US: 3000, DE: 2500 } },
});
