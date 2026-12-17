import {
  Account,
  Contract,
  Keypair,
  TransactionBuilder,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { ContractCallError } from "./errors.js";

/** How to reach the network. The SDK has no built-in endpoints. */
export interface RpcConfig {
  /** Stellar RPC URL. */
  rpcUrl: string;
  networkPassphrase: string;
  /** Permit plain http (local networks only). */
  allowHttp?: boolean;
}

export function newServer(cfg: RpcConfig): rpc.Server {
  return new rpc.Server(cfg.rpcUrl, { allowHttp: cfg.allowHttp ?? false });
}

function buildTx(
  cfg: RpcConfig,
  source: Account,
  contractId: string,
  method: string,
  args: xdr.ScVal[],
  fee: string,
) {
  return new TransactionBuilder(source, { fee, networkPassphrase: cfg.networkPassphrase })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(60)
    .build();
}

export interface SimulatedValue {
  value: unknown;
  /** Ledger whose state the simulation read. */
  ledger: number;
}

/** Read-only call through `simulateTransaction`. Nothing is signed or submitted. */
export async function simulate(
  cfg: RpcConfig,
  contractId: string,
  method: string,
  args: xdr.ScVal[],
): Promise<SimulatedValue> {
  // Simulating a read needs no existing account, so use a throwaway source.
  const source = new Account(Keypair.random().publicKey(), "0");
  const tx = buildTx(cfg, source, contractId, method, args, "100");
  const sim = await newServer(cfg).simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new ContractCallError(method, sim.error);
  return {
    value: sim.result ? scValToNative(sim.result.retval) : undefined,
    ledger: sim.latestLedger,
  };
}

export interface InvokeResult {
  value: unknown;
  hash: string;
  ledger: number;
}

/** Simulate, sign with `signer` (also the fee source), submit and wait for the result. */
export async function invoke(
  cfg: RpcConfig,
  signer: Keypair,
  contractId: string,
  method: string,
  args: xdr.ScVal[],
): Promise<InvokeResult> {
  const server = newServer(cfg);
  const account = await server.getAccount(signer.publicKey());
  const tx = buildTx(cfg, account, contractId, method, args, "100000");
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new ContractCallError(method, sim.error);
  const prepared = rpc.assembleTransaction(tx, sim).build();
  prepared.sign(signer);
  const sent = await server.sendTransaction(prepared);
  if (sent.status !== "PENDING") {
    throw new Error(`${method}: transaction ${sent.hash} was not accepted (${sent.status})`);
  }
  const done = await server.pollTransaction(sent.hash, { attempts: 60 });
  if (done.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`${method}: transaction ${sent.hash} ended with status ${done.status}`);
  }
  return {
    value: done.returnValue ? scValToNative(done.returnValue) : undefined,
    hash: sent.hash,
    ledger: done.ledger,
  };
}
