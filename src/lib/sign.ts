import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import { cluster } from "./cluster";

/**
 * Cobros y cotizaciones viajan en el enlace como JSON en base64url + sello HMAC-SHA256.
 * Están firmados (nadie puede cambiar monto ni destinatario sin que se note), NO cifrados.
 *
 * Formato: k1.<body>.<mac>
 *  - "k1" identifica la clave, para poder rotarla más adelante.
 *  - El sello cubre también el tipo ("c" cobro / "q" cotización) y la red de Solana,
 *    así un enlace de devnet no se acepta en mainnet ni al revés.
 */
const KID = "k1";

function key(): Buffer {
  const s = process.env.CHARGE_SECRET ?? "";
  const k = Buffer.from(s, "hex");
  if (k.length !== 32 || k.toString("hex") !== s.toLowerCase())
    throw new Error("CHARGE_SECRET debe ser 32 bytes en hex (genera uno con `openssl rand -hex 32`)");
  return k;
}

const b64 = (b: Buffer) => b.toString("base64url");
const domain = (kind: "c" | "q") => `${KID}.${kind}.${cluster()}.`;

function mac(kind: "c" | "q", body: string) {
  return createHmac("sha256", key()).update(domain(kind)).update(body).digest();
}

export function seal(kind: "c" | "q", payload: object): string {
  const body = b64(Buffer.from(JSON.stringify(payload)));
  return `${KID}.${body}.${b64(mac(kind, body))}`;
}

export function open<T>(kind: "c" | "q", token: string): T {
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== KID) throw new Error("Enlace incompleto o de otra versión");
  const [, body, tag] = parts;
  const expected = mac(kind, body);
  // Comparación en tiempo constante; además se exige la forma canónica del texto, para que
  // varias cadenas distintas no valgan como el mismo sello.
  const t = /^[A-Za-z0-9_-]{43}$/.test(tag) ? Buffer.from(tag, "base64url") : Buffer.alloc(0);
  const ok = t.length === 32 && timingSafeEqual(t, expected) && b64(t) === tag;
  if (!ok) throw new Error("Enlace alterado o inválido");
  return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T;
}

/**
 * Referencia de Solana Pay sellada: 16 bytes al azar + 16 bytes de HMAC.
 * Así el servidor reconoce sus propias referencias dentro de una transacción
 * y puede exigir que cada pago cubra exactamente un cobro.
 */
function refTag(nonce: Buffer) {
  return createHmac("sha256", key()).update(`${KID}.r.${cluster()}.`).update(nonce).digest().subarray(0, 16);
}

export function newReference(): string {
  const nonce = randomBytes(16);
  return new PublicKey(Buffer.concat([nonce, refTag(nonce)])).toBase58();
}

export function isOurReference(pk: PublicKey): boolean {
  const b = pk.toBuffer();
  return timingSafeEqual(b.subarray(16), refTag(b.subarray(0, 16)));
}
