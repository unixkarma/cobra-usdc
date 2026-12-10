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

export function connection() {
  return new Connection(process.env.SOLANA_RPC_URL || clusterApiUrl(cluster()), COMMITMENT);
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

/** Extensiones de Token-2022 que permiten quitarle o bloquearle el dinero al comercio. */
const DANGEROUS_EXT: Record<string, string> = {
  permanentDelegate: "Su creador puede quitarle los tokens al negocio después del pago.",
  transferHook: "Cada transferencia pasa por un programa del creador, que puede bloquearla.",
  defaultAccountState: "Las cuentas nuevas de este token nacen congeladas.",
  nonTransferable: "Este token no se puede transferir.",
  transferFeeConfig: "Cobra una comisión en cada transferencia: el negocio recibiría menos.",
  pausableConfig: "Su creador puede pausar todas las transferencias.",
};

export type MintSafety = { ok: boolean; decimals: number | null; program: string | null; problems: string[] };

/** Lee el mint directamente en la cadena: programa, decimales y extensiones peligrosas. */
export async function mintSafety(mint: string): Promise<MintSafety> {
  const pk = parseAddress(mint);
  if (!pk) return { ok: false, decimals: null, program: null, problems: ["La dirección del token no es válida."] };
  const info = await connection().getParsedAccountInfo(pk);
  const v = info.value;
  if (!v) return { ok: false, decimals: null, program: null, problems: ["Ese token no existe en esta red."] };
  const program = v.owner.toBase58();
  const data = v.data as { parsed?: { type?: string; info?: { decimals?: number; extensions?: { extension: string }[] } } };
  if ((program !== TOKEN_PROGRAM && program !== TOKEN_2022_PROGRAM) || data.parsed?.type !== "mint")
    return { ok: false, decimals: null, program, problems: ["Esa dirección no es un token."] };
  const problems = (data.parsed.info?.extensions ?? [])
    .map((e) => DANGEROUS_EXT[e.extension])
    .filter((x): x is string => !!x);
  return { ok: problems.length === 0, decimals: data.parsed.info?.decimals ?? null, program, problems };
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
  const tx = await connection().getParsedTransaction(signature, { maxSupportedTransactionVersion: 0, commitment: COMMITMENT });
  return tx ? verifyTx(tx, signature, e) : null;
}

/**
 * Página de pago: primero busca por la referencia de Solana Pay (hasta 300 transacciones);
 * si no aparece, revisa los pagos recientes a la billetera del comercio buscando el monto exacto.
 */
export async function findPayment(e: Expected): Promise<Verified | null> {
  return (await findByReference(e)) ?? (await findByAmount(e));
}

async function checkSigs(conn: Connection, sigs: { signature: string }[], e: Expected): Promise<Verified | null> {
  // Una por una: varios RPC gratuitos no aceptan pedidos en lote.
  for (const { signature } of sigs) {
    const tx = await conn.getParsedTransaction(signature, { maxSupportedTransactionVersion: 0, commitment: COMMITMENT });
    if (!tx) continue;
    const v = verifyTx(tx, signature, e);
    if (v.ok) return v;
  }
  return null;
}

async function findByReference(e: Expected): Promise<Verified | null> {
  const conn = connection();
  const ref = new PublicKey(e.reference);
  let before: string | undefined;
  for (let page = 0; page < 3; page++) {
    const sigs = (await conn.getSignaturesForAddress(ref, { limit: 100, before }, COMMITMENT)).filter((s) => !s.err);
    const found = await checkSigs(conn, sigs, e);
    if (found) return found;
    if (sigs.length < 100) return null;
    before = sigs[sigs.length - 1].signature;
  }
  return null;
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
async function findByAmount(e: Expected): Promise<Verified | null> {
  const conn = connection();
  const addrs = e.mint
    ? [ata(e.recipient, e.mint, TOKEN_PROGRAM), ata(e.recipient, e.mint, TOKEN_2022_PROGRAM)]
    : [new PublicKey(e.recipient)];
  for (const addr of addrs) {
    // Solo las del plazo, y como mucho 10: una billetera con mucho movimiento no debe
    // convertir un pedido en cientos de llamadas al RPC.
    const sigs = (await conn.getSignaturesForAddress(addr, { limit: 25 }, COMMITMENT))
      .filter((s) => !s.err && s.blockTime != null && s.blockTime * 1000 >= e.from && s.blockTime * 1000 <= e.to)
      .slice(0, 10);
    const found = await checkSigs(conn, sigs, e);
    if (found) return found;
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
