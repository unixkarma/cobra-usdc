import BigNumber from "bignumber.js";
import { coinPriceAt } from "@/lib/coingecko";
import { fmtFiat, fmtToken, short } from "@/lib/format";
import { GRACE_MS } from "@/lib/policy";
import { open } from "@/lib/sign";
import { cluster, explorerAccount, explorerTx, knownByMint, verifySignature } from "@/lib/solana";
import type { Quote } from "@/lib/types";
import PrintButton from "./print-button";

export const metadata = { title: "Comprobante de pago · Cobra" };

const fmtDate = (ms: number) =>
  `${new Date(ms).toLocaleString("es-EC", { dateStyle: "long", timeStyle: "medium", timeZone: "UTC" })} (hora UTC)`;

/** "hace 3 minutos", "hace 2 días": lo primero que mira quien entrega el producto. */
function ago(ms: number) {
  const m = Math.max(0, Math.round(ms / 60_000));
  if (m < 1) return "hace menos de un minuto";
  if (m < 60) return `hace ${m} minuto${m === 1 ? "" : "s"}`;
  const h = Math.round(m / 60);
  if (h < 48) return `hace ${h} hora${h === 1 ? "" : "s"}`;
  return `hace ${Math.round(h / 24)} días`;
}

export default async function Recibo({ searchParams }: PageProps<"/recibo">) {
  const sp = await searchParams;
  const qs = typeof sp.q === "string" ? sp.q : "";
  const sig = typeof sp.sig === "string" ? sp.sig : "";

  let quote: Quote;
  try {
    quote = open<Quote>("q", qs);
  } catch {
    return <Problem text="El comprobante no es válido: el enlace está incompleto, alterado o es de otra red." />;
  }
  if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(sig)) return <Problem text="Falta la transacción del pago en el enlace." />;

  // Se pide exactamente la transacción del enlace y se vuelve a comprobar cada vez que se abre.
  const v = await verifySignature(sig, {
    reference: quote.reference,
    recipient: quote.charge.recipient,
    amountRaw: BigInt(quote.amountRaw),
    mint: quote.token.mint,
    from: quote.quotedAt,
    to: quote.expiresAt + GRACE_MS,
  }).catch((e) => {
    console.error(JSON.stringify({ r: "recibo", sig: sig.slice(0, 8), err: (e as Error).message }));
    return "error" as const;
  });
  if (v === "error") return <Problem text="La red de Solana no respondió. Recarga en unos segundos." />;
  if (!v) return <Problem text="Todavía no encontramos esta transacción finalizada en Solana. Espera unos segundos y recarga." />;

  const c = quote.charge;
  const net = cluster();
  const known = knownByMint(quote.token.mint, net);
  const late = v.blockTime !== null && v.blockTime * 1000 > quote.expiresAt + GRACE_MS;
  const marketAtPayment = known && v.blockTime ? await coinPriceAt(known.coinId, c.fiat, v.blockTime) : null;
  const receivedTokens = new BigNumber(v.received.toString()).shiftedBy(-quote.token.decimals).toFixed();
  const selfPay = v.sender === c.recipient || v.feePayer === c.recipient;
  const recibido = `+${fmtToken(receivedTokens)} ${quote.token.symbol}`;

  // Panel "Cómo lo verificamos": cada línea es algo que el servidor comprobó recién, con su prueba.
  const checks: { ok: boolean; text: React.ReactNode }[] = [
    { ok: true, text: "El enlace del cobro tiene su sello intacto: nadie cambió el monto, el token ni la billetera." },
    {
      ok: v.succeeded,
      text: (
        <>
          La transacción existe, no falló y está <b>finalizada</b> en Solana {net === "devnet" ? "devnet" : ""} (bloque{" "}
          {v.slot.toLocaleString("es-EC")}).{" "}
          <a className="underline" href={explorerTx(v.signature)} target="_blank" rel="noreferrer">
            Ver en Solscan
          </a>
        </>
      ),
    },
    ...(v.matchedBy === "monto"
      ? [
          {
            ok: true,
            text: "La billetera envió el pago sin la referencia de Solana Pay, así que lo identificamos por el monto exacto de esta cotización (con decimales únicos), pagado dentro del plazo.",
          },
          { ok: v.ourReferences === 0, text: "No lleva referencias de otros cobros." },
        ]
      : [
          { ok: v.hasReference, text: "Lleva la referencia única de este cobro." },
          {
            ok: v.ourReferences === 1,
            text: "Corresponde a una sola cotización: esta transacción no sirve para comprobar otro cobro. Revisa la fecha: este mismo comprobante se puede abrir más de una vez.",
          },
        ]),
    {
      ok: v.received >= BigInt(quote.amountRaw),
      text: (
        <>
          La billetera del negocio{" "}
          <a className="font-mono underline" href={explorerAccount(c.recipient)} target="_blank" rel="noreferrer">
            {short(c.recipient)}
          </a>{" "}
          recibió {recibido}
          {quote.token.mint ? (
            <>
              {" "}
              (token <span className="font-mono">{short(quote.token.mint)}</span>)
            </>
          ) : null}
          . Se pidieron {fmtToken(quote.amount)}.
        </>
      ),
    },
    {
      ok: !late,
      text: late
        ? "Se pagó después de que venció el precio fijo: la tasa acordada ya no corresponde al mercado."
        : "Se pagó dentro de los 10 minutos del precio fijo.",
    },
  ];
  const allOk = v.ok && !late;
  // Por monto no es prueba única: otra cotización con la misma terminación podría coincidir.
  const byAmount = v.matchedBy === "monto";
  // Un token que no es USDC ni SOL puede llamarse como quiera su creador (incluso "USDC").
  const nonStandard = !known && quote.token.mint !== null;

  // Antigüedad del pago, calculada al abrir la página: un comprobante viejo mostrado de nuevo se nota enseguida.
  // eslint-disable-next-line react-hooks/purity -- componente de servidor dinámico: la hora es la de cada apertura
  const ageMs = v.blockTime ? Date.now() - v.blockTime * 1000 : null;
  const old = ageMs !== null && ageMs > 60 * 60_000;

  const rows: [string, React.ReactNode][] = [
    ["Negocio (declarado)", c.merchant],
    ["Concepto", c.concept],
    ["Precio acordado", fmtFiat(c.amount, c.fiat)],
    ["Pagado con", `${fmtToken(quote.amount)} ${quote.token.symbol}${nonStandard ? " (token no estándar)" : ""}`],
    ...(quote.token.mint ? ([["Token (dirección)", <Mono key="m">{quote.token.mint}</Mono>]] as [string, React.ReactNode][]) : []),
    ["Tasa usada (cotización)", `1 ${quote.token.symbol} = ${fmtFiat(quote.rate, c.fiat)}`],
    ["Fuente de la tasa", quote.rateSource],
    ["Cotizado el", fmtDate(quote.quotedAt)],
    ["Pagado el", v.blockTime ? fmtDate(v.blockTime * 1000) : "—"],
  ];
  if (marketAtPayment)
    rows.push([
      "Precio de mercado al pagar",
      `1 ${quote.token.symbol} = ${fmtFiat(marketAtPayment, c.fiat)} (CoinGecko, dato más cercano a la hora del pago)`,
    ]);
  rows.push(
    ["Billetera del negocio", <Mono key="r">{c.recipient}</Mono>],
    ["Quién entregó el dinero", v.sender ? <Mono key="s">{v.sender}</Mono> : "—"],
    ["Pagó la comisión de red", <Mono key="p">{v.feePayer}</Mono>],
    ["Transacción", <Mono key="t">{v.signature}</Mono>],
    ["Red", net === "devnet" ? "Solana devnet (pruebas, sin valor real)" : "Solana"],
  );

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <p
          className={`text-sm font-medium ${allOk ? (byAmount || nonStandard ? "text-amber-300" : "text-emerald-300") : "text-red-300"}`}
        >
          {allOk
            ? byAmount
              ? "✓ Pago encontrado en Solana por su monto exacto: confírmalo en tu billetera"
              : "✓ Pago verificado en la red de Solana"
            : v.ok
              ? "⚠ Pago recibido fuera de plazo"
              : "✗ Este pago no cumple lo pedido"}
        </p>
        <h1 className="text-2xl font-semibold">Comprobante de pago</h1>
        <p className="text-sm text-violet-100/75">
          Respaldo para tu contabilidad. No es una factura electrónica. El nombre del negocio lo escribe quien crea el cobro:
          lo que garantiza este comprobante es el pago a la billetera indicada.
        </p>
      </header>

      {ageMs !== null && (
        <p
          className={`rounded-xl border p-4 text-center ${old ? "border-red-400/40 bg-red-500/15 text-red-100" : "border-white/10 bg-white/5"}`}
        >
          <span className="block text-2xl font-semibold">Pagado {ago(ageMs)}</span>
          {old && (
            <span className="mt-1 block text-sm">
              Este pago no es de ahora. Si te lo muestran para llevarse algo hoy, no lo aceptes sin revisar tu billetera.
            </span>
          )}
        </p>
      )}

      {allOk && byAmount && (
        <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-sm text-amber-100">
          La billetera del cliente quitó la referencia única del cobro, así que este pago se reconoció por su monto exacto.
          Eso no es prueba única: antes de entregar, revisa en tu billetera que este pago de {recibido} llegó a la hora
          indicada y que no lo usaste ya para otro comprobante.
        </p>
      )}

      {nonStandard && (
        <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-sm text-amber-100">
          ⚠ Token no estándar: no es USDC ni SOL, aunque su nombre diga «{quote.token.symbol}». Su nombre lo elige quien lo
          creó. Semáforo al cotizar: {quote.light}. Comprueba la dirección completa del token abajo.
        </p>
      )}

      {selfPay && (
        <p className="rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-200">
          ⚠ La billetera que pagó es la misma que cobró. Este comprobante no prueba que un cliente haya pagado a un negocio.
        </p>
      )}

      <section className="space-y-2 rounded-2xl border border-white/10 bg-white/5 shadow-xl shadow-black/20 backdrop-blur p-4">
        <h2 className="font-semibold">Cómo lo verificamos</h2>
        <p className="text-xs text-violet-200/60">Se comprueba de nuevo cada vez que abres esta página.</p>
        <ul className="space-y-2 text-sm">
          {checks.map((ch, i) => (
            <li key={i} className="flex gap-2">
              <span className={ch.ok ? "text-emerald-300" : "text-red-300"}>{ch.ok ? "✓" : "✗"}</span>
              <span>{ch.text}</span>
            </li>
          ))}
        </ul>
      </section>

      <dl className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-white/5 shadow-xl shadow-black/20 backdrop-blur">
        {rows.map(([k, val]) => (
          <div key={k} className="grid grid-cols-3 gap-3 px-4 py-3 text-sm">
            <dt className="text-violet-200/60">{k}</dt>
            <dd className="col-span-2">{val}</dd>
          </div>
        ))}
      </dl>

      <p className="text-xs text-violet-200/60">
        Los pagos en Solana son públicos y permanentes: cualquiera puede ver las billeteras y el monto. Una captura de
        pantalla no prueba nada: pide este enlace o mira tu billetera. Precios:{" "}
        <a className="underline" href="https://www.coingecko.com/en/api">Data by CoinGecko API</a>.
      </p>
      <PrintButton />
    </div>
  );
}

function Mono({ children }: { children: React.ReactNode }) {
  return <span className="break-all font-mono text-xs">{children}</span>;
}

function Problem({ text }: { text: string }) {
  return (
    <div className="space-y-2">
      <h1 className="text-2xl font-semibold">Comprobante</h1>
      <p className="text-violet-100/75">{text}</p>
    </div>
  );
}
