import { randomInt } from "node:crypto";
import BigNumber from "bignumber.js";
import { checkToken, coinPrice, fiatPerUsd, type TokenCheck } from "@/lib/coingecko";
import { newReference, open, seal } from "@/lib/sign";
import { KNOWN, WSOL_MINT, cluster, mintSafety, parseAddress, solanaPayUrl } from "@/lib/solana";
import type { Charge, Quote } from "@/lib/types";

const QUOTE_MINUTES = 10;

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

  const pay = String(b.pay ?? "").trim();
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
        // Liquidez de SOL según CoinGecko onchain; la concentración de wSOL no dice nada de SOL, así que no se usa.
        const sol = await checkToken(WSOL_MINT, paymentUsd);
        check = {
          ...sol,
          light: "verde",
          reasons: [
            `Es la moneda principal de Solana: hay USD ${Math.round(sol.liquidityUsd / 1e6).toLocaleString("es-EC")} millones para cambiarla.`,
            "Su precio sube y baja durante el día. El precio queda fijo por 10 minutos.",
          ],
        };
      }
    } else {
      if (!charge.acceptOther)
        return Response.json({ error: "Este negocio solo acepta USDC o SOL." }, { status: 400 });
      if (!parseAddress(pay)) return Response.json({ error: "Esa dirección de token no es válida." }, { status: 400 });
      if (c !== "mainnet-beta")
        return Response.json({ error: "En devnet solo se puede pagar con USDC o SOL." }, { status: 400 });

      // Dos revisiones independientes: CoinGecko (mercado) y la cadena (cómo está hecho el token).
      const [cg, chain] = await Promise.all([checkToken(pay, paymentUsd), mintSafety(pay)]);
      check = cg;
      if (!chain.ok) {
        check = { ...cg, light: "rojo", reasons: [...chain.problems, ...cg.reasons] };
      }
      // Un token cualquiera puede llamarse "USDC": si imita a USDC o SOL sin serlo, se bloquea.
      const sym = (cg.symbol ?? "").trim().toUpperCase();
      const realMints = [KNOWN.USDC.mint?.[c], WSOL_MINT];
      if (["USDC", "SOL", "WSOL"].includes(sym) && !realMints.includes(pay))
        check = { ...check, light: "rojo", reasons: [`Se hace llamar ${cg.symbol} pero no es el ${cg.symbol} real: es una imitación.`, ...check.reasons] };
      if (check.light === "rojo") return Response.json({ blocked: true, check }, { status: 422 });
      rate = check.priceUsd / usdPerFiat;
      rateSource = "CoinGecko onchain (precio en pools de Solana) + /exchange_rates";
      // Los decimales salen de la cadena, no de un tercero.
      token = { symbol: check.symbol, name: check.name, mint: pay, decimals: chain.decimals ?? check.decimals };
    }

    if (!(rate > 0)) return Response.json({ error: "No hay precio para ese token ahora." }, { status: 502 });

    // Redondeo hacia arriba para que el comercio nunca reciba de menos.
    const shown = Math.min(token.decimals, 6);
    // Más 1–99 unidades al azar en el último decimal: hace único el monto, para reconocer el pago
    // aunque la billetera quite la referencia (en SOL son menos de 0,0001 SOL).
    const salt = new BigNumber(randomInt(1, 100)).shiftedBy(-shown);
    const amount = new BigNumber(charge.amount).div(rate).decimalPlaces(shown, BigNumber.ROUND_UP).plus(salt);
    const amountRaw = amount.shiftedBy(token.decimals).integerValue(BigNumber.ROUND_UP);
    if (!amountRaw.gt(0)) return Response.json({ error: "El monto es demasiado chico para ese token." }, { status: 400 });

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
      reasons: check?.reasons ?? ["Es una moneda estable atada al dólar."],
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
    console.error("[quote]", (e as Error).message);
    return Response.json({ error: "No pudimos consultar el precio ahora. Intenta de nuevo en unos segundos." }, { status: 502 });
  }
}
