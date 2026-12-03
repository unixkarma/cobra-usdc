import type { Fiat, Light } from "./coingecko";
import type { Cluster } from "./cluster";

/** Lo que el comercio define. Viaja firmado en el enlace de cobro. */
export type Charge = {
  v: 1;
  merchant: string;
  recipient: string;
  amount: number;
  fiat: Fiat;
  concept: string;
  /** Si el comercio acepta tokens distintos de USDC y SOL (con semáforo). */
  acceptOther: boolean;
  createdAt: number;
};

/** Precio cerrado para un token concreto. Viaja firmado; vence en 10 minutos. */
export type Quote = {
  v: 1;
  charge: Charge;
  token: { symbol: string; name: string; mint: string | null; decimals: number };
  /** Monto a pagar en el token, como texto decimal (p. ej. "0.054321"). */
  amount: string;
  /** Monto en unidades mínimas del token (lamports, etc.). */
  amountRaw: string;
  /** Moneda local por 1 token, según CoinGecko. */
  rate: number;
  rateSource: string;
  quotedAt: number;
  expiresAt: number;
  reference: string;
  cluster: Cluster;
  light: Light;
  reasons: string[];
};
