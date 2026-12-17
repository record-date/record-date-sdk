/** Error codes of the distribution contract, mirroring its Rust `Error` enum. */
export const DISTRIBUTION_ERRORS: Readonly<Record<number, string>> = {
  1: "InvalidAmount",
  2: "InvalidExpiry",
  3: "ActionNotFound",
  4: "AlreadyClaimed",
  5: "InvalidProof",
  6: "Expired",
  7: "NotExpired",
  8: "ExceedsTotal",
  9: "AlreadyReclaimed",
  10: "ActionExists",
  11: "InvalidRecordLedger",
  12: "FundingMismatch",
};

/** A contract call that failed in simulation. */
export class ContractCallError extends Error {
  /** Contract error number, if the failure was a contract error. */
  readonly code: number | undefined;
  /**
   * Name of the distribution error, set only when the distribution contract itself raised it.
   * Errors from the payout token (such as a missing trustline) keep their `code` but have no name,
   * because token contracts number their errors independently.
   */
  readonly reason: string | undefined;

  constructor(
    readonly method: string,
    readonly detail: string,
  ) {
    const match = /Error\(Contract, #(\d+)\)/.exec(detail);
    const code = match ? Number(match[1]) : undefined;
    const nested = detail.includes("contract call failed");
    const reason = code === undefined || nested ? undefined : DISTRIBUTION_ERRORS[code];
    const summary = reason ?? detail.split("\n")[0];
    super(`${method} failed: ${summary}`);
    this.name = "ContractCallError";
    this.code = code;
    this.reason = reason;
  }
}
