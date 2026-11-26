import {
  Connection,
  Keypair,
  VersionedTransaction,
  LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import { settings } from "../config/settings.js";

type JupiterOrder = {
  transaction: string | null;
  requestId: string;
  outAmount?: string;
  inAmount?: string;
  router?: string;
  errorCode?: number;
  errorMessage?: string;
  transactionVersion?: number;
};

type JupiterExecuteResult = {
  status: "Success" | "Failed";
  signature?: string;
  code?: number;
  error?: string;
  totalOutputAmount?: string;
};

const amountLamports = BigInt(Math.round(settings.copyAmountSol * LAMPORTS_PER_SOL));

async function getOrder(tokenMint: string, taker?: string): Promise<JupiterOrder> {
  const params = new URLSearchParams({
    inputMint: settings.solMint,
    outputMint: tokenMint,
    amount: amountLamports.toString(),
  });
  if (taker) params.set("taker", taker);

  const response = await fetch(`${settings.jupiterBase}/order?${params}`, {
    headers: { "x-api-key": settings.jupiterApiKey },
    signal: AbortSignal.timeout(20_000),
  });

  if (!response.ok) {
    throw new Error(`Jupiter /order failed (${response.status}): ${(await response.text()).slice(0, 500)}`);
  }
  return (await response.json()) as JupiterOrder;
}

export async function quoteOrExecute(
  tokenMint: string,
  wallet: Keypair,
  connection: Connection,
): Promise<{ status: string; signature?: string; outAmount?: string }> {
  const balance = await connection.getBalance(wallet.publicKey, settings.commitment);
  const required = Number(amountLamports) + settings.minSolReserve * LAMPORTS_PER_SOL;
  if (balance < required) {
    throw new Error(
      `Insufficient SOL. Balance=${balance / LAMPORTS_PER_SOL} SOL; ` +
      `required trade + reserve=${required / LAMPORTS_PER_SOL} SOL (fees are additional).`,
    );
  }

  if (settings.dryRun) {
    // No taker is supplied: Jupiter returns a quote only, not an executable transaction.
    const quote = await getOrder(tokenMint);
    if (!quote.outAmount) throw new Error("Jupiter did not return an output quote.");
    console.log(
      `[DRY RUN] Quote: ${settings.copyAmountSol} SOL -> ${quote.outAmount} raw token units; ` +
      `router=${quote.router ?? "unknown"}`,
    );
    return { status: "dry-run-quoted", outAmount: quote.outAmount };
  }

  // Live mode: request a prepared transaction for this wallet.
  const order = await getOrder(tokenMint, wallet.publicKey.toBase58());
  if (!order.transaction) {
    throw new Error(`Jupiter returned no transaction: ${order.errorCode ?? ""} ${order.errorMessage ?? ""}`);
  }
  if ((order.transactionVersion ?? 0) > 0) {
    throw new Error("Jupiter returned a transaction version unsupported by @solana/web3.js v1. Refusing to sign.");
  }

  const transaction = VersionedTransaction.deserialize(Buffer.from(order.transaction, "base64"));
  transaction.sign([wallet]);

  const signedTransaction = Buffer.from(transaction.serialize()).toString("base64");
  const response = await fetch(`${settings.jupiterBase}/execute`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": settings.jupiterApiKey,
    },
    body: JSON.stringify({
      signedTransaction,
      requestId: order.requestId,
    }),
    signal: AbortSignal.timeout(45_000),
  });

  if (!response.ok) {
    throw new Error(`Jupiter /execute failed (${response.status}): ${(await response.text()).slice(0, 500)}`);
  }

  const result = (await response.json()) as JupiterExecuteResult;
  if (result.status !== "Success") {
    throw new Error(`Jupiter execution failed: ${result.error ?? `code ${result.code ?? "unknown"}`}`);
  }

  return {
    status: "executed",
    signature: result.signature,
    outAmount: result.totalOutputAmount,
  };
}
