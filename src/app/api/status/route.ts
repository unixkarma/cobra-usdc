import { open } from "@/lib/sign";
import { findPayment } from "@/lib/solana";
import type { Quote } from "@/lib/types";
import { GRACE_MS } from "@/lib/policy";

export const maxDuration = 20;

/** La página de pago pregunta cada pocos segundos si ya llegó el pago. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q") ?? "";
  let quote: Quote;
  try {
    quote = open<Quote>("q", q);
  } catch {
    return Response.json({ error: "Enlace no válido." }, { status: 400 });
  }
  try {
    const paid = await findPayment({
      reference: quote.reference,
      recipient: quote.charge.recipient,
      amountRaw: BigInt(quote.amountRaw),
      mint: quote.token.mint,
      from: quote.quotedAt,
      to: quote.expiresAt + GRACE_MS,
    });
    if (!paid) return Response.json({ paid: false, expired: Date.now() > quote.expiresAt + GRACE_MS });
    const late = paid.blockTime !== null && paid.blockTime * 1000 > quote.expiresAt + GRACE_MS;
    return Response.json({ paid: true, late, signature: paid.signature });
  } catch (e) {
    console.error(JSON.stringify({ r: "status", ref: quote.reference.slice(0, 8), err: (e as Error).message }));
    return Response.json({ paid: false, error: "No pudimos consultar la red ahora." }, { status: 503, headers: { "retry-after": "5" } });
  }
}
