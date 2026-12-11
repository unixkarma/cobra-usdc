import "server-only";

const BASE = "https://pro-api.coingecko.com/api/v3";

/** Error de CoinGecko con su código HTTP (404 = no conoce ese token; 429/5xx = reintentar). */
export class CgError extends Error {
  constructor(public status: number, path: string) {
    super(`CoinGecko ${status} en ${path.split("?")[0]}`);
  }
}

async function cg<T>(path: string, revalidateSeconds = 30): Promise<T> {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw new Error("[config] Falta COINGECKO_API_KEY");
  const get = () =>
    fetch(`${BASE}${path}`, {
      headers: { "x-cg-pro-api-key": key, accept: "application/json" },
      next: { revalidate: revalidateSeconds },
      signal: AbortSignal.timeout(6000),
    });
  let res = await get().catch(() => null);
  // Un reintento corto ante fallas de red, 429 o 5xx; un 404 no se reintenta.
  if (!res || res.status === 429 || res.status >= 500) {
    await new Promise((r) => setTimeout(r, 300 + Math.random() * 500));
    res = await get();
  }
  if (!res.ok) throw new CgError(res.status, path);
  return res.json() as Promise<T>;
}

/**
 * Stablecoins reguladas, por dirección (nunca por nombre). Su emisor puede congelar saldos por orden
 * legal y sus grandes tenedores son tesorerías y exchanges: eso se informa, no se trata como estafa.
 * PYUSD y USDG no están porque su emisor puede además mover los tokens de cualquier cuenta.
 */
export const REGULATED_STABLES: Record<string, { symbol: string; issuer: string; peg: "usd" | "eur" }> = {
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: { symbol: "USDT", issuer: "Tether", peg: "usd" },
  HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr: { symbol: "EURC", issuer: "Circle", peg: "eur" },
};

/** Monedas locales que acepta un comercio. */
export const FIATS = {
  usd: "Dólar (USD)",
  mxn: "Peso mexicano (MXN)",
  cop: "Peso colombiano (COP)",
  pen: "Sol peruano (PEN)",
  clp: "Peso chileno (CLP)",
  ars: "Peso argentino (ARS)",
  brl: "Real brasileño (BRL)",
} as const;
export type Fiat = keyof typeof FIATS;
export const isFiat = (x: string): x is Fiat => Object.hasOwn(FIATS, x);

/** Cuántas unidades de moneda local vale 1 USD, según CoinGecko /exchange_rates. */
export async function fiatPerUsd(fiat: Fiat): Promise<number> {
  if (fiat === "usd") return 1;
  const data = await cg<{ rates: Record<string, { value: number }> }>("/exchange_rates", 300);
  const local = data.rates[fiat]?.value;
  const usd = data.rates.usd?.value;
  if (!local || !usd) throw new Error(`CoinGecko no tiene tasa para ${fiat}`);
  return local / usd;
}

/** Precio de un coin listado (p. ej. "solana", "usd-coin") en moneda local. */
export async function coinPrice(coinId: string, fiat: Fiat): Promise<number> {
  const data = await cg<Record<string, Record<string, number>>>(
    `/simple/price?ids=${encodeURIComponent(coinId)}&vs_currencies=${fiat}`,
    20,
  );
  const p = data[coinId]?.[fiat];
  if (!p) throw new Error(`Sin precio de ${coinId} en ${fiat}`);
  return p;
}

/** Precio histórico más cercano a un momento (segundos Unix), para el comprobante. */
export async function coinPriceAt(coinId: string, fiat: Fiat, unixSec: number): Promise<number | null> {
  const from = unixSec - 3600;
  const to = unixSec + 3600;
  const data = await cg<{ prices: [number, number][] }>(
    `/coins/${encodeURIComponent(coinId)}/market_chart/range?vs_currency=${fiat}&from=${from}&to=${to}`,
    3600,
  ).catch(() => null);
  if (!data?.prices?.length) return null;
  const target = unixSec * 1000;
  let best = data.prices[0];
  for (const p of data.prices) if (Math.abs(p[0] - target) < Math.abs(best[0] - target)) best = p;
  return best[1];
}

type TokenAttrs = {
  name: string;
  symbol: string;
  decimals: number;
  price_usd: string | null;
  total_reserve_in_usd: string | null;
  volume_usd?: { h24?: string };
  coingecko_coin_id: string | null;
};

type InfoAttrs = {
  gt_score: number | null;
  gt_verified?: boolean;
  mint_authority: string | null;
  freeze_authority: string | null;
  is_honeypot: string | null;
  holders?: { count?: number; distribution_percentage?: { top_10?: string } };
};

export type Light = "verde" | "amarillo" | "rojo";

export type TokenCheck = {
  mint: string;
  name: string;
  symbol: string;
  decimals: number;
  priceUsd: number;
  liquidityUsd: number;
  volume24hUsd: number;
  gtScore: number | null;
  top10Pct: number | null;
  mintAuthority: boolean;
  freezeAuthority: boolean;
  honeypot: boolean;
  light: Light;
  /** Razones en español simple, para alguien que nunca usó cripto. */
  reasons: string[];
};

