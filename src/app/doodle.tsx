import { ArrowRightIcon, DocumentCheckIcon, ShieldCheckIcon, TagIcon, WalletIcon } from "@heroicons/react/24/solid";
import { Fragment } from "react";

const STEPS: [typeof TagIcon, string][] = [
  [TagIcon, "tu precio"],
  [ShieldCheckIcon, "revisión de riesgo"],
  [WalletIcon, "tu billetera"],
  [DocumentCheckIcon, "comprobante"],
];

/** Flujo de Cobra con íconos: tu precio → revisión de riesgo → tu billetera → comprobante. */
export function Doodle({ className = "" }: { className?: string }) {
  return (
    <ol className={`flex items-start justify-between gap-2 ${className}`}>
      {STEPS.map(([Icon, label], i) => (
        <Fragment key={label}>
          {i > 0 && (
            <li aria-hidden className="mt-7 text-violet-300/50 sm:mt-8">
              <ArrowRightIcon className="size-6" />
            </li>
          )}
          <li className="flex w-20 flex-col items-center gap-3 text-center sm:w-28">
            <span className="grid size-20 place-items-center rounded-3xl border border-white/10 bg-white/5 sm:size-22">
              <Icon className={`size-10 sm:size-12 ${i === 1 ? "text-emerald-300" : "text-violet-200"}`} />
            </span>
            <span className="text-sm text-violet-200/70">{label}</span>
          </li>
        </Fragment>
      ))}
    </ol>
  );
}
