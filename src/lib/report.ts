// Reportes del día, de la semana y del mes. Del día: qué coches entraron, cuáles salieron, cuáles siguen en el taller
// con actividad y cuáles llevan el día sin movimiento (posibles atascados).

import type { WorkStatus } from "./status";
import { ENTRY_TAG, EXIT_TAGS, computeStays, splitTag } from "./tags";

export type ReportEvent = { id: string; plate: string; occurred_at: string; description: string };

export type ReportCar = {
  plate: string;
  status: WorkStatus | null;
  /** Hora del evento que lo coloca en la sección (llegada, salida o último evento del día). */
  at: string | null;
  /** Texto del evento: tipo y descripción. */
  tag: string | null;
  body: string;
  /** Llegada de la estancia que sigue abierta al cerrar el día. */
  insideSince: string | null;
  /** Salidas: tiempo que estuvo en el taller. */
  stayMs: number | null;
  /** Último evento antes de que acabe el día (para "sin movimiento"). */
  lastActivity: string | null;
};

export type DayReport = {
  entered: ReportCar[];
  exited: ReportCar[];
  active: ReportCar[];
  idle: ReportCar[];
  /** Coches dentro al cerrar el día, por color. */
  insideByStatus: Record<WorkStatus | "none", number>;
};

export function buildDayReport(
  events: ReportEvent[],
  statuses: Record<string, WorkStatus>,
  start: number,
  end: number,
): DayReport {
  const inDay = (iso: string) => {
    const t = new Date(iso).getTime();
    return t >= start && t < end;
  };
  const byPlate = new Map<string, ReportEvent[]>();
  for (const e of events) {
    if (new Date(e.occurred_at).getTime() >= end) continue;
    const list = byPlate.get(e.plate);
    if (list) list.push(e);
    else byPlate.set(e.plate, [e]);
  }

  const report: DayReport = {
    entered: [],
    exited: [],
    active: [],
    idle: [],
    insideByStatus: { red: 0, yellow: 0, green: 0, blue: 0, none: 0 },
  };
  const now = Math.min(end, Date.now());

  for (const [plate, list] of byPlate) {
    const stays = computeStays(list, now);
    const status = statuses[plate] ?? null;
    const base = { plate, status, insideSince: stays.openSince, stayMs: null, lastActivity: null };
    const today = list.filter((e) => inDay(e.occurred_at));

    // Un coche aparece una sola vez por sección aunque tenga llegadas o salidas repetidas:
    // la primera llegada del día y la última salida (sumando el tiempo de las estancias que cierra).
    const arrival = today.find((e) => splitTag(e.description).tag === ENTRY_TAG);
    if (arrival) report.entered.push({ ...base, at: arrival.occurred_at, ...splitTag(arrival.description) });
    const exits = today.filter((e) => EXIT_TAGS.includes(splitTag(e.description).tag!));
    if (exits.length) {
      const last = exits[exits.length - 1];
      const closed = exits.map((e) => stays.exitDurations.get(e.id)).filter((ms) => ms != null);
      report.exited.push({
        ...base,
        at: last.occurred_at,
        ...splitTag(last.description),
        stayMs: closed.length ? closed.reduce((a, b) => a + b, 0) : null,
      });
    }

    if (!stays.openSince) continue;
    report.insideByStatus[status ?? "none"]++;
    const enteredToday = inDay(stays.openSince);
    if (today.length) {
      // Con actividad hoy; los que entraron hoy ya salen en "Entraron".
      if (!enteredToday) {
        const last = today[today.length - 1];
        const { tag, body } = splitTag(last.description);
        report.active.push({ ...base, at: last.occurred_at, tag, body });
      }
    } else {
      const last = list[list.length - 1];
      report.idle.push({ ...base, at: null, tag: null, body: "", lastActivity: last.occurred_at });
    }
  }

  const byAt = (a: ReportCar, b: ReportCar) => (a.at ?? "").localeCompare(b.at ?? "");
  report.entered.sort(byAt);
  report.exited.sort(byAt);
  report.active.sort(byAt);
  // Los que llevan más tiempo parados, primero.
  report.idle.sort((a, b) => (a.lastActivity ?? "").localeCompare(b.lastActivity ?? ""));
  return report;
}

// ── Tiempo por operario en el día ─────────────────────────────────────────────

export type WorkerDay = {
  workerId: string;
  name: string;
  totalMs: number;
  /** Tiempo sin coche. */
  freeMs: number;
  /** Tiempo por coche, de más a menos. */
  cars: { plate: string; ms: number }[];
  running: boolean;
};

type Session = { workerId: string; workerName: string; plate: string | null; startedAt: string; endedAt: string | null };

