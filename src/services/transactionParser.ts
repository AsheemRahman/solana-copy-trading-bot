
import { settings } from "../config/settings.js";

type ParsedTransaction = {
  summary?: {
    type?: string;
    description?: string;
    parsedData?: {
      protocol?: string;
      input_mint?: string;
      output_mint?: string;
    };
  } | null;
};

type HeliusParsedEnvelope = {
  signature: string;
  parserStatus?: string;
  parserError?: string;
  parsed?: ParsedTransaction;
};

export type BuySignal = {
  sourceSignature: string;
  tokenMint: string;
  sourceDescription: string;
};

export async function parseBuySignal(
  signature: string
): Promise<BuySignal | null> {
  const url = new URL(settings.heliusParsedEventsUrl);
  url.searchParams.set("api-key", settings.heliusApiKey);

  const response = await fetch(url.toString(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      transactions: [signature],
      commitment: "confirmed",
    }),
    signal: AbortSignal.timeout(20_000),
  });

  if (!response.ok) {
    const body = await response.text();

    throw new Error(
      `Helius Parsed Events failed (${response.status}): ${body.slice(0, 500)}`
    );
  }

  const result = (await response.json()) as
    | HeliusParsedEnvelope[]
    | HeliusParsedEnvelope;

  const envelope = Array.isArray(result) ? result[0] : result;

  if (!envelope) return null;

  if (envelope.parserStatus !== "OK") {
    console.warn(
      `[Helius] Could not parse ${signature}:`,
      envelope.parserError ?? envelope.parserStatus
    );
    return null;
  }

  const tx = envelope.parsed;

  if (!tx) return null;

  const summary = tx.summary;

  // Only accept transactions classified as swaps.
  if (summary?.type?.toLowerCase() !== "swap") {
    return null;
  }

  const parsedData = summary.parsedData;

  if (!parsedData) return null;

  const inputMint = parsedData.input_mint;
  const outputMint = parsedData.output_mint;

  // Only copy SOL -> token purchases.
  if (inputMint !== settings.wrappedSolMint) {
    return null;
  }

  if (
    !outputMint ||
    outputMint === settings.wrappedSolMint
  ) {
    return null;
  }

  return {
    sourceSignature: signature,
    tokenMint: outputMint,
    sourceDescription:
      summary.description ?? `${parsedData.protocol ?? "DEX"} swap`,
  };
}