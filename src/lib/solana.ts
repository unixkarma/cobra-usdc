import "server-only";
import { Connection, PublicKey, clusterApiUrl, type ParsedTransactionWithMeta } from "@solana/web3.js";
import { cluster, type Cluster } from "./cluster";
import { isOurReference } from "./sign";

export { cluster, type Cluster };

/**
 * Con Alpenglow (mainnet desde el 21-oct-2026) "confirmed" y "finalized" apuntan al mismo
 * bloque finalizado, así que usamos "finalized": el comprobante ya no se puede revertir.
 */
const COMMITMENT = "finalized" as const;

let conn: Connection | null = null;

/**
 * Una sola conexión por instancia, con tiempo límite por pedido y sin los reintentos automáticos
 * de web3.js ante un 429 (esperan hasta 7,5 s y dejan colgada la página).
 */
export function connection() {
  conn ??= new Connection(process.env.SOLANA_RPC_URL || clusterApiUrl(cluster()), {
    commitment: COMMITMENT,
    disableRetryOnRateLimit: true,
    fetch: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(8000) }),
  });
  return conn;
}

let pub: Connection | null = null;
function publicConnection() {
  pub ??= new Connection(clusterApiUrl(cluster()), {
    commitment: COMMITMENT,
    disableRetryOnRateLimit: true,
    fetch: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(8000) }),
  });
  return pub;
}

/** Una transacción finalizada no cambia: se guarda para no volver a pedirla en cada consulta. */
const txCache = new Map<string, ParsedTransactionWithMeta | null>();
async function getTx(c: Connection, signature: string) {
  if (txCache.has(signature)) return txCache.get(signature)!;
  const tx = await c.getParsedTransaction(signature, { maxSupportedTransactionVersion: 0, commitment: COMMITMENT });
  if (tx) {
    if (txCache.size > 2000) txCache.delete(txCache.keys().next().value!);
    txCache.set(signature, tx);
  }
  return tx;
}

/** Tokens que se ofrecen como botones. "SOL" se paga nativo (sin mint). */
export const KNOWN = {
  USDC: {
    symbol: "USDC",
    name: "USD Coin",
    coinId: "usd-coin",
    decimals: 6,
    mint: {
      "mainnet-beta": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      devnet: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
    },
  },
  SOL: { symbol: "SOL", name: "Solana", coinId: "solana", decimals: 9, mint: null },
} as const;

/** Busca un token conocido por su mint (nunca por símbolo: el símbolo se puede copiar). */
export function knownByMint(mint: string | null, c: Cluster) {
  if (mint === null) return KNOWN.SOL;
  return mint === KNOWN.USDC.mint[c] ? KNOWN.USDC : null;
}

/** Mint de SOL envuelto: sirve para pedirle a CoinGecko datos onchain de SOL. */
export const WSOL_MINT = "So11111111111111111111111111111111111111112";

const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export function parseAddress(s: string): PublicKey | null {
  try {
    return new PublicKey(s);
  } catch {
    return null;
  }
}

/**
 * Una billetera normal es una clave pública "sobre la curva".
 * Una cuenta de token o una dirección derivada (PDA) no lo es: si el comercio pega una
 * de esas por error, el dinero podría perderse.
 */
export function isWalletAddress(s: string) {
  const pk = parseAddress(s);
  return !!pk && PublicKey.isOnCurve(pk.toBytes());
}

type Ext = { extension: string; state?: Record<string, unknown> };
type Finding = { level: "rojo" | "amarillo"; text: string };

/**
 * Extensiones de Token-2022: se mira su VALOR, no solo si existen. Por ejemplo, una comisión
 * configurada en 0 no cobra nada, y un "transfer hook" sin programa no bloquea nada (PYUSD tiene ambos así).
 */
