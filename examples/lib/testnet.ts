/**
 * Test-network setup shared by the examples: throwaway keys funded by Friendbot, classic assets
 * with their Stellar Asset Contracts (SEP-41), and a distribution contract.
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  Address,
  Asset,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import type { ClientConfig, RpcConfig } from "../../src/index.js";

export interface ExampleEnv extends RpcConfig {
  friendbotUrl: string;
  contractId?: string;
  wasmPath: string;
}

export function loadEnv(): ExampleEnv {
  const networkPassphrase = process.env.STELLAR_NETWORK_PASSPHRASE || Networks.TESTNET;
  if (networkPassphrase === Networks.PUBLIC) {
    throw new Error("these examples create throwaway accounts and refuse to run on mainnet");
  }
  return {
    networkPassphrase,
    rpcUrl: process.env.STELLAR_RPC_URL || "https://soroban-testnet.stellar.org",
    friendbotUrl: process.env.FRIENDBOT_URL || "https://friendbot.stellar.org",
    contractId: process.env.DISTRIBUTION_CONTRACT_ID || undefined,
    wasmPath:
      process.env.DISTRIBUTION_WASM ||
      "../record-date-contracts/target/wasm32v1-none/release/record_date_distribution.wasm",
    allowHttp: process.env.STELLAR_ALLOW_HTTP === "true",
  };
}

export async function fund(env: ExampleEnv, ...accounts: Keypair[]): Promise<void> {
  for (const kp of accounts) {
    const url = new URL(env.friendbotUrl);
    url.searchParams.set("addr", kp.publicKey());
    const res = await fetch(url);
    if (!res.ok) throw new Error(`friendbot returned ${res.status}`);
  }
}

/** Submit one transaction (classic or Soroban) and wait for it. */
export async function submit(
  env: ExampleEnv,
  source: Keypair,
  operations: xdr.Operation[],
  signers: Keypair[] = [],
): Promise<unknown> {
  const server = new rpc.Server(env.rpcUrl, { allowHttp: env.allowHttp });
  const builder = new TransactionBuilder(await server.getAccount(source.publicKey()), {
    fee: "100000",
    networkPassphrase: env.networkPassphrase,
  });
  for (const op of operations) builder.addOperation(op);
  let tx = builder.setTimeout(60).build();
  if (tx.operations[0]?.type === "invokeHostFunction") tx = await server.prepareTransaction(tx);
  tx.sign(source, ...signers);
  const sent = await server.sendTransaction(tx);
  if (sent.status !== "PENDING") throw new Error(`transaction rejected: ${sent.status}`);
  const done = await server.pollTransaction(sent.hash, { attempts: 60 });
  if (done.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`transaction ${sent.hash} ended with status ${done.status}`);
  }
  return done.returnValue ? scValToNative(done.returnValue) : undefined;
}

/** Issue `code` from `issuer` to the given accounts and deploy its Stellar Asset Contract. */
export async function issueAsset(
  env: ExampleEnv,
  issuer: Keypair,
  code: string,
  recipients: { account: Keypair; stroops: bigint }[],
): Promise<string> {
  const asset = new Asset(code, issuer.publicKey());
  for (const { account, stroops } of recipients) {
    const ops = [Operation.changeTrust({ asset, source: account.publicKey() })];
    if (stroops > 0n) {
      ops.push(
        Operation.payment({
          asset,
          destination: account.publicKey(),
          amount: formatAmount(stroops),
        }),
      );
    }
    await submit(env, issuer, ops, [account]);
  }
  await submit(env, issuer, [Operation.createStellarAssetContract({ asset })]);
  return asset.contractId(env.networkPassphrase);
}

/** Stroops (7 decimals) to the decimal string classic operations take. */
export function formatAmount(stroops: bigint): string {
  return `${stroops / 10_000_000n}.${(stroops % 10_000_000n).toString().padStart(7, "0")}`;
}

/** Use `DISTRIBUTION_CONTRACT_ID`, or upload the built Wasm and deploy a fresh instance. */
export async function distributionClient(
  env: ExampleEnv,
  deployer: Keypair,
): Promise<ClientConfig> {
  let contractId = env.contractId;
  if (!contractId) {
    const wasm = readFileSync(env.wasmPath);
    const wasmHash = (await submit(env, deployer, [
      Operation.uploadContractWasm({ wasm }),
    ])) as Buffer;
    contractId = (await submit(env, deployer, [
      Operation.createCustomContract({
        address: new Address(deployer.publicKey()),
        wasmHash,
        salt: randomBytes(32),
      }),
    ])) as string;
  }
  return { ...env, contractId };
}
