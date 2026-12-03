import { isFiat } from "@/lib/coingecko";
import { seal } from "@/lib/sign";
import { isWalletAddress, parseAddress } from "@/lib/solana";
import type { Charge } from "@/lib/types";
import { clean } from "@/lib/policy";

/** El comercio crea un cobro: devuelve el enlace para mandárselo al cliente. */
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const merchant = clean(b.merchant, 60);
  const recipient = clean(b.recipient, 64);
  const concept = clean(b.concept, 80);
  const fiat = String(b.fiat ?? "usd").toLowerCase();
  const amount = Math.round(Number(b.amount) * 100) / 100;

  const errors: string[] = [];
  if (!merchant) errors.push("Escribe el nombre de tu negocio.");
  if (!parseAddress(recipient)) errors.push("La dirección de tu billetera de Solana no es válida.");
  else if (!isWalletAddress(recipient))
    errors.push("Eso parece una cuenta de token o de un programa, no tu billetera. Copia la dirección principal de tu billetera.");
  if (!isFiat(fiat)) errors.push("Moneda no soportada.");
  if (!(amount >= 0.01) || amount > 1_000_000_000) errors.push("El monto tiene que ser de al menos 0,01.");
  if (errors.length) return Response.json({ errors }, { status: 400 });

  const charge: Charge = {
    v: 1,
    merchant,
    recipient,
    amount,
    fiat: fiat as Charge["fiat"],
    concept: concept || "Pago",
    acceptOther: b.acceptOther === true,
    createdAt: Date.now(),
  };
  const token = seal("c", charge);
  return Response.json({ token, path: `/pagar/${token}` });
}
