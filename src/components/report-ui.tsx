import Link from "next/link";
import type { ReactNode } from "react";
import { PlateBadge } from "@/components/PlateBadge";
import type { buildWorkReport, ReportCar } from "@/lib/report";
import { STATUS_INFO, type WorkStatus } from "@/lib/status";
import { formatHours } from "@/lib/tags";

// Piezas comunes de los reportes (día, semana y mes).

export const DOT: Record<WorkStatus | "none", string> = {
  red: "bg-signal-red",
  yellow: "bg-signal-yellow",
  green: "bg-signal-green",
  blue: "bg-signal-blue",
  none: "border border-muted/60",
};

export function Stat({
  value,
  label,
  warn = false,
  delta,
}: {
  value: ReactNode;
  label: string;
  warn?: boolean;
  /** Comparación con el periodo anterior, p. ej. "+3". */
  delta?: string | null;
}) {
  return (
    <div className="px-1">
      <div className={`text-xl font-bold tabular-nums ${warn ? "text-warn" : ""}`}>{value}</div>
      <div className="text-[11px] leading-tight text-muted">{label}</div>
      {delta && <div className="mt-0.5 text-[11px] font-semibold tabular-nums text-muted">{delta}</div>}
    </div>
  );
}

export function Section({
  title,
  hint,
  count,
  empty,
  warn = false,
  children,
}: {
  title: string;
  hint?: string;
  count: number;
  empty: string;
  warn?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="animate-fade-up">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className={`text-xs font-semibold uppercase tracking-wider ${warn && count ? "text-warn" : "text-muted"}`}>
          {title} · {count}
        </h2>
      </div>
      {hint && <p className="-mt-1 mb-2 text-xs text-muted">{hint}</p>}
      {count === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-4 py-3 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-2">{children}</ul>
      )}
    </section>
  );
}

export function Row({ car, aside, children }: { car: ReportCar; aside: ReactNode; children: ReactNode }) {
  const s = car.status ?? "none";
  return (
    <li>
      <Link
        href={`/coche/${car.plate}`}
        className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 shadow-card transition hover:border-accent/40 active:scale-[0.99]"
      >
        <span
          className={`h-3.5 w-3.5 shrink-0 rounded-full ${DOT[s]}`}
          role="img"
          aria-label={s === "none" ? "Sin estado" : STATUS_INFO[s].label}
          title={s === "none" ? "Sin estado" : STATUS_INFO[s].label}
        />
        <div className="min-w-0 flex-1">
          <PlateBadge plate={car.plate} size="sm" />
          <p className="mt-1 truncate text-sm text-muted">{children}</p>
        </div>
        <div className="shrink-0 text-right text-sm tabular-nums text-muted">{aside}</div>
      </Link>
    </li>
  );
}

export function WorkSection({
  work,
  empty = "No hay tiempo de trabajo registrado este día.",
  maxCars = Infinity,
}: {
  work: ReturnType<typeof buildWorkReport>;
  empty?: string;
  /** En semanas y meses la lista de coches puede ser larga: se muestran los de más tiempo. */
  maxCars?: number;
}) {
  return (
    <section className="animate-fade-up">
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Tiempo por operario</h2>
      {work.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-4 py-3 text-sm text-muted">
          {empty}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {work.map((w) => (
            <li key={w.workerId} className="rounded-2xl border border-line bg-surface p-3 shadow-card">
              <div className="flex items-baseline gap-2">
                <span className="flex-1 font-semibold">
                  {w.name}
                  {w.running && <span className="ml-2 text-xs font-semibold text-success">● trabajando</span>}
                </span>
                <span className="text-lg font-bold tabular-nums">{formatHours(w.totalMs)}</span>
              </div>
              <p className="text-xs text-muted">
                {w.cars.length} {w.cars.length === 1 ? "coche" : "coches"}
                {w.freeMs > 0 && ` · ${formatHours(w.freeMs)} sin coche`}
              </p>
              {w.cars.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {w.cars.slice(0, maxCars).map((c) => (
                    <li key={c.plate}>
                      <Link
                        href={`/coche/${c.plate}`}
                        className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 text-xs"
                      >
                        <span className="font-mono font-bold">{c.plate}</span>
                        <span className="text-muted">{formatHours(c.ms)}</span>
                      </Link>
                    </li>
                  ))}
                  {w.cars.length > maxCars && (
                    <li className="px-1 py-1 text-xs text-muted">y {w.cars.length - maxCars} más</li>
                  )}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
