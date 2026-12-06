// Semanas (de lunes a domingo) y meses naturales en la hora local del móvil.
// Las fechas se construyen con año/mes/día para que los cambios de hora no muevan los límites.

export type PeriodKind = "week" | "month";

/** Inicio (00:00) del periodo que contiene la fecha. */
export function periodStart(kind: PeriodKind, ref: Date): number {
  if (kind === "month") return new Date(ref.getFullYear(), ref.getMonth(), 1).getTime();
  const sinceMonday = (ref.getDay() + 6) % 7;
  return new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - sinceMonday).getTime();
}

/** Inicio del periodo desplazado n periodos (negativo = hacia atrás). */
export function shiftPeriod(kind: PeriodKind, start: number, n: number): number {
  const d = new Date(start);
  return kind === "month"
    ? new Date(d.getFullYear(), d.getMonth() + n, 1).getTime()
    : new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * n).getTime();
}

export function periodEnd(kind: PeriodKind, start: number): number {
  return shiftPeriod(kind, start, 1);
}

/** Inicio de cada día del periodo [start, end). */
export function periodDays(start: number, end: number): number[] {
  const days: number[] = [];
  const d = new Date(start);
  for (let i = 0; ; i++) {
    const t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i).getTime();
    if (t >= end) return days;
    days.push(t);
  }
}

const dayMonth = (t: number) => new Date(t).toLocaleDateString("es-ES", { day: "numeric", month: "short" });

/** "24 nov – 30 nov" o "noviembre de 2026". */
export function periodTitle(kind: PeriodKind, start: number): string {
  if (kind === "month") return new Date(start).toLocaleDateString("es-ES", { month: "long", year: "numeric" });
  const last = new Date(periodEnd(kind, start) - 1);
  return `${dayMonth(start)} – ${dayMonth(last.getTime())}`;
}
