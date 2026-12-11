import { randomInt } from "node:crypto";
import BigNumber from "bignumber.js";
import { CgError, checkToken, coinPrice, fiatPerUsd, type TokenCheck } from "@/lib/coingecko";
import { newReference, open, seal } from "@/lib/sign";
import { KNOWN, WSOL_MINT, cluster, mintSafety, parseAddress, solanaPayUrl } from "@/lib/solana";
import type { Charge, Quote } from "@/lib/types";

const QUOTE_MINUTES = 10;
export const maxDuration = 20;

/** Tokens que más se imitan: si otro token usa su símbolo sin ser el real, se bloquea. */
const IMITATED: Record<string, string[]> = {
  USDC: ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"],
  SOL: ["So11111111111111111111111111111111111111112"],
  WSOL: ["So11111111111111111111111111111111111111112"],
  USDT: ["Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"],
  PYUSD: ["2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo"],
  USDG: ["2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH"],
  EURC: ["HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr"],
};

/**
 * El cliente elige con qué token paga. Se revisa el token con CoinGecko y en la cadena,
 * se fija el precio por 10 minutos y se arma el enlace de Solana Pay.
 */
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  let charge: Charge;
  try {
    charge = open<Charge>("c", String(b.charge ?? ""));
  } catch {
    return Response.json({ error: "El enlace de cobro no es válido." }, { status: 400 });
  }

  let pay = String(b.pay ?? "").trim();
  // Pegar la dirección de SOL envuelto es pagar con SOL: así el negocio no queda con wSOL sin desenvolver.
  if (pay === WSOL_MINT) pay = "SOL";
  const c = cluster();

  try {
    const usdPerFiat = 1 / (await fiatPerUsd(charge.fiat));
    const paymentUsd = charge.amount * usdPerFiat;

    let token: Quote["token"];
    let rate: number;
    let rateSource: string;
    let check: TokenCheck | null = null;

    if (pay === "USDC" || pay === "SOL") {
      const k = KNOWN[pay];
      rate = await coinPrice(k.coinId, charge.fiat);
      rateSource = `CoinGecko /simple/price (${k.coinId})`;
      token = { symbol: k.symbol, name: k.name, mint: k.mint ? k.mint[c] : null, decimals: k.decimals };
      if (pay === "SOL") {
        // La liquidez de SOL es solo un dato para mostrar: si CoinGecko onchain falla, SOL se puede pagar igual.
        const sol = await checkToken(WSOL_MINT, paymentUsd).catch(() => null);
        const liq = sol?.liquidityUsd
          ? `hay USD ${Math.round(sol.liquidityUsd / 1e6).toLocaleString("es-EC")} millones para cambiarla.`
          : "tiene mucha liquidez para cambiarla.";
        check = {
          ...(sol ?? { mint: WSOL_MINT, name: "Solana", symbol: "SOL", decimals: 9, priceUsd: 0, liquidityUsd: 0, volume24hUsd: 0, gtScore: null, top10Pct: null, mintAuthority: false, freezeAuthority: false, honeypot: false }),
          light: "verde",
          reasons: [
            `Es la moneda principal de Solana: ${liq}`,
            "El monto a pagar queda fijo 10 minutos. Después, el valor del SOL que recibe el negocio sigue subiendo o bajando.",
          ],
        };
      }
    } else {
      if (!charge.acceptOther)
        return Response.json({ error: "Este negocio solo acepta USDC o SOL." }, { status: 400 });
      if (!parseAddress(pay)) return Response.json({ error: "Esa dirección de token no es válida." }, { status: 400 });
      if (c !== "mainnet-beta")
        return Response.json({ error: "En devnet solo se puede pagar con USDC o SOL." }, { status: 400 });

      // Dos revisiones: la cadena (cómo está hecho el token, quién lo controla) y CoinGecko (mercado).
      const chain = await mintSafety(pay);
      if (chain.decimals === null) {
        const red = { mint: pay, name: "Token", symbol: "?", decimals: 0, priceUsd: 0, liquidityUsd: 0, volume24hUsd: 0, gtScore: null, top10Pct: null, mintAuthority: false, freezeAuthority: false, honeypot: false, light: "rojo" as const, reasons: chain.problems };
        return Response.json({ blocked: true, check: red }, { status: 422 });
      }
      let cg: TokenCheck;
      try {
        cg = await checkToken(pay, paymentUsd, chain);
      } catch (e) {
        if (!(e instanceof CgError && e.status === 404)) throw e;
        const red = { mint: pay, name: "Token", symbol: "?", decimals: chain.decimals, priceUsd: 0, liquidityUsd: 0, volume24hUsd: 0, gtScore: null, top10Pct: null, mintAuthority: chain.mintAuthority, freezeAuthority: chain.freezeAuthority, honeypot: false, light: "rojo" as const, reasons: ["No encontramos este token en ningún mercado de CoinGecko: no hay un precio confiable. Paga con USDC o SOL.", ...chain.problems] };
        return Response.json({ blocked: true, check: red }, { status: 422 });
      }
      check = chain.ok
        ? { ...cg, light: cg.light === "verde" && chain.warnings.length ? "amarillo" : cg.light, reasons: [...chain.warnings, ...cg.reasons] }
        : { ...cg, light: "rojo", reasons: [...chain.problems, ...chain.warnings, ...cg.reasons] };
      // Un token cualquiera puede llamarse "USDC": si imita a un token conocido sin serlo, se bloquea.
      const sym = (cg.symbol ?? "").trim().toUpperCase();
      if (IMITATED[sym] && !IMITATED[sym].includes(pay))
        check = { ...check, light: "rojo", reasons: [`Se hace llamar ${cg.symbol} pero no es el ${cg.symbol} real: es una imitación.`, ...check.reasons] };
      // Con pocos decimales, el ajuste que hace único el monto costaría demasiado: mejor no ofrecerlo.
      if (check.light !== "rojo" && chain.decimals < 4)
        check = { ...check, light: "rojo", reasons: ["Este token tiene muy pocos decimales para identificar el pago con seguridad. Paga con USDC o SOL.", ...check.reasons] };
      if (check.light === "rojo") return Response.json({ blocked: true, check }, { status: 422 });
      rate = check.priceUsd / usdPerFiat;
      rateSource = "CoinGecko onchain (precio en pools de Solana) + /exchange_rates";
      // Los decimales salen de la cadena, no de un tercero.
      token = { symbol: check.symbol, name: check.name, mint: pay, decimals: chain.decimals ?? check.decimals };
    }

    if (!(rate > 0)) return Response.json({ error: "No hay precio para ese token ahora." }, { status: 502 });

    // Redondeo hacia arriba para que el comercio nunca reciba de menos.
    const shown = Math.min(token.decimals, 6);
    const base = new BigNumber(charge.amount).div(rate).decimalPlaces(shown, BigNumber.ROUND_UP);
    // Más un ajuste al azar en unidades mínimas que vale menos de 1 centavo de dólar: hace único el monto,
    // para reconocer el pago aunque la billetera quite la referencia. Hasta 10.000 variantes (antes 99),
    // así que dos cotizaciones casi nunca coinciden y forzar una coincidencia cuesta miles de pedidos.
    const tokenUsd = rate * usdPerFiat;
    const maxSalt = Math.min(9_999, Math.floor(new BigNumber(0.01).div(tokenUsd).shiftedBy(token.decimals).toNumber()));
    if (!(maxSalt >= 100))
      return Response.json({ error: "Ese token vale demasiado por unidad para identificar el pago. Paga con USDC o SOL." }, { status: 400 });
    const amountRaw = base.shiftedBy(token.decimals).integerValue(BigNumber.ROUND_UP).plus(randomInt(1, maxSalt + 1));
    const amount = amountRaw.shiftedBy(-token.decimals);

    const now = Date.now();
    const quote: Quote = {
      v: 1,
      charge,
      token,
      amount: amount.toFixed(),
      amountRaw: amountRaw.toFixed(),
      rate,
      rateSource,
      quotedAt: now,
      expiresAt: now + QUOTE_MINUTES * 60_000,
      reference: newReference(),
      cluster: c,
      light: check?.light ?? "verde",
      reasons: check?.reasons ?? [
        "Moneda estable emitida por Circle: busca valer 1 dólar. No es un dólar bancario y su emisor puede congelar saldos por orden legal.",
      ],
    };

    const url = solanaPayUrl({
      recipient: charge.recipient,
      amount: quote.amount,
      splToken: token.mint,
      reference: quote.reference,
      label: charge.merchant,
      message: charge.concept,
    });

    return Response.json({ quote: seal("q", quote), details: quote, url, check });
  } catch (e) {
    console.error(JSON.stringify({ r: "quote", pay: pay.slice(0, 8), fiat: charge.fiat, err: (e as Error).message }));
    return Response.json(
      { error: "No pudimos consultar el precio ahora. Intenta de nuevo en unos segundos." },
      { status: 503, headers: { "retry-after": "5" } },
    );
  }
}
