import fs from "node:fs";
import path from "node:path";
import { Keypair } from "@solana/web3.js";

const outDir = path.resolve("./secrets");
const outFile = path.join(outDir, "bot-wallet.json");

if (fs.existsSync(outFile)) {
  throw new Error(`Refusing to overwrite existing wallet: ${outFile}`);
}

fs.mkdirSync(outDir, { recursive: true });
const wallet = Keypair.generate();
fs.writeFileSync(outFile, JSON.stringify(Array.from(wallet.secretKey)), { flag: "wx", mode: 0o600 });

console.log("\nNEW DEDICATED BOT WALLET");
console.log("Public address:", wallet.publicKey.toBase58());
console.log("Keypair saved to:", outFile);
console.log("IMPORTANT: Keep this file private. It controls the wallet funds.");
console.log("Back it up securely offline. Never send it to anyone.\n");
