"use client";

export default function PrintButton() {
  return (
    <button className="btn-ghost print:hidden" onClick={() => window.print()}>
      Guardar como PDF o imprimir
    </button>
  );
}
