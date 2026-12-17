# Security policy

This SDK is pre-1.0 and **has not been audited**. Do not use it with real funds.

## Reporting a vulnerability

Report privately through GitHub's "Report a vulnerability" button (Security tab) on this
repository. Please do not open a public issue. Include the affected API, a reproduction
(a failing test is ideal) and the impact. Never send secret keys.

Only the latest `main` is supported.

## Handling keys

- Examples generate throwaway Friendbot-funded keys. Do not put production secrets in `.env`.
- Library callers pass a `Keypair` they construct; secrets are never accepted as string arguments
  and are not written to disk by this package.
- Prefer testnet while evaluating. Refuse mainnet for example scripts.
