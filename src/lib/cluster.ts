import "server-only";

export type Cluster = "mainnet-beta" | "devnet";

/** Red de Solana de este servidor. Va dentro del sello de cada enlace. */
export function cluster(): Cluster {
  return process.env.SOLANA_CLUSTER === "devnet" ? "devnet" : "mainnet-beta";
}