function extFinding(e: Ext): Finding | null {
  const st = e.state ?? {};
  switch (e.extension) {
    case "permanentDelegate":
      return st.delegate ? { level: "rojo", text: "El emisor puede mover o quemar los tokens de cualquier cuenta, también los del negocio después del pago." } : null;
    case "transferHook":
      if (st.programId) return { level: "rojo", text: "Cada transferencia pasa por un programa del emisor, que puede bloquearla." };
      return st.authority ? { level: "amarillo", text: "El emisor podría activar más adelante un control sobre las transferencias." } : null;
    case "transferFeeConfig": {
      const fee = (st.newerTransferFee as { transferFeeBasisPoints?: number } | undefined)?.transferFeeBasisPoints ?? 0;
      const old = (st.olderTransferFee as { transferFeeBasisPoints?: number } | undefined)?.transferFeeBasisPoints ?? 0;
      if (fee > 0 || old > 0) return { level: "rojo", text: `Cobra una comisión de ${(Math.max(fee, old) / 100).toFixed(2)} % en cada transferencia: el negocio recibiría menos.` };
      return st.transferFeeConfigAuthority ? { level: "amarillo", text: "Hoy no cobra comisión, pero el emisor podría empezar a cobrarla." } : null;
    }
    case "defaultAccountState":
      return st.accountState === "frozen" ? { level: "rojo", text: "Las cuentas nuevas de este token nacen congeladas." } : null;
    case "nonTransferable":
      return { level: "rojo", text: "Este token no se puede transferir." };
    case "pausableConfig":
      if (st.paused) return { level: "rojo", text: "Las transferencias de este token están pausadas." };
      return st.authority ? { level: "rojo", text: "El emisor puede pausar todas las transferencias." } : null;
    // El monto visible se multiplica por un factor que cambia el emisor: el cobro saldría mal calculado.
    case "scaledUiAmountConfig":
    case "interestBearingConfig":
      return { level: "rojo", text: "El emisor puede cambiar cuánto vale cada unidad: Cobra no puede calcular bien el monto." };
    default:
      return null;
  }
}

export type MintSafety = {
  ok: boolean;
  decimals: number | null;
  program: string | null;
  /** Leídos en la cadena (CoinGecko no los informa para Token-2022). */
  freezeAuthority: boolean;
  mintAuthority: boolean;
  problems: string[];
  warnings: string[];
};

/** Lee el mint directamente en la cadena: programa, decimales, autoridades y extensiones. */
export async function mintSafety(mint: string): Promise<MintSafety> {
  const bad = (p: string, program: string | null = null): MintSafety => ({
    ok: false, decimals: null, program, freezeAuthority: false, mintAuthority: false, problems: [p], warnings: [],
  });
  const pk = parseAddress(mint);
  if (!pk) return bad("La dirección del token no es válida.");
  const info = await connection().getParsedAccountInfo(pk);
  const v = info.value;
  if (!v) return bad("Ese token no existe en esta red.");
  const program = v.owner.toBase58();
  const data = v.data as {
    parsed?: { type?: string; info?: { decimals?: number; freezeAuthority?: string | null; mintAuthority?: string | null; extensions?: Ext[] } };
  };
  if ((program !== TOKEN_PROGRAM && program !== TOKEN_2022_PROGRAM) || data.parsed?.type !== "mint")
    return bad("Esa dirección no es un token.", program);
  const pi = data.parsed.info ?? {};
  const found = (pi.extensions ?? []).map(extFinding).filter((x): x is Finding => !!x);
  const problems = found.filter((f) => f.level === "rojo").map((f) => f.text);
  return {
    ok: problems.length === 0,
    decimals: pi.decimals ?? null,
    program,
    freezeAuthority: !!pi.freezeAuthority,
    mintAuthority: !!pi.mintAuthority,
    problems,
    warnings: found.filter((f) => f.level === "amarillo").map((f) => f.text),
  };
}

export function explorerTx(sig: string) {
  const c = cluster();
  return `https://solscan.io/tx/${sig}${c === "devnet" ? "?cluster=devnet" : ""}`;
}

export function explorerAccount(addr: string) {
  const c = cluster();
  return `https://solscan.io/account/${addr}${c === "devnet" ? "?cluster=devnet" : ""}`;
}

/** Enlace Solana Pay (transfer request). Spec: https://docs.solanapay.com/spec */
export function solanaPayUrl(p: {
  recipient: string;
  amount: string;
  splToken: string | null;
  reference: string;
  label: string;
  message: string;
}) {
  const q = new URLSearchParams();
  q.set("amount", p.amount);
  if (p.splToken) q.set("spl-token", p.splToken);
  q.set("reference", p.reference);
  q.set("label", p.label);
  q.set("message", p.message);
  return `solana:${p.recipient}?${q.toString().replace(/\+/g, "%20")}`;
}

