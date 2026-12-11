import { open } from "@/lib/sign";
import type { Charge } from "@/lib/types";
import Checkout from "./checkout";
import { fmtFiat } from "@/lib/format";
import type { Metadata } from "next";

/** La vista previa del enlace (WhatsApp, Discord) dice a quién se paga y cuánto, no la portada genérica. */
export async function generateMetadata({ params }: PageProps<"/pagar/[token]">): Promise<Metadata> {
  const { token } = await params;
  try {
    const c = open<Charge>("c", token);
    const title = `Pago a ${c.merchant} · Cobra`;
    const description = `Cobro de ${fmtFiat(c.amount, c.fiat)}. Paga con USDC o SOL en Solana.`;
    return { title, description, robots: { index: false, follow: false }, openGraph: { title, description, url: undefined } };
  } catch {
    return { title: "Enlace de pago no válido · Cobra", robots: { index: false, follow: false } };
  }
}

export default async function PagarPage({ params }: PageProps<"/pagar/[token]">) {
  const { token } = await params;
  let charge: Charge;
  try {
    charge = open<Charge>("c", token);
  } catch {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">Este enlace no es válido</h1>
        <p className="text-violet-100/75">Puede estar incompleto o alterado. Pídele al negocio que te lo vuelva a mandar.</p>
      </div>
    );
  }
  return <Checkout chargeToken={token} charge={charge} />;
}
