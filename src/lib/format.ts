export const FIAT_LABEL: Record<string, string> = {
  usd: "USD",
  mxn: "MXN",
  cop: "COP",
  pen: "PEN",
  clp: "CLP",
  ars: "ARS",
  brl: "BRL",
};

export function fmtFiat(n: number, fiat: string) {
  const big = n >= 1000;
  return `${n.toLocaleString("es-EC", { minimumFractionDigits: big ? 0 : 2, maximumFractionDigits: big ? 0 : 2 })} ${FIAT_LABEL[fiat] ?? fiat.toUpperCase()}`;
}

export function fmtToken(s: string) {
  const [i, d] = s.split(".");
  return d ? `${Number(i).toLocaleString("es-EC")},${d}` : Number(i).toLocaleString("es-EC");
}

export const LIGHT_STYLE = {
  verde: "border-emerald-200 bg-emerald-50 text-emerald-900",
  amarillo: "border-amber-200 bg-amber-50 text-amber-900",
  rojo: "border-red-200 bg-red-50 text-red-900",
} as const;

/** Dirección abreviada: 7xKX…gAsU */
export function short(addr: string) {
  return addr.length > 12 ? `${addr.slice(0, 4)}…${addr.slice(-4)}` : addr;
}