export type Expected = {
  reference: string;
  recipient: string;
  amountRaw: bigint;
  mint: string | null;
  /** Ventana válida del pago (ms): desde que se cotizó hasta el vencimiento con gracia. */
  from: number;
  to: number;
};

/** Cómo se reconoció el pago: por la referencia de Solana Pay o, si la billetera la quitó, por el monto exacto. */
export type MatchedBy = "referencia" | "monto" | null;

/** Resultado de revisar una transacción: cada campo es algo que se comprobó en la cadena. */
export type Verified = {
  signature: string;
  slot: number;
  blockTime: number | null;
  ok: boolean;
  succeeded: boolean;
  hasReference: boolean;
  /** Cuántas referencias selladas por este servidor trae la transacción (1 con referencia, 0 por monto). */
  ourReferences: number;
  matchedBy: MatchedBy;
  received: bigint;
  /** Quien firmó y pagó la comisión de red. */
  feePayer: string;
  /** Quien entregó el dinero (la cuenta cuyo saldo bajó). Puede no coincidir con feePayer. */
  sender: string | null;
};

/** Revisa una transacción concreta contra lo que se esperaba. */
export function verifyTx(tx: ParsedTransactionWithMeta, signature: string, e: Expected): Verified {
  const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey);
  const succeeded = !!tx.meta && !tx.meta.err;
  const hasReference = keys.some((k) => k.toBase58() === e.reference);
  const ourReferences = keys.filter((k) => isOurReference(k)).length;
  const { received, sender } = flows(tx, e.recipient, e.mint);
  const t = (tx.blockTime ?? 0) * 1000;
  // Algunas billeteras (Phantom al escanear el QR) mandan el pago sin la referencia.
  // Entonces vale solo si el monto es EXACTO (cada cotización lleva unas unidades al azar),
  // si no trae referencias de otros cobros y si se pagó dentro del plazo.
  const byAmount = !hasReference && ourReferences === 0 && received === e.amountRaw && t >= e.from && t <= e.to;
  const byReference = hasReference && ourReferences === 1 && received >= e.amountRaw;
  const matchedBy: MatchedBy = byReference ? "referencia" : byAmount ? "monto" : null;
  return {
    signature,
    slot: tx.slot,
    blockTime: tx.blockTime ?? null,
    succeeded,
    hasReference,
    ourReferences,
    matchedBy,
    received,
    feePayer: keys[0]?.toBase58() ?? "",
    sender,
    ok: succeeded && e.amountRaw > BigInt(0) && matchedBy !== null,
  };
}

/** Comprobante: se pide exactamente la transacción del enlace (no se puede tapar con basura). */
export async function verifySignature(signature: string, e: Expected): Promise<Verified | null> {
  let tx = await getTx(connection(), signature);
  // Algunos RPC privados solo guardan el historial reciente: para un comprobante viejo se pregunta al público.
  if (!tx && process.env.SOLANA_RPC_URL) tx = await getTx(publicConnection(), signature).catch(() => null);
  return tx ? verifyTx(tx, signature, e) : null;
}

/**
 * Página de pago: primero busca por la referencia de Solana Pay (hasta 300 transacciones);
 * si no aparece, revisa los pagos recientes a la billetera del comercio buscando el monto exacto.
 */
export async function findPayment(e: Expected): Promise<Verified | null> {
  const budget = { left: MAX_TX_PER_CHECK };
  return (await findByReference(e, budget)) ?? (await findByAmount(e, budget));
}

type Sig = { signature: string; err: unknown; blockTime?: number | null };

/** Solo las firmas sin error y dentro del plazo de la cotización (con 5 s de margen por el reloj de los bloques). */
const inWindow = (e: Expected) => (s: Sig) =>
  !s.err && (s.blockTime == null || (s.blockTime * 1000 >= e.from - 5000 && s.blockTime * 1000 <= e.to + 5000));

/** Tope de transacciones a revisar por consulta: un pedido barato no debe costar cientos de llamadas al RPC. */
const MAX_TX_PER_CHECK = 15;

