import { ConfigError } from "./http";

export interface ServerConfig {
  rpcUrl: string;
  builderFeeBps: bigint;
  slippageBps: bigint;
  reserveBufferBps: bigint;
}

function bpsFromEnv(name: string, fallback: bigint): bigint {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  if (!/^\d+$/.test(raw)) throw new ConfigError(`${name} must be a whole number of basis points`);
  const value = BigInt(raw);
  if (value > 10_000n) throw new ConfigError(`${name} must not exceed 10000`);
  return value;
}

export function serverConfig(): ServerConfig {
  const rpcUrl = process.env.SOLANA_RPC_URL;
  if (!rpcUrl) throw new ConfigError("SOLANA_RPC_URL is not set");
  return {
    rpcUrl,
    builderFeeBps: bpsFromEnv("LATCH_BUILDER_FEE_BPS", 0n),
    slippageBps: bpsFromEnv("LATCH_SLIPPAGE_BPS", 50n),
    reserveBufferBps: bpsFromEnv("LATCH_RESERVE_BUFFER_BPS", 2_000n),
  };
}
