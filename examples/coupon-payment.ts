/**
 * Coupon on a test bond: 2.5% of face value paid in a test dollar asset, no withholding.
 * Runs on testnet with throwaway keys: `npm run example:coupon`.
 */
import { runScenario } from "./lib/run.js";

await runScenario({
  name: "coupon",
  securityCode: "TBOND",
  payoutCode: "TUSD",
  holders: [
    { balance: 1_000_0000000n, jurisdiction: "US" },
    { balance: 250_0000000n, jurisdiction: "BR" },
    { balance: 40_0000000n, jurisdiction: "DE" },
  ],
  rate: { numerator: 25n, denominator: 1000n },
});