/** Suma el tiempo de cada operario dentro del día (recortando los tramos que lo cruzan). */
export function buildWorkReport(sessions: Session[], start: number, end: number, now: number): WorkerDay[] {
  const byWorker = new Map<string, WorkerDay & { carMap: Map<string, number> }>();
  for (const s of sessions) {
    const from = Math.max(start, new Date(s.startedAt).getTime());
    const to = Math.min(end, s.endedAt ? new Date(s.endedAt).getTime() : now);
    const ms = to - from;
    if (ms <= 0) continue;
    let w = byWorker.get(s.workerId);
    if (!w) {
      w = { workerId: s.workerId, name: s.workerName, totalMs: 0, freeMs: 0, cars: [], running: false, carMap: new Map() };
      byWorker.set(s.workerId, w);
    }
    w.totalMs += ms;
    if (!s.endedAt) w.running = true;
    if (s.plate) w.carMap.set(s.plate, (w.carMap.get(s.plate) ?? 0) + ms);
    else w.freeMs += ms;
  }
  return [...byWorker.values()]
    .map(({ carMap, ...w }) => ({
      ...w,
      cars: [...carMap].map(([plate, ms]) => ({ plate, ms })).sort((a, b) => b.ms - a.ms),
    }))
    .sort((a, b) => b.totalMs - a.totalMs);
}

// ── Reporte de una semana o un mes ────────────────────────────────────────────

export type PeriodDayCount = { start: number; entered: number; exited: number };

export type FinishedStay = { plate: string; status: WorkStatus | null; ms: number; exitAt: string };

export type PeriodReport = {
  /** Coches distintos con alguna llegada en el periodo. */
  entered: number;
  /** Coches distintos con alguna salida en el periodo. */
  exited: number;
  /** Coches dentro al cerrar el periodo, por color. */
  insideByStatus: Record<WorkStatus | "none", number>;
  insideAtEnd: number;
  /** Llegadas y salidas de cada día (coches distintos por día). */
  days: PeriodDayCount[];
  /** Estancias que terminaron (salida) dentro del periodo. */
  stays: number;
  avgStayMs: number | null;
  /** Las estancias terminadas más largas, de más a menos. */
  longest: FinishedStay[];
};

/** dayStarts: inicio de cada día del periodo (hora local), en orden; end cierra el último. */
export function buildPeriodReport(
  events: ReportEvent[],
  statuses: Record<string, WorkStatus>,
  dayStarts: number[],
  end: number,
  top = 5,
): PeriodReport {
  const start = dayStarts[0] ?? end;
  const dayIndex = (t: number) => {
    let i = dayStarts.length - 1;
    while (i > 0 && dayStarts[i] > t) i--;
    return i;
  };
  const byPlate = new Map<string, ReportEvent[]>();
  for (const e of events) {
    if (new Date(e.occurred_at).getTime() >= end) continue;
    const list = byPlate.get(e.plate);
    if (list) list.push(e);
    else byPlate.set(e.plate, [e]);
  }

  const entered = new Set<string>();
  const exited = new Set<string>();
  const dayIn = dayStarts.map(() => new Set<string>());
  const dayOut = dayStarts.map(() => new Set<string>());
  const insideByStatus: PeriodReport["insideByStatus"] = { red: 0, yellow: 0, green: 0, blue: 0, none: 0 };
  const finished: FinishedStay[] = [];

  for (const [plate, list] of byPlate) {
    const stays = computeStays(list, end);
    const status = statuses[plate] ?? null;
    for (const e of list) {
      const t = new Date(e.occurred_at).getTime();
      if (t < start) continue;
      const { tag } = splitTag(e.description);
      if (tag === ENTRY_TAG) {
        entered.add(plate);
        dayIn[dayIndex(t)].add(plate);
      } else if (tag && EXIT_TAGS.includes(tag)) {
        exited.add(plate);
        dayOut[dayIndex(t)].add(plate);
        const ms = stays.exitDurations.get(e.id);
        if (ms != null) finished.push({ plate, status, ms, exitAt: e.occurred_at });
      }
    }
    if (stays.openSince) insideByStatus[status ?? "none"]++;
  }

  finished.sort((a, b) => b.ms - a.ms);
  return {
    entered: entered.size,
    exited: exited.size,
    insideByStatus,
    insideAtEnd: Object.values(insideByStatus).reduce((a, b) => a + b, 0),
    days: dayStarts.map((s, i) => ({ start: s, entered: dayIn[i].size, exited: dayOut[i].size })),
    stays: finished.length,
    avgStayMs: finished.length ? finished.reduce((a, s) => a + s.ms, 0) / finished.length : null,
    longest: finished.slice(0, top),
  };
}
