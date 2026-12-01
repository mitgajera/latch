import {
  createPhoenixClient,
  resolvePhoenixBuilderAddresses,
  type MarketResponse,
  type PhoenixInstructionClient,
} from "@ellipsis-labs/rise";
import { createSolanaRpc, getBase64Encoder, type Address } from "@solana/kit";

export const SOL_SYMBOL = "SOL";

export type PhoenixClient = ReturnType<typeof createPhoenixClient>;

export interface LatchPhoenixContext {
  rpcUrl: string;
  // Phoenix's HTTP API, for one-off requests that carry a user's own Phoenix sign-in.
  apiUrl: string;
  phoenix: PhoenixClient;
  instructions: PhoenixInstructionClient & {
    markets: { getMarket: (symbol: string) => Promise<MarketResponse> };
  };
}

export class AccountNotFoundError extends Error {
  constructor(readonly address: Address) {
    super(`account not found: ${address}`);
  }
}

export function createLatchPhoenixContext(
  rpcUrl: string,
  apiUrl = "https://perp-api.phoenix.trade",
): LatchPhoenixContext {
  const phoenix = createPhoenixClient({ apiUrl, rpcUrl, exchangeMetadata: { stream: false } });
  const rpc = createSolanaRpc(rpcUrl);
  const base64 = getBase64Encoder();

  const instructions: LatchPhoenixContext["instructions"] = {
    addresses: resolvePhoenixBuilderAddresses(),
    exchange: phoenix.exchange,
    fetchAccount: async (address: Address) => {
      const { value } = await rpc.getAccountInfo(address, { encoding: "base64" }).send();
      if (!value) throw new AccountNotFoundError(address);
      return { data: base64.encode(value.data[0]) };
    },
    markets: {
      getMarket: async () => {
        throw new Error("Latch orders must carry an explicit price limit");
      },
    },
  };

  return { rpcUrl, apiUrl, phoenix, instructions };
}