/** Revisa un token de Solana con datos onchain de CoinGecko y le pone un semáforo. */
export async function checkToken(
  mint: string,
  paymentUsd: number,
  /** Lo leído en la cadena manda: CoinGecko no informa las autoridades de los tokens Token-2022. */
  chain?: { freezeAuthority: boolean; mintAuthority: boolean },
): Promise<TokenCheck> {
  const net = "/onchain/networks/solana/tokens";
  const stable = REGULATED_STABLES[mint];
  const [tok, info] = await Promise.all([
    cg<{ data: { attributes: TokenAttrs } }>(`${net}/${mint}`, 60),
    cg<{ data: { attributes: InfoAttrs } }>(`${net}/${mint}/info`, 300).catch(() => null),
  ]);
  const a = tok.data.attributes;
  const i = info?.data.attributes;

  const priceUsd = Number(a.price_usd ?? 0);
  const liquidityUsd = Number(a.total_reserve_in_usd ?? 0);
  const volume24hUsd = Number(a.volume_usd?.h24 ?? 0);
  const top10 = i?.holders?.distribution_percentage?.top_10;
  const top10Pct = top10 ? Number(top10) : null;
  const mintAuthority = chain?.mintAuthority ?? i?.mint_authority === "yes";
  const freezeAuthority = chain?.freezeAuthority ?? i?.freeze_authority === "yes";
  const honeypot = i?.is_honeypot === "yes";
  const gtScore = i?.gt_score ?? null;

  const red: string[] = [];
  // Si no pudimos leer la seguridad del token, se bloquea (falla en rojo, no en verde).
  if (!i) red.push("No pudimos revisar la seguridad de este token ahora. Paga con USDC o SOL.");
  const yellow: string[] = [];

  if (!priceUsd) red.push("No hay un precio confiable para este token.");
  if (honeypot) red.push("Está marcado como trampa: se puede comprar pero no vender.");
  if (stable) {
    if (freezeAuthority) yellow.push(`Su emisor (${stable.issuer}) puede congelar saldos, por ejemplo por una orden legal.`);
  } else {
    if (freezeAuthority) red.push("Su emisor puede congelar los saldos: el negocio podría quedarse sin poder usarlo.");
    if (mintAuthority) yellow.push("Su emisor todavía puede fabricar más tokens, y eso puede bajar su precio.");
  }
  if (liquidityUsd < 100_000) red.push(`Hay muy poca plata para cambiarlo (USD ${fmtUsd(liquidityUsd)}). El comercio podría no poder convertirlo a dólares.`);
  else if (liquidityUsd < 500_000) yellow.push(`Hay poca plata para cambiarlo (USD ${fmtUsd(liquidityUsd)}).`);
  if (paymentUsd > 0 && liquidityUsd > 0 && paymentUsd / liquidityUsd > 0.02)
    red.push("Este pago es demasiado grande para lo que se mueve este token: su precio se podría manipular o el negocio recibiría mucho menos al cambiarlo.");
  // En una stablecoin regulada los grandes tenedores son tesorerías y exchanges: no se mide.
  if (!stable && top10Pct !== null) {
    // Ese 10 % mezcla exchanges y pools: solo es rojo si además la confianza de CoinGecko es baja.
    const weak = gtScore === null || gtScore < 50;
    if (top10Pct > 80 && weak) red.push(`10 billeteras tienen el ${top10Pct.toFixed(0)} % del token: si venden, el precio se cae.`);
    else if (top10Pct > 50) yellow.push(`10 billeteras tienen el ${top10Pct.toFixed(0)} % del token (pueden ser exchanges o pools).`);
  }
  if (stable && priceUsd && stable.peg === "usd" && Math.abs(priceUsd - 1) > 0.01)
    red.push(`Debería valer 1 dólar y hoy vale USD ${priceUsd.toFixed(3)}: perdió su paridad.`);
  if (gtScore !== null && gtScore < 30) yellow.push(`Puntaje de confianza bajo (${gtScore.toFixed(0)} de 100).`);

  // Volatilidad: si CoinGecko lo tiene listado, mirar cuánto se movió en 24 h.
  if (a.coingecko_coin_id) {
    const mk = await cg<{ price_change_percentage_24h: number | null }[]>(
      `/coins/markets?vs_currency=usd&ids=${encodeURIComponent(a.coingecko_coin_id)}`,
      120,
    ).catch(() => []);
    const ch = mk[0]?.price_change_percentage_24h;
    if (typeof ch === "number" && Math.abs(ch) >= 10)
      yellow.push(`Su precio se movió ${ch > 0 ? "+" : ""}${ch.toFixed(1)} % en las últimas 24 horas.`);
  }
  // El comercio recibe este token, no dólares.
  yellow.push(
    stable
      ? `El negocio recibe ${stable.symbol}, no dólares en el banco: vale lo que su emisor (${stable.issuer}) respalde.`
      : `El negocio recibe ${a.symbol}, no dólares: si su precio baja, ese pago valdrá menos.`,
  );

  const light: Light = red.length ? "rojo" : yellow.length ? "amarillo" : "verde";
  const reasons = red.length ? red.concat(yellow) : yellow.length ? yellow : ["Tiene liquidez suficiente y no muestra señales de riesgo."];

  return {
    mint,
    name: a.name,
    symbol: a.symbol,
    decimals: a.decimals,
    priceUsd,
    liquidityUsd,
    volume24hUsd,
    gtScore,
    top10Pct,
    mintAuthority,
    freezeAuthority,
    honeypot,
    light,
    reasons,
  };
}

function fmtUsd(n: number) {
  return n.toLocaleString("es-EC", { maximumFractionDigits: 0 });
}
