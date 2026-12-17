# Contributing

1. Pick an issue ([docs/wave-issues.md](docs/wave-issues.md) lists the starter backlog) and say you are on it.
2. Branch from `main`; keep changes focused.
3. Run the checks:

   ```sh
   npm install
   npm run typecheck
   npm run lint
   npm run format:check
   npm test
   npm run build
   ```

4. Use [Conventional Commits](https://www.conventionalcommits.org) and put `Closes #<issue>` in the
   pull request so Wave points are tracked.

Changing the leaf or action-id encoding breaks the contracts: update `test/vectors.json` here and
`vectors/vectors.json` in record-date-contracts together. Testnet and local networks only; never
commit keys or `.env` files.

Node 22.12 or later is required (CI uses Node 24).
