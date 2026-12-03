import { open } from "@/lib/sign";
import type { Charge } from "@/lib/types";
import Checkout from "./checkout";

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
