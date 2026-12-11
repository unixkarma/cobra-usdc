"use client";

import { useState } from "react";
import { Doodle } from "./doodle";

const FIATS: [string, string][] = [
  ["usd", "Dólar (USD)"],
  ["mxn", "Peso mexicano (MXN)"],
  ["cop", "Peso colombiano (COP)"],
  ["pen", "Sol peruano (PEN)"],
  ["clp", "Peso chileno (CLP)"],
  ["ars", "Peso argentino (ARS)"],
  ["brl", "Real brasileño (BRL)"],
];

/**
 * Lee el monto como lo escribe la gente en Latinoamérica. "3,50", "3.50" y "1.234,50" son claros.
 * "15.000" o "1,500" son ambiguos (¿quince mil o quince?): se pregunta en vez de adivinar,
 * porque un error ahí cobra mil veces menos.
 */
function parseAmount(raw: string): { value: number } | { error: string } {
  const s = raw.replace(/\s/g, "");
  if (!s) return { error: "Escribe el monto." };
  if (/^\d{1,3}([.,]\d{3})+$/.test(s))
    return { error: `¿Quisiste decir ${s.replace(/[.,]/g, "")}? Escribe el monto sin separador de miles (por ejemplo 15000 o 3,50).` };
  let n = s;
  if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(s)) n = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(,\d{3})+\.\d{1,2}$/.test(s)) n = s.replace(/,/g, "");
  else if (/^\d+([.,]\d{1,2})?$/.test(s)) n = s.replace(",", ".");
  else return { error: "El monto no es válido. Usa solo números, por ejemplo 15000 o 3,50." };
  return { value: Number(n) };
}

type Link = { url: string; amountLabel: string; concept: string };

export default function Home() {
  const [form, setForm] = useState({ merchant: "", recipient: "", amount: "", fiat: "usd", concept: "" });
  const [acceptOther, setAcceptOther] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [link, setLink] = useState<Link | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  // Si cambia algo del formulario, el enlace anterior ya no corresponde: se oculta.
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setForm({ ...form, [k]: e.target.value });
    setLink(null);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErrors([]);
    setLink(null);
    const amount = parseAmount(form.amount);
    if ("error" in amount) return setErrors([amount.error]);
    setBusy(true);
    try {
      const res = await fetch("/api/charges", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...form, acceptOther, amount: amount.value }),
      });
      const data = await res.json().catch(() => null);
      if (res.status === 429) return setErrors(["Demasiados intentos seguidos. Espera un minuto y vuelve a intentar."]);
      if (!data) return setErrors(["El servidor tardó demasiado. Intenta de nuevo."]);
      if (!res.ok) return setErrors(data.errors ?? [data.error ?? "Algo falló"]);
      setCopied(false);
      setLink({ url: `${window.location.origin}${data.path}`, amountLabel: data.amountLabel, concept: data.concept });
    } catch {
      setErrors(["No pudimos conectar. Revisa tu internet e intenta de nuevo."]);
    } finally {
      setBusy(false);
    }
  }

  // El texto sale de lo que se firmó en el enlace, no de lo que diga ahora el formulario.
  const whatsapp = link
    ? `https://wa.me/?text=${encodeURIComponent(`Hola, este es el enlace para pagar "${link.concept}" (${link.amountLabel}): ${link.url}`)}`
    : "#";

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrors(["No se pudo copiar. Mantén presionado el enlace para copiarlo."]);
    }
  }

  return (
    <div className="wide grid w-full gap-10 lg:items-center lg:grid-cols-2 lg:gap-16">
      <header className="space-y-4">
        <h1 className="text-3xl font-semibold tracking-tight lg:text-5xl lg:leading-tight">Cobra en tu moneda. Recibe en Solana.</h1>
        <p className="text-violet-100/75 lg:text-lg">
          ¿Te piden pagar en cripto? Pon el precio en tu moneda, manda un enlace por WhatsApp y recibe el pago directo en tu
          billetera, con un comprobante para tu contador. Sin pasar direcciones a mano ni hacer cuentas. Antes de pagar, tu
          cliente ve un semáforo que le avisa si su token es riesgoso.
        </p>
        <Doodle className="pt-6" />
      </header>

      <div className="space-y-6">
        <form onSubmit={submit} className="space-y-4 rounded-2xl border border-white/10 bg-white/5 shadow-xl shadow-black/20 backdrop-blur p-5">
          <label className="block space-y-1">
            <span className="text-sm font-medium">Nombre de tu negocio</span>
            <input className="field" value={form.merchant} onChange={set("merchant")} placeholder="Carteras Eliana" />
            <span className="text-xs text-violet-200/60">Puede ser tu nombre comercial. Lo verá cualquiera que tenga el enlace.</span>
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-medium">Tu billetera de Solana (dirección pública)</span>
            <input
              className="field font-mono text-sm"
              value={form.recipient}
              onChange={set("recipient")}
              placeholder="7xKX…gAsU"
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
            />
            <span className="text-xs text-violet-200/60">
              Solo la dirección. Nunca pongas tu frase secreta en ningún sitio. Cobra no recibe ni guarda tu dinero: el pago
              va directo a esta billetera. Si la dirección está mal, el pago se pierde y nadie puede devolverlo.
            </span>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-sm font-medium">Monto</span>
              <input className="field" inputMode="decimal" value={form.amount} onChange={set("amount")} placeholder="3,50" />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium">Moneda</span>
              <select className="field" value={form.fiat} onChange={set("fiat")}>
                {FIATS.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-sm font-medium">Concepto</span>
            <input className="field" value={form.concept} onChange={set("concept")} placeholder="Cartera de cuero marrón" />
            <span className="text-xs text-violet-200/60">
              No escribas datos personales: el enlace va firmado contra cambios, pero cualquiera que lo tenga puede leerlo.
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={acceptOther} onChange={(e) => setAcceptOther(e.target.checked)} />
            <span>
              Aceptar también otros tokens de Solana. Antes de pagar, el cliente ve un semáforo de riesgo con datos de CoinGecko
              y de la red, y bloqueamos los tokens que no pasan esas revisiones automáticas. Ojo: recibirás ese token, no
              dólares.
            </span>
          </label>
          {errors.length > 0 && (
            <ul role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-200">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
          <button className="btn w-full" disabled={busy}>
            {busy ? "Creando…" : "Crear enlace de cobro"}
          </button>
        </form>

        {link && (
          <section role="status" className="space-y-3 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-5">
            <p className="text-sm text-violet-100/75">Vas a cobrar</p>
            <p className="text-3xl font-semibold">{link.amountLabel}</p>
            <p className="text-sm text-violet-100/75">por «{link.concept}». Mándale este enlace a tu cliente:</p>
            <p className="break-all rounded-lg bg-black/30 p-3 font-mono text-xs">{link.url}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-ghost" onClick={() => copy(link.url)}>
                {copied ? "Copiado" : "Copiar"}
              </button>
              <a className="btn-ghost" href={whatsapp} target="_blank" rel="noreferrer">
                Enviar por WhatsApp
              </a>
              <a className="btn" href={link.url}>
                Abrir la página de pago
              </a>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