async function checkSigs(conn: Connection, sigs: Sig[], e: Expected, budget: { left: number }): Promise<Verified | null> {
  // Una por una: varios RPC gratuitos no aceptan pedidos en lote.
  for (const { signature } of sigs) {
    if (budget.left-- <= 0) return null;
    const tx = await getTx(conn, signature);
    if (!tx) continue;
    const v = verifyTx(tx, signature, e);
    if (v.ok) return v;
  }
  return null;
}

async function findByReference(e: Expected, budget: { left: number }): Promise<Verified | null> {
  const conn = connection();
  // El pago legítimo suele ser el primero con esta referencia: se revisan del más viejo al más nuevo.
  const sigs = (await conn.getSignaturesForAddress(new PublicKey(e.reference), { limit: 100 }, COMMITMENT))
    .filter(inWindow(e))
    .reverse();
  return checkSigs(conn, sigs, e, budget);
}

const ATA_PROGRAM = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

/** Cuenta de token asociada (ATA) del dueño, para el programa de token clásico o Token-2022. */
function ata(owner: string, mint: string, program: string) {
  return PublicKey.findProgramAddressSync(
    [new PublicKey(owner).toBuffer(), new PublicKey(program).toBuffer(), new PublicKey(mint).toBuffer()],
    ATA_PROGRAM,
  )[0];
}

/** Pagos recientes a la billetera (SOL) o a su cuenta de token (USDC y otros) dentro del plazo. */
async function findByAmount(e: Expected, budget: { left: number }): Promise<Verified | null> {
  const conn = connection();
  // USDC vive en el programa de token clásico; para otros tokens no sabemos cuál, se miran los dos.
  const usdc = e.mint !== null && Object.values(KNOWN.USDC.mint).includes(e.mint as never);
  const addrs = e.mint
    ? usdc
      ? [ata(e.recipient, e.mint, TOKEN_PROGRAM)]
      : [ata(e.recipient, e.mint, TOKEN_PROGRAM), ata(e.recipient, e.mint, TOKEN_2022_PROGRAM)]
    : [new PublicKey(e.recipient)];
  for (const addr of addrs) {
    // Se pagina hacia atrás hasta el inicio del plazo (máx. 3 páginas), para que unos envíos
    // basura de centavos no escondan el pago real; el tope de transacciones limita el costo.
    let before: string | undefined;
    for (let page = 0; page < 3; page++) {
      const all = await conn.getSignaturesForAddress(addr, { limit: 100, before }, COMMITMENT);
      const found = await checkSigs(conn, all.filter((s) => s.blockTime != null && inWindow(e)(s)), e, budget);
      if (found) return found;
      const last = all[all.length - 1];
      if (all.length < 100 || !last?.blockTime || last.blockTime * 1000 < e.from || budget.left <= 0) break;
      before = last.signature;
    }
  }
  return null;
}

/** Cuánto recibió `owner` en esta transacción (unidades mínimas) y quién lo entregó. */
function flows(tx: ParsedTransactionWithMeta, owner: string, mint: string | null): { received: bigint; sender: string | null } {
  const meta = tx.meta;
  if (!meta) return { received: BigInt(0), sender: null };
  if (!mint) {
    const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey.toBase58());
    const delta = keys.map((_, i) => BigInt(meta.postBalances[i] - meta.preBalances[i]));
    const idx = keys.indexOf(owner);
    let sender: string | null = null;
    let min = BigInt(0);
    delta.forEach((d, i) => {
      if (keys[i] !== owner && d < min) {
        min = d;
        sender = keys[i];
      }
    });
    return { received: idx < 0 ? BigInt(0) : delta[idx], sender };
  }
  const byOwner = new Map<string, bigint>();
  const add = (list: typeof meta.postTokenBalances, sign: 1 | -1) =>
    (list ?? [])
      .filter((b) => b.mint === mint && b.owner)
      .forEach((b) => byOwner.set(b.owner!, (byOwner.get(b.owner!) ?? BigInt(0)) + BigInt(sign) * BigInt(b.uiTokenAmount.amount)));
  add(meta.postTokenBalances, 1);
  add(meta.preTokenBalances, -1);
  let sender: string | null = null;
  let min = BigInt(0);
  for (const [o, d] of byOwner) if (o !== owner && d < min) [min, sender] = [d, o];
  return { received: byOwner.get(owner) ?? BigInt(0), sender };
}
