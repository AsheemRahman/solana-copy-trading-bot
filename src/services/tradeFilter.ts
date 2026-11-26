import { PublicKey } from "@solana/web3.js";
import { settings } from "../config/settings.js";
import type { BuySignal } from "./transactionParser.js";

export function validateBuySignal(signal: BuySignal): string | null {
  try {
    new PublicKey(signal.tokenMint);
  } catch {
    return "Invalid token mint address";
  }

  if (signal.tokenMint === settings.wrappedSolMint) return "Wrapped SOL is not a copy target";
  if (!signal.sourceSignature) return "Missing source transaction signature";
  return null;
}
