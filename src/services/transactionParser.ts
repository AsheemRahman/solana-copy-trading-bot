
import { settings } from "../config/settings.js";

type AccountKey = {
  pubkey: string;
  signer: boolean;
};

type TokenBalance = {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount: {
    amount: string;
    decimals: number;
  };
};

type ParsedTransactionResponse = {
  transaction?: {
    message?: {
      accountKeys?: AccountKey[];
    };
  };
  meta?: {
    err?: unknown;
    fee?: number;
    preBalances?: number[];
    postBalances?: number[];
    preTokenBalances?: TokenBalance[];
    postTokenBalances?: TokenBalance[];
  };
};

type RpcResponse = {
  result?: ParsedTransactionResponse | null;
  error?: {
    code: number;
    message: string;
  };
};

export type BuySignal = {
  sourceSignature: string;
  tokenMint: string;
  sourceDescription: string;
};

export async function parseBuySignal(
  signature: string
): Promise<BuySignal | null> {
  const response = await fetch(settings.heliusRpcUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: signature,
      method: "getTransaction",
      params: [
        signature,
        {
          commitment: "confirmed",
          encoding: "jsonParsed",
          maxSupportedTransactionVersion: 1,
        },
      ],
    }),
    signal: AbortSignal.timeout(20_000),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(
      `Helius getTransaction failed (${response.status}): ${body.slice(0, 500)}`
    );
  }

  const rpc = (await response.json()) as RpcResponse;

  if (rpc.error) {
    throw new Error(
      `Helius RPC error (${rpc.error.code}): ${rpc.error.message}`
    );
  }

  const tx = rpc.result;

  // Transaction may not be available yet.
  if (!tx) return null;

  const meta = tx.meta;
  const accountKeys = tx.transaction?.message?.accountKeys ?? [];

  // Ignore failed transactions.
  if (!meta || meta.err !== null) return null;

  // Strictly require the watched wallet to sign the transaction.
  const targetSigner = accountKeys.some(
    (account) =>
      account.pubkey === settings.targetWallet &&
      account.signer === true
  );

  if (!targetSigner) {
    // console.log(
    //   `[FILTERED] ${signature}: target wallet is not a transaction signer`
    // );
    return null;
  }

  // Require the watched wallet to spend SOL.
  const targetIndex = accountKeys.findIndex(
    (account) => account.pubkey === settings.targetWallet
  );

  if (targetIndex === -1) return null;

  const preSol = meta.preBalances?.[targetIndex];
  const postSol = meta.postBalances?.[targetIndex];

  if (
    typeof preSol !== "number" ||
    typeof postSol !== "number" ||
    preSol <= postSol
  ) {
    console.log(
      `[FILTERED] ${signature}: target wallet did not spend SOL`
    );
    return null;
  }

  // Calculate token balance changes belonging to the target wallet.
  const balances = new Map<string, bigint>();

  for (const balance of meta.preTokenBalances ?? []) {
    if (
      balance.owner !== settings.targetWallet ||
      balance.mint === settings.wrappedSolMint
    ) {
      continue;
    }

    balances.set(
      balance.mint,
      (balances.get(balance.mint) ?? 0n) -
      BigInt(balance.uiTokenAmount.amount)
    );
  }

  for (const balance of meta.postTokenBalances ?? []) {
    if (
      balance.owner !== settings.targetWallet ||
      balance.mint === settings.wrappedSolMint
    ) {
      continue;
    }

    balances.set(
      balance.mint,
      (balances.get(balance.mint) ?? 0n) +
      BigInt(balance.uiTokenAmount.amount)
    );
  }

  // Only accept a token whose balance actually increased.
  const purchasedTokens = [...balances.entries()].filter(
    ([, difference]) => difference > 0n
  );

  // Multiple purchased tokens are ambiguous; skip rather than guess.
  if (purchasedTokens.length !== 1) {
    console.log(
      `[FILTERED] ${signature}: expected one purchased token, found ${purchasedTokens.length}`
    );
    return null;
  }

  const [tokenMint] = purchasedTokens[0];

  return {
    sourceSignature: signature,
    tokenMint,
    sourceDescription: "Verified SOL-funded token purchase by target wallet",
  };
}
