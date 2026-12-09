"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

/** La página de pago marca aquí si hay un precio fijo activo (ver checkout.tsx). */
export const PAGO_ACTIVO = "pagoActivo";

/**
 * Logo fijo abajo a la izquierda que lleva a la portada.
 * En medio de un pago pide confirmación; en el comprobante y en el resto, va directo.
 */
export function HomeLogo() {
  const router = useRouter();
  const pathname = usePathname();
  const [confirmar, setConfirmar] = useState(false);

  useEffect(() => {
    if (!confirmar) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setConfirmar(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmar]);

  function irAlInicio(e: React.MouseEvent) {
    const enPago = pathname.startsWith("/pagar/") && document.documentElement.dataset[PAGO_ACTIVO] === "1";
    if (!enPago) return; // el Link navega directo (comprobante, portada, etc.)
    e.preventDefault();
    setConfirmar(true);
  }

  return (
    <>
      <Link
        href="/"
        onClick={irAlInicio}
        aria-label="Ir al inicio de Cobra"
        title="Ir al inicio"
        className="fixed bottom-4 left-4 z-40 rounded-xl shadow-lg shadow-black/40 ring-1 ring-white/15 transition hover:scale-105 hover:ring-violet-300/60 focus-visible:outline-2 focus-visible:outline-violet-300 print:hidden"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon.svg" alt="" width={44} height={44} className="block h-11 w-11 rounded-xl" />
      </Link>

      {confirmar && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-5 backdrop-blur-sm print:hidden"
          onClick={() => setConfirmar(false)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="salir-titulo"
            aria-describedby="salir-texto"
            className="w-full max-w-sm space-y-4 rounded-2xl border border-white/10 bg-[#140a26] p-5 shadow-xl shadow-black/40"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="salir-titulo" className="text-lg font-semibold">
              ¿Salir del pago?
            </h2>
            <p id="salir-texto" className="text-sm text-violet-100/75">
              Si ya pagaste, quédate: esta página está esperando la confirmación de la red para mostrarte el comprobante.
              Si sales, se pierde el precio fijo y tendrás que volver a abrir el enlace.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row-reverse">
              <button className="btn w-full" autoFocus onClick={() => setConfirmar(false)}>
                Seguir en el pago
              </button>
              <button
                className="btn-ghost w-full"
                onClick={() => {
                  setConfirmar(false);
                  router.push("/");
                }}
              >
                Salir al inicio
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
