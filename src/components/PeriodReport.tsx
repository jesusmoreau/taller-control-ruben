"use client";

import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import { DOT, Row, Section, Stat, WorkSection } from "@/components/report-ui";
import { Notice, Skeleton } from "@/components/ui";
import { buildPeriodReport, buildWorkReport, type PeriodReport, type ReportEvent } from "@/lib/report";
import { periodDays, periodEnd, periodStart, periodTitle, shiftPeriod, type PeriodKind } from "@/lib/period";
import { STATUSES, STATUS_INFO, type WorkStatus } from "@/lib/status";
import type { WorkSession } from "@/lib/types";
import { formatDuration } from "@/lib/tags";
import { formatDate } from "@/lib/time";
import { useNow } from "@/lib/useNow";

// Reporte de una semana (lunes a domingo) o de un mes natural, comparado con el periodo anterior.

const NAMES: Record<PeriodKind, { current: string; previous: string; next: string; unit: string }> = {
  week: { current: "Esta semana", previous: "Semana anterior", next: "Semana siguiente", unit: "la semana" },
  month: { current: "Este mes", previous: "Mes anterior", next: "Mes siguiente", unit: "el mes" },
};

type Data = {
  start: number;
  events: ReportEvent[];
  statuses: Record<string, WorkStatus>;
  sessions: WorkSession[];
};

function delta(current: number, previous: number): string | null {
  const d = current - previous;
  if (d === 0) return "= que antes";
  return `${d > 0 ? "+" : "−"}${Math.abs(d)} vs. antes`;
}

export function PeriodView({ kind }: { kind: PeriodKind }) {
  const names = NAMES[kind];
  const current = periodStart(kind, new Date());
  const [start, setStart] = useState(current);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const isCurrent = start === current;

  useEffect(() => {
    let cancelled = false;
    const iso = (t: number) => encodeURIComponent(new Date(t).toISOString());
    fetch(`/api/report?from=${iso(start)}&until=${iso(periodEnd(kind, start))}`)
      .then(async (res) => ({ ok: res.ok, body: await res.json() }))
      .then(({ ok, body }) => {
        if (cancelled) return;
        if (!ok) setError(body.error ?? "No se pudo cargar el reporte");
        else {
          setError("");
          setData({ start, events: body.events, statuses: body.statuses, sessions: body.sessions ?? [] });
        }
      })
      .catch(() => !cancelled && setError("No se pudo cargar el reporte"));
    return () => {
      cancelled = true;
    };
  }, [kind, start]);

  const loading = !data || data.start !== start;
  const now = useNow();

  // El periodo anterior sale de los mismos eventos: la API trae todo lo anterior al final del periodo.
  const { report, previous } = useMemo(() => {
    if (!data) return { report: null, previous: null };
    const e = periodEnd(kind, data.start);
    const prevStart = shiftPeriod(kind, data.start, -1);
    return {
      report: buildPeriodReport(data.events, data.statuses, periodDays(data.start, e), e),
      previous: buildPeriodReport(data.events, data.statuses, periodDays(prevStart, data.start), data.start),
    };
  }, [data, kind]);

  const work = useMemo(() => {
    if (!data) return [];
    const e = periodEnd(kind, data.start);
    return buildWorkReport(data.sessions, data.start, e, Math.min(e, now));
  }, [data, kind, now]);

  const title = periodTitle(kind, start);

  return (
    <>
      <section className="animate-fade-up">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setStart(shiftPeriod(kind, start, -1))}
            aria-label={names.previous}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line bg-surface transition active:scale-95"
          >
            <Icon name="left" size={20} />
          </button>
          <div className="min-w-0 flex-1 text-center">
            <span className="block truncate text-xl font-bold first-letter:uppercase tracking-tight">
              {isCurrent ? names.current : title}
            </span>
            <span className="block text-xs text-muted first-letter:uppercase">
              {isCurrent ? title : `Hace ${periodsAgo(kind, start, current)}`}
            </span>
          </div>
          <button
            onClick={() => setStart(shiftPeriod(kind, start, 1))}
            disabled={isCurrent}
            aria-label={names.next}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line bg-surface transition active:scale-95 disabled:opacity-30"
          >
            <Icon name="right" size={20} />
          </button>
        </div>

        {report && previous && !loading && (
          <div className="mt-4 grid grid-cols-4 divide-x divide-line rounded-2xl border border-line bg-surface py-3 text-center shadow-card">
            <Stat value={report.entered} label="entraron" delta={delta(report.entered, previous.entered)} />
            <Stat value={report.exited} label="salieron" delta={delta(report.exited, previous.exited)} />
            <Stat value={report.insideAtEnd} label={isCurrent ? "dentro ahora" : "dentro al cierre"} />
            <Stat
              value={report.avgStayMs != null ? formatDuration(report.avgStayMs) : "—"}
              label="estancia media"
            />
          </div>
        )}

        {report && !loading && report.insideAtEnd > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm">
            {[...STATUSES, "none" as const].map((s) =>
              report.insideByStatus[s] ? (
                <span key={s} className="inline-flex items-center gap-1.5">
                  <span className={`h-2.5 w-2.5 rounded-full ${DOT[s]}`} />
                  <span className="font-semibold tabular-nums">{report.insideByStatus[s]}</span>
                  <span className="text-muted">{s === "none" ? "sin estado" : STATUS_INFO[s].label.toLowerCase()}</span>
                </span>
              ) : null,
            )}
          </div>
        )}
        {!isCurrent && report && !loading && (
          <p className="mt-2 text-center text-xs text-muted">Los colores son los del semáforo actual.</p>
        )}
      </section>

      {error && <Notice tone="danger">{error}</Notice>}

      {loading && !error && (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-40" />
        </div>
      )}

      {report && !loading && (
        <>
          <DayChart kind={kind} report={report} now={now} />

          <WorkSection work={work} empty={`No hay tiempo de trabajo registrado en ${names.unit}.`} maxCars={6} />

          <Section
            title="Estancias más largas"
            hint={`Coches que salieron en ${names.unit}, por tiempo dentro del taller`}
            count={report.longest.length}
            empty={`Ningún coche salió en ${names.unit}.`}
          >
            {report.longest.map((s) => (
              <Row
                key={`${s.plate}-${s.exitAt}`}
                car={{
                  plate: s.plate,
                  status: s.status,
                  at: s.exitAt,
                  tag: null,
                  body: "",
                  insideSince: null,
                  stayMs: s.ms,
                  lastActivity: null,
                }}
                aside={<span className="font-semibold">{formatDuration(s.ms)}</span>}
              >
                Salió {formatDate(s.exitAt)}
              </Row>
            ))}
          </Section>
        </>
      )}
    </>
  );
}

