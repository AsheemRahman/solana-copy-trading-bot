import fs from "node:fs";
import { Keypair } from "@solana/web3.js";
import { settings } from "../config/settings.js";

export function loadBotWallet(): Keypair {
  if (!fs.existsSync(settings.walletKeypairPath)) {
    throw new Error(
      `Wallet keypair not found at ${settings.walletKeypairPath}. Run: npm run wallet:new`,
    );
  }

  const raw = JSON.parse(fs.readFileSync(settings.walletKeypairPath, "utf8"));
  if (!Array.isArray(raw) || raw.length !== 64 || !raw.every(Number.isInteger)) {
    throw new Error("Wallet file must be a Solana CLI-style JSON array of 64 integers.");
  }

  return Keypair.fromSecretKey(Uint8Array.from(raw));
}
