"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import type { Charge, Quote } from "@/lib/types";
import { fmtFiat, fmtToken, LIGHT_STYLE, short } from "@/lib/format";

type Check = { light: "verde" | "amarillo" | "rojo"; reasons: string[]; symbol: string; name: string };
type QuoteRes = { quote: string; details: Quote; url: string; check: Check | null };

export default function Checkout({ chargeToken, charge }: { chargeToken: string; charge: Charge }) {
  const [choice, setChoice] = useState<string | null>(null);
  const [other, setOther] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<Check | null>(null);
  const [q, setQ] = useState<QuoteRes | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const polling = useRef(false);
  const router = useRouter();

  async function quote(pay: string) {
    setChoice(pay);
    setLoading(true);
    setError(null);
    setBlocked(null);
    setQ(null);
    setQr(null);
    setAccepted(false);
    const res = await fetch("/api/quote", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ charge: chargeToken, pay }),
    });
    const data = await res.json();
    setLoading(false);
    if (res.status === 422 && data.blocked) return setBlocked(data.check);
    if (!res.ok) return setError(data.error ?? "No se pudo calcular el precio.");
    setQ(data);
    if (data.details.light === "verde") setAccepted(true);
  }

  // QR cuando hay cotización aceptada
  useEffect(() => {
    if (q && accepted) QRCode.toDataURL(q.url, { width: 320, margin: 1 }).then(setQr);
  }, [q, accepted]);

  // Reloj para el vencimiento
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Preguntar si ya llegó el pago
  useEffect(() => {
    if (!q || !accepted) return;
    polling.current = true;
    let stop = false;
    const tick = async () => {
      if (stop) return;
      try {
        const res = await fetch(`/api/status?q=${encodeURIComponent(q.quote)}`);
        const data = await res.json();
        if (data.paid) {
          router.push(`/recibo?q=${encodeURIComponent(q.quote)}&sig=${data.signature}`);
          return;
        }
      } catch {}
      setTimeout(tick, 3000);
    };
    tick();
    return () => {
      stop = true;
      polling.current = false;
    };
  }, [q, accepted, router]);

  const left = q ? Math.max(0, Math.floor((q.details.expiresAt - now) / 1000)) : 0;

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <p className="text-sm text-violet-200/60">Pago a</p>
        <h1 className="text-2xl font-semibold">{charge.merchant}</h1>
        <p className="text-violet-100/75">{charge.concept}</p>
        <p className="pt-2 text-4xl font-semibold tracking-tight">{fmtFiat(charge.amount, charge.fiat)}</p>
        <div className="mt-3 rounded-xl border border-white/10 bg-white/5 shadow-xl shadow-black/20 backdrop-blur p-3 text-sm">
          <p>
            Pagas a la billetera{" "}
            <a
              className="font-mono font-semibold underline"
              href={`https://solscan.io/account/${charge.recipient}`}
              target="_blank"
              rel="noreferrer"
              title={charge.recipient}
            >
              {short(charge.recipient)}
            </a>
          </p>
          <p className="mt-1 text-xs text-violet-200/60">
            Negocio no verificado: el nombre lo escribió quien creó este cobro. Si no esperabas este pago, no pagues. Cobra
            nunca te pedirá tu frase secreta.
          </p>
        </div>
      </header>

      <section className="space-y-3 rounded-2xl border border-white/10 bg-white/5 shadow-xl shadow-black/20 backdrop-blur p-5">
        <p className="font-medium">¿Con qué vas a pagar?</p>
        <div className="grid grid-cols-2 gap-2">
          {[
            ["USDC", "USDC", "dólar digital"],
            ["SOL", "SOL", "Solana"],
          ].map(([v, l, sub]) => (
            <button
              key={v}
              onClick={() => quote(v)}
              className={`rounded-xl border p-3 text-left ${choice === v ? "border-violet-400" : "border-white/15"}`}
            >
              <span className="block font-medium">{l}</span>
              <span className="text-xs text-violet-200/60">{sub}</span>
            </button>
          ))}
        </div>
        {charge.acceptOther && (
        <details className="text-sm" open={!!choice && choice !== "USDC" && choice !== "SOL"}>
          <summary className="cursor-pointer text-violet-100/75">Pagar con otro token de Solana</summary>
          <div className="mt-2 flex gap-2">
            <input
              className="field font-mono text-xs"
              placeholder="Dirección del token (mint)"
              value={other}
              onChange={(e) => setOther(e.target.value.trim())}
            />
            <button className="btn-ghost" disabled={!other} onClick={() => quote(other)}>
              Revisar
            </button>
          </div>
        </details>
        )}
      </section>

      {loading && <p className="text-violet-200/60">Consultando precio y riesgo en CoinGecko…</p>}
      {error && <p className="rounded-lg bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}

      {blocked && (
        <section className={`space-y-2 rounded-2xl border p-5 ${LIGHT_STYLE.rojo}`}>
          <p className="text-lg font-semibold">🔴 No recomendamos pagar con {blocked.symbol}</p>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {blocked.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <p className="text-sm">Elige USDC o SOL para que el negocio reciba un pago que sí pueda usar.</p>
        </section>
      )}

      {q && (
        <section className="space-y-4 rounded-2xl border border-white/10 bg-white/5 shadow-xl shadow-black/20 backdrop-blur p-5">
          <div className={`rounded-xl border p-3 text-sm ${LIGHT_STYLE[q.details.light]}`}>
            <p className="font-semibold">
              {q.details.light === "verde" ? "🟢" : q.details.light === "amarillo" ? "🟡" : "🔴"} {q.details.token.name} (
              {q.details.token.symbol})
            </p>
            <ul className="mt-1 list-disc pl-5">
              {q.details.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </div>

          <div>
            <p className="text-sm text-violet-200/60">Vas a pagar</p>
            <p className="text-3xl font-semibold">
              {fmtToken(q.details.amount)} {q.details.token.symbol}
            </p>
            <p className="text-xs text-violet-200/60">
              1 {q.details.token.symbol} = {fmtFiat(q.details.rate, charge.fiat)} · precio fijo por{" "}
              {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} min
            </p>
          </div>

          {!accepted ? (
            <button className="btn w-full" onClick={() => setAccepted(true)}>
              Entiendo el riesgo, quiero pagar igual
            </button>
          ) : left === 0 ? (
            <button className="btn w-full" onClick={() => quote(choice!)}>
              El precio venció. Calcular de nuevo
            </button>
          ) : (
            <div className="space-y-3 text-center">
              {qr && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={qr} alt="Código QR de Solana Pay" className="mx-auto h-64 w-64 rounded-xl bg-white p-2" />
              )}
              <p className="text-xs text-violet-200/60">
                Tu billetera debe mostrar como destino <span className="font-mono">{short(charge.recipient)}</span>. Si muestra
                otra dirección, no firmes.
              </p>
              <p className="text-sm text-violet-100/75">
                Escanéalo con Phantom, Solflare o tu billetera de Solana. En el celular también puedes tocar el botón.
              </p>
              <a className="btn w-full" href={q.url}>
                Abrir en mi billetera
              </a>
              <p className="animate-pulse text-sm text-violet-200/60">Esperando el pago…</p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