function periodsAgo(kind: PeriodKind, start: number, current: number): string {
  const a = new Date(start);
  const b = new Date(current);
  if (kind === "month") {
    const n = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
    return n === 1 ? "1 mes" : `${n} meses`;
  }
  const n = Math.round((current - start) / (7 * 86_400_000));
  return n === 1 ? "1 semana" : `${n} semanas`;
}

/** Barras de llegadas y salidas por día. */
function DayChart({ kind, report, now }: { kind: PeriodKind; report: PeriodReport; now: number }) {
  const max = Math.max(1, ...report.days.flatMap((d) => [d.entered, d.exited]));
  const label = (t: number) =>
    kind === "week"
      ? new Date(t).toLocaleDateString("es-ES", { weekday: "narrow" })
      : String(new Date(t).getDate());
  // En el mes solo se rotulan algunos días para que quepa en el móvil.
  const showLabel = (i: number) => kind === "week" || i === 0 || (i + 1) % 5 === 0;

  return (
    <section className="animate-fade-up rounded-2xl border border-line bg-surface p-3 shadow-card">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">Por día</h2>
        <div className="flex items-center gap-3 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm bg-accent" /> entradas
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm bg-muted/50" /> salidas
          </span>
        </div>
      </div>
      <div className="flex h-28 items-end gap-[2px]">
        {report.days.map((d) => {
          const future = d.start > now;
          return (
            <div
              key={d.start}
              className={`flex h-full min-w-0 flex-1 items-end justify-center gap-px ${future ? "opacity-30" : ""}`}
              title={`${new Date(d.start).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "short" })}: ${d.entered} entradas, ${d.exited} salidas`}
            >
              <div className="w-1/2 max-w-3 rounded-t-sm bg-accent" style={{ height: `${(d.entered / max) * 100}%` }} />
              <div className="w-1/2 max-w-3 rounded-t-sm bg-muted/50" style={{ height: `${(d.exited / max) * 100}%` }} />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-[2px]">
        {report.days.map((d, i) => (
          <span key={d.start} className="min-w-0 flex-1 text-center text-[10px] uppercase tabular-nums text-muted">
            {showLabel(i) ? label(d.start) : ""}
          </span>
        ))}
      </div>
    </section>
  );
}
