import { Connection } from "@solana/web3.js";
import { settings } from "./config/settings.js";
import { loadBotWallet } from "./wallet/signer.js";
import { startWalletMonitor } from "./monitor/walletMonitor.js";
import {
  markSeen,
  setSignatureStatus,
  addLiveAttempt,
  updateLiveAttempt,
  getTodayLiveAttempts,
  closeDatabase,
} from "./database/processedTrades.js";
import { parseBuySignal } from "./services/transactionParser.js";
import { validateBuySignal } from "./services/tradeFilter.js";
import { quoteOrExecute } from "./services/jupiter.js";

const wallet = loadBotWallet();
const connection = new Connection(settings.heliusRpcUrl, settings.commitment);

console.log("========================================");
console.log(" ONE-WALLET BUY-ONLY COPY BOT");
console.log("========================================");
console.log("Watched trader:", settings.targetWallet);
console.log("Bot wallet:", wallet.publicKey.toBase58());
console.log("Copy size:", `${settings.copyAmountSol} SOL`);
console.log("Mode:", settings.dryRun ? "DRY RUN (no signing or execution)" : "LIVE TRADING");
console.log("Daily live trade limit:", settings.maxDailyTrades);
console.log("========================================");

let shuttingDown = false;
const inFlight = new Set<string>();

async function handleSignature(signature: string): Promise<void> {
  if (inFlight.has(signature)) return;
  inFlight.add(signature);

  try {
    const inserted = markSeen(signature, null, "signature notification received");
    if (!inserted) return;

    // Allow a short delay for confirmed transaction data to become available.
    await new Promise((resolve) => setTimeout(resolve, 900));

    const signal = await parseBuySignal(signature);
    if (!signal) {
      setSignatureStatus(signature, "ignored", null, "not a confirmed supported SOL-funded swap BUY");
      return;
    }

    const invalidReason = validateBuySignal(signal);
    if (invalidReason) {
      setSignatureStatus(signature, "ignored", signal.tokenMint, invalidReason);
      return;
    }

    console.log("\n[BUY DETECTED]");
    console.log("Source signature:", signature);
    console.log("Token mint:", signal.tokenMint);
    console.log("Description:", signal.sourceDescription);

    if (!settings.dryRun) {
      const todayCount = getTodayLiveAttempts();
      if (todayCount >= settings.maxDailyTrades) {
        setSignatureStatus(signature, "blocked", signal.tokenMint, "daily trade limit reached");
        console.warn("[BLOCKED] Daily live trade limit reached.");
        return;
      }
    }

    if (!settings.dryRun) {
      const recorded = addLiveAttempt(
        signature,
        signal.tokenMint,
        String(Math.round(settings.copyAmountSol * 1e9)),
      );
      if (!recorded) {
        setSignatureStatus(signature, "blocked", signal.tokenMint, "live attempt already recorded");
        return;
      }
    }

    const result = await quoteOrExecute(signal.tokenMint, wallet, connection);

    if (result.status === "executed") {
      updateLiveAttempt(signature, "success", result.signature ?? null);
      setSignatureStatus(
        signature,
        "executed",
        signal.tokenMint,
        `Jupiter signature: ${result.signature ?? "unknown"}`,
      );
      console.log("[LIVE BUY SUCCESS]", result.signature);
      if (result.signature) console.log(`https://solscan.io/tx/${result.signature}`);
    } else {
      setSignatureStatus(
        signature,
        "dry-run",
        signal.tokenMint,
        `quote output raw units: ${result.outAmount ?? "unknown"}`,
      );
      console.log("[DRY RUN COMPLETE] No transaction was signed or submitted.");
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[TRADE ERROR] ${signature}:`, message);
    if (!settings.dryRun) updateLiveAttempt(signature, "error", null);
    setSignatureStatus(signature, "error", null, message.slice(0, 500));
  } finally {
    inFlight.delete(signature);
  }
}

const monitor = startWalletMonitor((signature) => {
  void handleSignature(signature);
});

function shutdown(): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log("\nStopping copy bot...");
  monitor.close();
  closeDatabase();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
