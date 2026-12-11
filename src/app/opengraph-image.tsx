import { ImageResponse } from "next/og";

export const alt = "Cobra: cobra en tu moneda y recibe USDC o SOL en Solana, con semáforo de riesgo de CoinGecko";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Tarjeta para compartir el enlace (Superteam Earn, X, Discord, WhatsApp). */
export default function OgImage() {
  const dot = (c: string) => ({ width: 28, height: 28, borderRadius: 14, background: c });
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 90px",
          color: "#f5f3ff",
          background: "linear-gradient(135deg, #1e1033 0%, #3b1a6b 55%, #14532d 140%)",
        }}
      >
        <div style={{ fontSize: 40, color: "#c4b5fd", marginBottom: 18 }}>Cobra</div>
        <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.1 }}>Cobra en tu moneda.</div>
        <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.1 }}>Recibe USDC o SOL.</div>
        <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 44, fontSize: 32, color: "#ddd6fe" }}>
          <div style={dot("#34d399")} />
          <div style={dot("#fbbf24")} />
          <div style={dot("#f87171")} />
          <div style={{ marginLeft: 8 }}>Semáforo de riesgo con datos de CoinGecko · Solana Pay</div>
        </div>
      </div>
    ),
    size,
  );
}
