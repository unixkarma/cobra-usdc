const INK = "#ddd6fe"; // violet-200
const GREEN = "#14F195";

function Arrow({ x1, x2, y = 80 }: { x1: number; x2: number; y?: number }) {
  return <path d={`M${x1} ${y} L${x2} ${y} M${x2 - 6} ${y - 6} L${x2} ${y} L${x2 - 6} ${y + 6}`} />;
}

/** Dibujo minimalista del flujo: tu precio → revisión de riesgo → tu billetera → comprobante. */
export function Doodle({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 480 170"
      role="img"
      aria-label="Dibujo: pones tu precio, se revisa el riesgo del token y el pago llega a tu billetera con un comprobante."
      className={className}
      fill="none"
      stroke={INK}
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* Etiqueta de precio */}
      <path d="M32 60 L78 60 L78 100 L32 100 L20 80 Z" />
      <circle cx={31} cy={80} r={2.5} />
      <text x={56} y={86} fill={INK} stroke="none" fontSize={17} textAnchor="middle">
        $
      </text>

      {/* Revisión de riesgo del token */}
      <path d="M172 44 L196 53 L196 78 C196 95 186 106 172 113 C158 106 148 95 148 78 L148 53 Z" />
      <path d="M161 79 L169 87 L184 71" stroke={GREEN} />

      {/* Billetera */}
      <rect x={264} y={58} width={56} height={44} rx={8} />
      <rect x={300} y={72} width={20} height={16} rx={4} />
      <circle cx={308} cy={80} r={1.5} fill={INK} />

      {/* Comprobante */}
      <path d="M400 46 L448 46 L448 114 L400 114 Z" />
      <path d="M410 62 L438 62 M410 74 L432 74" />
      <path d="M413 94 L421 102 L436 86" stroke={GREEN} />

      {/* Flechas */}
      <Arrow x1={98} x2={140} />
      <Arrow x1={204} x2={246} />
      <Arrow x1={338} x2={382} />

      {/* Rótulos */}
      <g fill={INK} fillOpacity={0.6} stroke="none" fontSize={13} textAnchor="middle">
        <text x={49} y={146}>tu precio</text>
        <text x={172} y={146}>revisión de riesgo</text>
        <text x={292} y={146}>tu billetera</text>
        <text x={424} y={146}>comprobante</text>
      </g>
    </svg>
  );
}
