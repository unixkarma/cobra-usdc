# Cobra

**Cobra en tu moneda. Recibe en Solana.**

Cobra es una app para que un negocio pequeño de Latinoamérica cobre en cripto sin saber de cripto.
El comercio pone el precio en su moneda local, le manda un enlace al cliente, y el cliente paga desde
su billetera de Solana con el token que tenga. Antes de pagar con un token raro, Cobra le muestra un
**semáforo de riesgo** que explica en español simple si ese token es peligroso para el negocio.
Al final, el comercio recibe el pago directo en su billetera y un **comprobante** listo para su contador.

## Cómo funciona

1. **El comercio crea el cobro.** Escribe el nombre del negocio, su billetera de Solana, el monto y la
   moneda (USD, MXN, COP, PEN, CLP, ARS o BRL). Recibe un enlace `/pagar/...` para compartir.
2. **El cliente elige con qué pagar.** USDC, SOL o, si el comercio lo permite, cualquier otro token de Solana.
3. **Semáforo de riesgo.** Para otros tokens, Cobra revisa los datos onchain de CoinGecko y la cuenta del token en la cadena:
   - 🔴 **Rojo (bloquea):** sin precio confiable, marcado como trampa (honeypot), el creador puede congelar saldos,
     liquidez menor a USD 100 000, pago demasiado grande para la liquidez, o 10 billeteras con más del 80 %.
   - 🟡 **Amarillo (avisa):** el creador puede emitir más tokens, liquidez baja, concentración alta,
     puntaje de confianza bajo o movimiento de más del 10 % en 24 h.
   - 🟢 **Verde:** liquidez suficiente y sin señales de riesgo.
   - Si no se puede revisar el token, el resultado es rojo, nunca verde.
4. **Precio fijo por 10 minutos.** Se convierte el monto al token con precios de CoinGecko y se arma un
   enlace/QR de **Solana Pay** con una referencia única.
5. **Confirmación automática.** La página de pago consulta la red cada pocos segundos, busca la transacción
   por su referencia y verifica destinatario, token y monto exactos.
6. **Comprobante.** `/recibo` muestra el pago con el valor en moneda local, la firma de la transacción y un
   botón para imprimir o guardar en PDF.

No hay base de datos: los cobros y las cotizaciones viajan firmados (HMAC con `CHARGE_SECRET`) dentro del
propio enlace, así que nadie puede cambiar el monto ni la billetera de destino.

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
