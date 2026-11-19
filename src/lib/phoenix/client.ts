import {
  createPhoenixClient,
  resolvePhoenixBuilderAddresses,
  type MarketResponse,
  type PhoenixInstructionClient,
} from "@ellipsis-labs/rise";
import { createSolanaRpc, type Address } from "@solana/kit";

export const PHOENIX_API_URL = "https://perp-api.phoenix.trade";
export const SOL_SYMBOL = "SOL";

export type PhoenixClient = ReturnType<typeof createPhoenixClient>;

export interface LatchPhoenixContext {
  phoenix: PhoenixClient;
  instructions: PhoenixInstructionClient & {
    markets: { getMarket: (symbol: string) => Promise<MarketResponse> };
  };
}

export function createLatchPhoenixContext(rpcUrl: string, apiUrl = PHOENIX_API_URL): LatchPhoenixContext {
  const phoenix = createPhoenixClient({ apiUrl, rpcUrl, exchangeMetadata: { stream: false } });
  const rpc = createSolanaRpc(rpcUrl);

  const fetchAccount = async (address: Address) => {
    const { value } = await rpc.getAccountInfo(address, { encoding: "base64" }).send();
    return value ? { data: Buffer.from(value.data[0], "base64") } : null;
  };

  return {
    phoenix,
    instructions: {
      addresses: resolvePhoenixBuilderAddresses(),
      exchange: phoenix.exchange,
      fetchAccount,
      markets: {
        getMarket: async () => {
          throw new Error("Latch orders must carry an explicit price limit");
        },
      },
    } as LatchPhoenixContext["instructions"],
  };
}
