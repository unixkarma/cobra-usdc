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

export default function Home() {
  const [form, setForm] = useState({ merchant: "", recipient: "", amount: "", fiat: "usd", concept: "" });
  const [acceptOther, setAcceptOther] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors([]);
    setLink(null);
    try {
      const res = await fetch("/api/charges", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...form, acceptOther, amount: Number(form.amount.replace(",", ".")) }),
      });
      const data = await res.json();
      if (!res.ok) return setErrors(data.errors ?? [data.error ?? "Algo falló"]);
      setCopied(false);
      setLink(`${window.location.origin}${data.path}`);
    } catch {
      setErrors(["No pudimos conectar. Revisa tu internet e intenta de nuevo."]);
    } finally {
      setBusy(false);
    }
  }

  const whatsapp = link
    ? `https://wa.me/?text=${encodeURIComponent(`Hola, este es el enlace para pagar "${form.concept || "tu pedido"}": ${link}`)}`
    : "#";

  return (
    <div className="wide grid w-full gap-10 lg:items-center lg:grid-cols-2 lg:gap-16">
      <header className="space-y-4">
        <h1 className="text-3xl font-semibold tracking-tight lg:text-5xl lg:leading-tight">Cobra en tu moneda. Recibe en Solana.</h1>
        <p className="text-violet-100/75 lg:text-lg">
          Pones el precio en dólares, pesos o soles. Tu cliente paga con la cripto que tenga, después de ver un semáforo
          que le avisa si ese token es riesgoso. Tú recibes el pago en tu billetera y un comprobante para tu contador.
        </p>
        <Doodle className="pt-6" />
      </header>

      <div className="space-y-6">
        <form onSubmit={submit} className="space-y-4 rounded-2xl border border-white/10 bg-white/5 shadow-xl shadow-black/20 backdrop-blur p-5">
          <label className="block space-y-1">
            <span className="text-sm font-medium">Nombre de tu negocio</span>
            <input className="field" value={form.merchant} onChange={set("merchant")} placeholder="Panadería La Esquina" />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-medium">Tu billetera de Solana (dirección pública)</span>
            <input className="field font-mono text-sm" value={form.recipient} onChange={set("recipient")} placeholder="7xKX…gAsU" />
            <span className="text-xs text-violet-200/60">Solo la dirección. Nunca pongas tu frase secreta en ningún sitio.</span>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-sm font-medium">Monto</span>
              <input className="field" inputMode="decimal" value={form.amount} onChange={set("amount")} placeholder="3.50" />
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
            <input className="field" value={form.concept} onChange={set("concept")} placeholder="2 cafés y un pan de yuca" />
            <span className="text-xs text-violet-200/60">
              No escribas datos personales: el enlace va firmado contra cambios, pero cualquiera que lo tenga puede leerlo.
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={acceptOther} onChange={(e) => setAcceptOther(e.target.checked)} />
            <span>
              Aceptar también otros tokens de Solana. Antes de pagar, el cliente ve un semáforo de riesgo con datos de CoinGecko,
              y los tokens peligrosos se bloquean. Ojo: recibirás ese token, no dólares.
            </span>
          </label>
          {errors.length > 0 && (
            <ul className="rounded-lg bg-red-500/10 p-3 text-sm text-red-200">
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
          <section className="space-y-3 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-5">
            <p className="font-medium">Listo. Mándale este enlace a tu cliente:</p>
            <p className="break-all rounded-lg bg-black/30 p-3 font-mono text-xs">{link}</p>
            <div className="flex flex-wrap gap-2">
              <button
                className="btn-ghost"
                onClick={async () => {
                  await navigator.clipboard.writeText(link);
                  setCopied(true);
                }}
              >
                {copied ? "Copiado" : "Copiar"}
              </button>
              <a className="btn-ghost" href={whatsapp} target="_blank" rel="noreferrer">
                Enviar por WhatsApp
              </a>
              <a className="btn" href={link}>
                Abrir la página de pago
              </a>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
