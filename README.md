# Axiom one-wallet BUY-only copy bot

A standalone Solana bot that watches one public wallet, parses its confirmed Helius transactions, and (when explicitly enabled) prepares fixed-size SOL-to-token swaps through Jupiter.

**Default mode is DRY_RUN=true.** In dry-run mode it logs valid swap detections and requests a Jupiter quote only. It does not sign or submit transactions.

## What it does

- Watches exactly one configured public Solana wallet through Helius standard `logsSubscribe`.
- Fetches confirmed transactions and asks Helius Enhanced Transactions to classify them.
- Accepts only parsed `SWAP` transactions with one unambiguous non-wrapped-SOL token transfer into the watched wallet.
- Ignores sells, transfers, failed transactions, ambiguous multi-token receipts, and duplicate signatures.
- Uses a separate local keypair file for the bot wallet.
- Uses Jupiter Swap API V2 `/order` + `/execute` for live swaps.
- Stores signatures and trade attempts in SQLite.
- Enforces a daily live-trade limit and a SOL reserve check.

## Important limitations

1. Helius Enhanced Transactions is in maintenance mode for new mainnet integrations. This starter uses it because its response shape is convenient for an initial build. Helius recommends Parsed Events / Parsed Streams for new integrations; migrate the parser before relying on this for production.
2. This is not an Axiom-supported integration and does not use Axiom's private endpoints or browser session.
3. No parser can guarantee every DEX route is decoded. Unknown, ambiguous, unsupported, or delayed transactions are skipped.
4. The bot copies the *token mint*, not the trader's exact fill price or token quantity. Your buy happens later and may be materially worse.
5. A successful Jupiter quote is not a guarantee of a successful swap. Tokens may be malicious, frozen, honeypot-like, illiquid, or impossible to sell.
6. No automated SELL is implemented. The bot will not exit positions for you.
7. Use a dedicated wallet containing only funds you can afford to lose. Do not use your main wallet.

## Requirements

- Node.js 20 or newer
- A Helius API key and a mainnet RPC URL generated from that key
- A Jupiter API key
- A dedicated Solana wallet keypair JSON file

## Setup (Windows PowerShell)

```powershell
# 1. Extract the project zip and open its folder
cd axiom-one-wallet-copy-bot

# 2. Install dependencies
npm install

# 3. Create a dedicated bot wallet keypair
npm run wallet:new

# 4. Copy environment template
Copy-Item .env.example .env

# 5. Edit .env and set:
# HELIUS_API_KEY
# TARGET_WALLET_ADDRESS
# JUPITER_API_KEY
# WALLET_KEYPAIR_PATH=./secrets/bot-wallet.json
# DRY_RUN=true

# 6. Start in dry-run mode
npm run dev
```

If `Copy-Item` is not available in your terminal, use:
```cmd
copy .env.example .env
```

## Fund the bot wallet

The wallet address is printed by `npm run wallet:new`. First inspect it and confirm it is the address you intend to fund. Send only a small test amount of SOL to it. Keep enough SOL for the 0.01 SOL swap, network/priority fees, and the configured reserve.

Never share the keypair JSON file, its contents, seed phrase, or private key.

## Dry-run validation checklist

Before considering live trading, observe at least 20-50 real transactions and verify:

- Only the selected trader's signatures are processed.
- Only confirmed parsed `SWAP` transactions are candidates.
- Token mint detection matches the transaction in Solscan.
- Sells and plain transfers are ignored.
- Duplicate notifications do not create duplicate rows.
- The Jupiter quote is for the intended mint and exactly 0.01 SOL.
- Your bot wallet has sufficient SOL after preserving the reserve.

The parser deliberately skips ambiguous transactions. A skipped trade is safer than a false-positive buy.

## Enabling live trades

Only after testing, stop the process and change:

```env
DRY_RUN=false
```

Then restart:

```powershell
npm run dev
```

This will cause the bot to sign and submit Jupiter orders. Do not enable live mode until you understand the risks and have reviewed the code.

## Stop the bot

Press `Ctrl+C`.

## Configuration

| Variable | Meaning |
|---|---|
| `HELIUS_API_KEY` | Helius API key |
| `TARGET_WALLET_ADDRESS` | One wallet to monitor |
| `WALLET_KEYPAIR_PATH` | Local dedicated wallet keypair JSON |
| `JUPITER_API_KEY` | Jupiter API key |
| `DRY_RUN` | `true` prevents signing/submission |
| `COPY_AMOUNT_SOL` | Fixed input amount; must be 0.01 in this starter |
| `MAX_DAILY_TRADES` | Maximum live swap attempts per UTC day |
| `MIN_SOL_RESERVE` | Minimum SOL balance that must remain after trade input |
| `SQLITE_PATH` | SQLite database file |
| `COMMITMENT` | Solana confirmation commitment |

## Architecture

1. `walletMonitor.ts`: Helius `logsSubscribe` on the watched wallet.
2. `transactionParser.ts`: fetches and parses the transaction with Helius Enhanced Transactions.
3. `tradeFilter.ts`: validates `SWAP`, target wallet, token receipt, and duplicate signature.
4. `jupiter.ts`: quote-only in dry-run; order/sign/execute in live mode.
5. `processedTrades.ts`: SQLite deduplication and daily live-trade count.
6. `index.ts`: connects the services and handles shutdown.

## Current API references

- Helius WebSockets: https://www.helius.dev/docs/rpc/websocket
- Helius Enhanced Transactions: https://www.helius.dev/docs/enhanced-transactions
- Helius Parsed Events / Streams: https://www.helius.dev/blog/parsed-events-and-streams
- Jupiter Swap V2 Order & Execute: https://dev.jup.ag/docs/swap/order-and-execute
