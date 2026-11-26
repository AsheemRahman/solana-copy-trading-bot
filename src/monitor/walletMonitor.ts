import WebSocket from "ws";
import { settings } from "../config/settings.js";

type LogsNotification = {
  method?: string;
  params?: {
    result?: {
      value?: { signature?: string; err?: unknown };
    };
  };
};

export function startWalletMonitor(onSignature: (signature: string) => void): {
  close: () => void;
} {
  const ws = new WebSocket(settings.heliusWsUrl);
  let requestId = 1;
  let subscriptionId: number | null = null;
  let stopped = false;
  const seenInMemory = new Set<string>();

  ws.on("open", () => {
    console.log(`[Helius] Connected. Watching ${settings.targetWallet}`);
    ws.send(JSON.stringify({
      jsonrpc: "2.0",
      id: requestId++,
      method: "logsSubscribe",
      params: [
        { mentions: [settings.targetWallet] },
        { commitment: settings.commitment },
      ],
    }));
  });

  ws.on("message", (raw) => {
    let message: any;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (message.id && message.result && typeof message.result === "number") {
      subscriptionId = message.result;
      console.log(`[Helius] Subscription active: ${subscriptionId}`);
      return;
    }

    const notification = message as LogsNotification;
    if (notification.method !== "logsNotification") return;

    const value = notification.params?.result?.value;
    const signature = value?.signature;
    if (!signature || value?.err) return;
    if (seenInMemory.has(signature)) return;

    seenInMemory.add(signature);
    if (seenInMemory.size > 5000) {
      const first = seenInMemory.values().next().value;
      if (first) seenInMemory.delete(first);
    }

    onSignature(signature);
  });

  ws.on("error", (error) => console.error("[Helius WS] Error:", error.message));
  ws.on("close", () => {
    if (!stopped) console.error("[Helius WS] Connection closed. Restart the bot to reconnect.");
  });

  return {
    close: () => {
      stopped = true;
      if (ws.readyState === WebSocket.OPEN && subscriptionId !== null) {
        ws.send(JSON.stringify({
          jsonrpc: "2.0",
          id: requestId++,
          method: "logsUnsubscribe",
          params: [subscriptionId],
        }));
      }
      ws.close();
    },
  };
}
