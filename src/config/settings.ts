import "dotenv/config";
import { PublicKey } from "@solana/web3.js";
import path from "node:path";

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value || value === "replace_me") throw new Error(`Missing ${name} in .env`);
  return value;
}

function bool(name: string, fallback: boolean): boolean {
  const value = process.env[name];
  if (value === undefined) return fallback;
  return value.toLowerCase() === "true";
}

const targetWallet = required("TARGET_WALLET_ADDRESS");
new PublicKey(targetWallet);

export const settings = {
  heliusApiKey: required("HELIUS_API_KEY"),
  targetWallet,
  walletKeypairPath: path.resolve(process.env.WALLET_KEYPAIR_PATH ?? "./secrets/bot-wallet.json"),
  jupiterApiKey: required("JUPITER_API_KEY"),
  dryRun: bool("DRY_RUN", true),
  copyAmountSol: Number(process.env.COPY_AMOUNT_SOL ?? "0.01"),
  maxDailyTrades: Number(process.env.MAX_DAILY_TRADES ?? "10"),
  minSolReserve: Number(process.env.MIN_SOL_RESERVE ?? "0.03"),
  sqlitePath: path.resolve(process.env.SQLITE_PATH ?? "./data/copybot.sqlite"),
  commitment: (process.env.COMMITMENT ?? "confirmed") as "processed" | "confirmed" | "finalized",
  heliusRpcUrl: `https://mainnet.helius-rpc.com/?api-key=${required("HELIUS_API_KEY")}`,
  heliusWsUrl: `wss://mainnet.helius-rpc.com/?api-key=${required("HELIUS_API_KEY")}`,
  heliusParsedEventsUrl: "https://mainnet.helius-rpc.com/v1/parsed-events/transactions",
  jupiterBase: "https://api.jup.ag/swap/v2",
  solMint: "So11111111111111111111111111111111111111112",
  wrappedSolMint: "So11111111111111111111111111111111111111112",
};

if (!Number.isFinite(settings.copyAmountSol) || settings.copyAmountSol !== 0.01) {
  throw new Error("This starter is intentionally locked to COPY_AMOUNT_SOL=0.01.");
}
if (!Number.isInteger(settings.maxDailyTrades) || settings.maxDailyTrades < 1) {
  throw new Error("MAX_DAILY_TRADES must be a positive integer.");
}
if (!Number.isFinite(settings.minSolReserve) || settings.minSolReserve < 0) {
  throw new Error("MIN_SOL_RESERVE must be zero or greater.");
}
