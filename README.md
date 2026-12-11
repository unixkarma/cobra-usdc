# Cobra

**Cobra en tu moneda. Recibe en Solana.** · **Charge in your currency. Get paid on Solana.**

Small shops in Latin America get asked to accept crypto, and today that means pasting a wallet address on WhatsApp,
converting the price by hand and hoping the money arrives. Cobra turns a price in pesos into one payment link: the
shop gets USDC or SOL straight to its own wallet, plus a receipt for the accountant. Before paying with any other
token, the customer sees a risk traffic light built with CoinGecko data, explained in plain Spanish.

Demo: <https://cobra-usdc.vercel.app> · Video (2 min): <https://youtu.be/vcrfiliBbDQ>

Built for the Long Tail hackathon (CoinGecko + Superteam), Consumer Apps track.

**Tested with real mainnet payments:** 1,300 ARS paid in SOL (9 Dec 2026, verified on chain 17 seconds after the
quote) and 800 ARS paid with 0.49259 USDC
([transaction](https://solscan.io/tx/2idF9TxFXfipNPi9gXp5W2rCtBJgPe2sH9SML24FpPA7f4so47D9DvSSoYGrnmpQKk3ZBhkbzmV3Yb6pEmm5J2qN), 10 Dec 2026).

| 1. The merchant gets a link | 2. Risk light (CoinGecko) | 3. The customer scans and pays | 4. Receipt |
| --- | --- | --- | --- |
| ![Payment link created](docs/1-enlace.png) | ![PYUSD blocked in red](docs/2-semaforo.png) | ![USDC quote with QR](docs/3-pago.png) | ![Receipt matched by amount](docs/4-comprobante.png) |

### Try it in 2 minutes (no wallet needed to see the risk light)

1. Open the [demo](https://cobra-usdc.vercel.app). Enter any business name, any Solana wallet address, `45000`,
   `Peso argentino (ARS)`, and tick "Aceptar también otros tokens de Solana". Press "Crear enlace de cobro".
2. Open the payment page. Pick **USDC** → green, with a locked price and a Solana Pay QR.
3. Open "Pagar con otro token de Solana" and paste:
   - PYUSD `2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo` → **red, blocked**: its issuer can move or burn tokens in any account.
   - BONK `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263` → **yellow**: allowed, but the shop would hold BONK, not dollars.
   - USDT `Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB` → **yellow**: regulated stablecoin; Tether can freeze balances.

## In English (short version)

Cobra lets a small Latin American business charge in crypto without knowing crypto. The interface is in Spanish.

**Example (illustrative, not a customer yet).** Picture Eliana, who sells handmade leather bags in Córdoba,
Argentina. Customers ask to pay in USDC because the peso keeps losing value. With Cobra, Eliana types
"45000 ARS", sends one link, and gets about 27.70 USDC in the wallet plus a receipt showing the rate used.

1. The merchant types a price in local currency (USD, MXN, COP, PEN, CLP, ARS or BRL) and gets a payment link to
   share over WhatsApp.
2. The customer pays from any Solana wallet with USDC, SOL or, if the merchant allows it, any other Solana token.
3. Before paying with another token, the customer sees a **risk traffic light** in plain Spanish. It combines
   CoinGecko onchain data with a direct read of the token mint (authorities and Token-2022 extensions, judged by their
   actual values). Tokens that fail these automatic checks are blocked. It can be wrong, and the page says so.
4. The price is locked for 10 minutes and shown as a Solana Pay QR code.
5. Cobra finds the payment on chain by its Solana Pay reference (or, when the wallet drops it, by the exact quoted
   amount, which carries a random sub-cent adjustment out of up to 10,000 values) and shows a **receipt** for the
   merchant's accountant, with the quoted rate, the CoinGecko market price at the time of payment and how long ago
   it was paid.

Funds go straight from the customer's wallet to the merchant's wallet. Cobra never holds money or keys, and it has
no database: charges and quotes travel inside the link, signed with HMAC.

**Without CoinGecko, Cobra can't quote a price, can't judge a token's risk, and can't print the market rate on the receipt.**

### How CoinGecko is used

| Endpoint | Used for |
| --- | --- |
| `/exchange_rates` | Converting the local-currency price to USD |
| `/simple/price` | USDC and SOL price in the merchant's currency |
| `/onchain/networks/solana/tokens/{mint}` | Price, liquidity and 24 h volume of any Solana token |
| `/onchain/networks/solana/tokens/{mint}/info` | Honeypot flag, top-10 holder share, trust score |
| `/coins/markets` | 24 h price change, for the volatility warning |
| `/coins/{id}/market_chart/range` | Market price at the time of payment, printed on the receipt |

### How Solana is used

- Solana Pay transfer requests (link and QR) with a unique, HMAC-sealed reference per quote.
- The server looks up the reference on chain and checks recipient, token and amount at `finalized` commitment.
- The token mint is read on chain: freeze and mint authority, and Token-2022 extensions by their actual state
  (a permanent delegate, an active transfer hook, a non-zero transfer fee, pausing or a variable UI multiplier block the token).

### Security and known limits (short)

Non-custodial: funds go wallet to wallet. Links are HMAC-signed and bound to the network. When a wallet drops the
Solana Pay reference (Phantom does when scanning the QR), the payment is matched by its exact amount, so the receipt
shows amber and asks the merchant to check their wallet. With no database, a receipt can be reopened later (it shows
"paid N days ago" in red) and a charge link can be paid more than once. Next step: record the first use of each
transaction in a small KV store, or switch to Solana Pay transaction requests so wallets can't drop the reference.

---

## Para quién es

Para negocios chicos que ya reciben pedidos de pago en cripto y hoy lo resuelven a mano: pasan su dirección por
WhatsApp, convierten el precio con la calculadora y no saben si el pago llegó. Sobre todo en países donde la moneda
local pierde valor, como Argentina, o donde llegan clientes del exterior.

Ejemplo ilustrativo: Eliana vende carteras de cuero hechas a mano en Córdoba. Pone 45000 ARS, manda un solo enlace y
recibe unos 27,70 USDC en su billetera, con un comprobante que muestra la tasa usada para su contador.

## Cómo funciona

1. **El comercio crea el cobro.** Escribe el nombre del negocio, su billetera de Solana, el monto y la
   moneda (USD, MXN, COP, PEN, CLP, ARS o BRL). Recibe un enlace `/pagar/...` para compartir.
2. **El cliente elige con qué pagar.** USDC, SOL o, si el comercio lo permite, cualquier otro token de Solana.
3. **Semáforo de riesgo.** Para otros tokens, Cobra revisa los datos onchain de CoinGecko y la cuenta del token en la cadena:
   - 🔴 **Rojo (bloquea):** sin precio confiable o desconocido para CoinGecko, marcado como trampa (honeypot), el
     emisor puede congelar saldos (leído en la cadena), extensiones Token-2022 activas que permiten quitar, bloquear o
     cobrar comisión, liquidez menor a USD 100 000, pago demasiado grande para la liquidez, 10 billeteras con más del
     80 % y puntaje de confianza bajo, una imitación de un token conocido, o muy pocos decimales.
   - 🟡 **Amarillo (avisa):** el negocio recibe ese token y no dólares. Además avisa si el emisor puede emitir más
     tokens o activar comisiones o controles más adelante, si la liquidez es baja, si la concentración es alta, si el
     puntaje de confianza es bajo o si el precio se movió más del 10 % en 24 h.
   - Stablecoins reguladas reconocidas por su dirección (USDT, EURC): que el emisor pueda congelar saldos es un aviso
     amarillo, no un bloqueo, y se vigila que no pierdan su paridad.
   - 🟢 **Verde:** USDC y SOL.
   - Si no se puede revisar el token, el resultado es rojo, nunca verde. Es una revisión automática y puede equivocarse.
4. **Precio fijo por 10 minutos.** Se convierte el monto al token con precios de CoinGecko y se arma un
   enlace/QR de **Solana Pay** con una referencia única.
5. **Confirmación automática.** La página de pago consulta la red cada pocos segundos, busca la transacción
   por su referencia y verifica destinatario, token y monto.
6. **Comprobante.** `/recibo` muestra el pago con el valor en moneda local, la tasa cotizada, el precio de mercado
   al momento del pago, la firma de la transacción y un botón para imprimir o guardar en PDF.

## Seguridad

Lo que está implementado hoy:

- **Sin custodia.** El pago va directo de la billetera del cliente a la del comercio. Cobra no guarda dinero,
  claves ni frases secretas, y solo pide la dirección pública del comercio.
- **Enlaces firmados.** Cobros y cotizaciones llevan un sello HMAC-SHA256. El sello cubre el tipo de enlace y la
  red, así que un enlace de devnet no vale en mainnet. Están firmados, no cifrados: quien tenga el enlace puede leerlo.
- **Referencia sellada.** Cada cotización tiene una referencia propia que el servidor reconoce. Un pago con
  referencia solo vale si lleva exactamente una, así no cubre dos cobros distintos. (Sin referencia, ver los límites.)
- **Verificación en la cadena.** El comprobante vuelve a comprobar la transacción exacta cada vez que se abre:
  que no falló, que está finalizada y que la billetera del comercio recibió lo pedido en el token pedido (al menos lo
  pedido con referencia; exactamente lo pedido cuando se reconoce por monto).
- **Vencimiento.** El precio vale 10 minutos, con 2 minutos de gracia. Un pago posterior se marca "fuera de plazo".
- **Tokens peligrosos bloqueados.** Se leen en la cadena las autoridades del token y el valor de cada extensión
  Token-2022: delegado permanente, gancho de transferencia con programa activo, comisión mayor a 0, cuentas que nacen
  congeladas, pausa, no transferibles o multiplicador variable del monto bloquean el token.
- **Consultas acotadas.** Cada consulta de estado revisa como mucho 15 transacciones, con tiempo límite por pedido
  y caché de las transacciones ya revisadas, para que un pedido barato no cueste cientos de llamadas a la red.
- **Billetera del comercio validada.** Se rechazan direcciones que no son una billetera normal (cuentas de token
  o direcciones derivadas), porque el dinero podría perderse.
- **Avisos al cliente.** La página de pago muestra la billetera de destino, avisa que el nombre del negocio no
  está verificado y que los pagos en Solana no se pueden revertir. El comprobante advierte si quien pagó es la misma
  billetera que cobró, y muestra en grande hace cuánto se pagó (en rojo si pasó más de una hora).
- **Cabeceras.** Content-Security-Policy, bloqueo de marcos (`frame-ancestors 'none'`), `no-referrer` y
  `noindex` en las páginas de pago y comprobante.
- **Clave de CoinGecko solo en el servidor.** Nunca llega al navegador.

Límites conocidos:

- Hay un límite de pedidos con una regla del firewall de Vercel, por IP. No está en el código: si despliegas tu
  propia copia, agrégalo.
- Cuando la billetera quita la referencia de Solana Pay (Phantom lo hace al escanear el QR), el pago se reconoce por
  su monto exacto, que lleva un ajuste al azar de menos de 1 centavo de dólar entre hasta 10 000 valores. Eso no es
  prueba única: dos cotizaciones del mismo precio pueden coincidir por azar (poco probable) y, sin base de datos,
  alguien que pida miles de cotizaciones podría forzar una coincidencia y usar un mismo pago para dos comprobantes.
  Por eso ese comprobante sale en ámbar y pide al comercio confirmar en su billetera. Con referencia, el pago cubre
  un solo cobro.
- No hay base de datos, así que el mismo comprobante se puede volver a mostrar otro día, y un enlace de cobro se
  puede pagar varias veces. El comercio debe mirar la fecha y la hora del pago. La solución de fondo es registrar el
  primer uso de cada transacción (por ejemplo en un KV) o usar "transaction request" de Solana Pay.
- El nombre y el símbolo de los otros tokens los elige su creador. Los que se hacen llamar USDC o SOL sin serlo se
  bloquean, y el resto sale en el comprobante como "token no estándar". El semáforo depende de los datos de
  CoinGecko, y la liquidez de un token se puede inflar con pools armados a propósito.
- Si no se define `SOLANA_RPC_URL`, se usa el RPC público de Solana, que limita la cantidad de consultas.
- El nombre del negocio lo escribe quien crea el cobro. El comprobante garantiza el pago a una billetera, no la
  identidad del negocio, y no es una factura electrónica. Se limpian los caracteres invisibles, pero un nombre
  puede imitar a otro con letras parecidas de otro alfabeto.
- `npm audit` marca 4 vulnerabilidades moderadas que vienen de `@solana/web3.js` v1 (`jayson`, `uuid`,
  `stream-json`). Cobra no usa esas partes, y corregirlas exige una versión nueva con cambios incompatibles.

## Tecnología

- Next.js 16 (App Router) y React 19, Tailwind CSS 4
- `@solana/web3.js` y Solana Pay
- API de CoinGecko: precios, tipos de cambio y datos onchain de tokens (liquidez, holders, seguridad)

## Rutas

| Ruta | Qué hace |
| --- | --- |
| `/` | Portada y formulario para crear un cobro |
| `/pagar/[token]` | Página de pago para el cliente |
| `/recibo` | Comprobante del pago |
| `POST /api/charges` | Crea un cobro firmado |
| `POST /api/quote` | Revisa el token, fija el precio y arma el enlace de Solana Pay |
| `GET /api/status` | Consulta si el pago ya llegó a la cadena |

## Correrlo localmente

```bash
npm install
cp .env.example .env   # y completa las variables
npm run dev
```

Abre <http://localhost:3000>.

### Variables de entorno

| Variable | Descripción |
| --- | --- |
| `COINGECKO_API_KEY` | Clave de la API de CoinGecko. No la subas a GitHub. |
| `CHARGE_SECRET` | Secreto para firmar los cobros. Genera uno con `openssl rand -hex 32`. |
| `SOLANA_CLUSTER` | `mainnet-beta` o `devnet` |
| `SOLANA_RPC_URL` | Opcional. RPC de Solana; por defecto se usa el público del cluster. |

## Desplegar

El proyecto está listo para Vercel: importa el repo y define las mismas variables de entorno en el proyecto.

Precios: [Data by CoinGecko API](https://www.coingecko.com/en/api).
