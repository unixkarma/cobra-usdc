"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import type { Charge, Quote } from "@/lib/types";
import { fmtFiat, fmtToken, LIGHT_STYLE, short } from "@/lib/format";
import { PAGO_ACTIVO } from "../../home-logo";

type Check = { light: "verde" | "amarillo" | "rojo"; reasons: string[]; symbol: string; name: string };
type QuoteRes = { quote: string; details: Quote; url: string; check: Check | null };

/** Vencimiento medido con el reloj de este dispositivo: dura lo mismo aunque su hora esté corrida. */
const localDeadline = (d: Quote) => Date.now() + (d.expiresAt - d.quotedAt);

const SEMAFORO_NOTE =
  "Revisión automática con datos de CoinGecko y de la red Solana en este momento. Puede equivocarse: la decisión de pagar es tuya.";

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
  const [netError, setNetError] = useState(false);
  // Se dejó de buscar el pago (mucho después del vencimiento); el cliente puede pedir otra búsqueda.
  const [gaveUp, setGaveUp] = useState(false);
  const [retry, setRetry] = useState(0);
  // Vencimiento según el reloj de este dispositivo (por si su hora está corrida respecto del servidor).
  const [deadline, setDeadline] = useState(0);
  // Número del último pedido de precio: si llega tarde la respuesta de uno anterior, se descarta.
  const lastQuote = useRef(0);
  const router = useRouter();

  async function quote(pay: string) {
    setChoice(pay);
    setLoading(true);
    setError(null);
    setBlocked(null);
    setQ(null);
    setQr(null);
    setAccepted(false);
    setNetError(false);
    setGaveUp(false);
    const id = ++lastQuote.current;
    try {
      const res = await fetch("/api/quote", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ charge: chargeToken, pay }),
      });
      const data = await res.json().catch(() => null);
      if (id !== lastQuote.current) return;
      if (res.status === 429) return setError("Demasiados intentos seguidos. Espera un minuto y vuelve a intentar.");
      if (!data) return setError("El servidor tardó demasiado. Intenta de nuevo.");
      if (res.status === 422 && data.blocked) return setBlocked(data.check);
      if (!res.ok) return setError(data.error ?? "No se pudo calcular el precio.");
      setDeadline(localDeadline(data.details));
      setQ(data);
      if (data.details.light === "verde") setAccepted(true);
    } catch {
      if (id === lastQuote.current) setError("No pudimos conectar. Revisa tu internet e intenta de nuevo.");
    } finally {
      if (id === lastQuote.current) setLoading(false);
    }
  }

  // Avisa al logo de inicio que hay un precio fijo activo, para que pida confirmación antes de salir.
  useEffect(() => {
    if (!q) return;
    document.documentElement.dataset[PAGO_ACTIVO] = "1";
    return () => {
      delete document.documentElement.dataset[PAGO_ACTIVO];
    };
  }, [q]);

  // QR cuando hay cotización aceptada
  useEffect(() => {
    if (!q || !accepted) return;
    let ignore = false;
    QRCode.toDataURL(q.url, { width: 320, margin: 1 })
      .then((u) => !ignore && setQr(u))
      .catch(() => !ignore && setError("No pudimos dibujar el código QR. Usa el botón «Abrir en mi billetera»."));
    return () => {
      ignore = true;
    };
  }, [q, accepted]);

  // Reloj para el vencimiento: solo corre cuando hay un precio fijo.
  useEffect(() => {
    if (!q) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [q]);

  // Preguntar si ya llegó el pago
  useEffect(() => {
    if (!q || !accepted) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let fails = 0;
    // Después de 10 minutos del vencimiento se deja de buscar (con un botón para buscar de nuevo).
    const giveUpAt = Date.now() + (q.details.expiresAt - q.details.quotedAt) + 12 * 60_000;
    const tick = async () => {
      clearTimeout(timer);
      if (stop) return;
      if (Date.now() > giveUpAt) return setGaveUp(true);
      let wait = 4000;
      try {
        const res = await fetch(`/api/status?q=${encodeURIComponent(q.quote)}`);
        const data = await res.json().catch(() => ({}));
        if (stop) return;
        if (data.paid) {
          router.push(`/recibo?q=${encodeURIComponent(q.quote)}&sig=${data.signature}`);
          return;
        }
        if (res.ok) {
          fails = 0;
          setNetError(false);
          // Precio vencido: se sigue buscando por si el pago entró tarde, pero más despacio.
          if (data.expired) wait = 15000;
        } else {
          fails++;
          setNetError(true);
          const after = Number(res.headers.get("retry-after")) * 1000;
          wait = Math.max(after || 0, Math.min(30000, 4000 * 2 ** fails)) + Math.random() * 1000;
        }
      } catch {
        if (stop) return;
        fails++;
        setNetError(true);
        wait = Math.min(30000, 4000 * 2 ** fails) + Math.random() * 1000;
      }
      timer = setTimeout(tick, wait);
    };
    // Al volver a esta pestaña (por ejemplo, después de pagar en la app de la billetera) se pregunta enseguida.
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    tick();
    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [q, accepted, router, retry]);

  function searchAgain() {
    setGaveUp(false);
    setRetry((n) => n + 1);
  }

  const left = q ? Math.max(0, Math.floor((deadline - now) / 1000)) : 0;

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
            nunca te pedirá tu frase secreta ni te escribirá para cobrarte. Los pagos en Solana no se pueden revertir: Cobra
            no recibe el dinero, no cancela ni devuelve pagos. Cualquier devolución la acuerdas con el negocio.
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
              type="button"
              aria-pressed={choice === v}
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
              aria-label="Dirección del token (mint)"
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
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

      <div role="status" aria-live="polite">
        {loading && <p className="text-violet-200/60">Consultando precio y riesgo en CoinGecko…</p>}
      </div>
      {error && (
        <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-200">
          {error}
        </p>
      )}

      {blocked && (
        <section role="alert" className={`space-y-2 rounded-2xl border p-5 ${LIGHT_STYLE.rojo}`}>
          <p className="text-lg font-semibold">
            <span aria-hidden>🔴</span> <span className="sr-only">Riesgo alto: </span>No recomendamos pagar con{" "}
            {blocked.symbol}
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {blocked.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <p className="text-sm">Elige USDC o SOL para que el negocio reciba un pago que sí pueda usar.</p>
          <p className="text-xs opacity-75">{SEMAFORO_NOTE}</p>
        </section>
      )}

      {q && (
        <section className="space-y-4 rounded-2xl border border-white/10 bg-white/5 shadow-xl shadow-black/20 backdrop-blur p-5">
          <div className={`rounded-xl border p-3 text-sm ${LIGHT_STYLE[q.details.light]}`}>
            <p className="font-semibold">
              <span aria-hidden>{q.details.light === "verde" ? "🟢" : q.details.light === "amarillo" ? "🟡" : "🔴"}</span>{" "}
              <span className="sr-only">
                {q.details.light === "verde" ? "Riesgo bajo: " : q.details.light === "amarillo" ? "Riesgo medio: " : "Riesgo alto: "}
              </span>
              {q.details.token.name} ({q.details.token.symbol})
            </p>
            <ul className="mt-1 list-disc pl-5">
              {q.details.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            <p className="mt-2 text-xs opacity-75">{SEMAFORO_NOTE}</p>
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
            <div className="space-y-2 text-center">
              <button className="btn w-full" onClick={() => quote(choice!)}>
                El precio venció. Calcular de nuevo
              </button>
              <p className="text-xs text-violet-200/60">
                Si ya pagaste, no toques nada: seguimos buscando tu pago y te llevamos al comprobante.
              </p>
              {gaveUp && (
                <button type="button" className="btn-ghost" onClick={searchAgain}>
                  Buscar mi pago otra vez
                </button>
              )}
            </div>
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
              <div role="status" aria-live="polite" className="space-y-2">
                {gaveUp ? (
                  <button type="button" className="btn-ghost" onClick={searchAgain}>
                    Buscar mi pago otra vez
                  </button>
                ) : (
                  <p className="animate-pulse text-sm text-violet-200/60">Esperando el pago…</p>
                )}
                {netError && (
                  <p className="text-xs text-amber-200">
                    No pudimos consultar la red en este momento. Seguimos intentando. Si ya pagaste, tu pago queda registrado en
                    Solana aunque esta página todavía no lo muestre.
                  </p>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
