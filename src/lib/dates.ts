const TIME_ZONE = "America/Sao_Paulo";

const shortDate = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" });

/** Hoje no fuso da empresa, como AAAA-MM-DD. */
export function todayIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(now);
}

/** Formata uma coluna `date`, que nao tem fuso. */
export function formatDueDate(date: string): string {
  return shortDate.format(new Date(`${date}T00:00:00Z`)).replace(".", "");
}

export function isOverdue(date: string | null, completedAt: string | null, now: Date = new Date()): boolean {
  return Boolean(date) && !completedAt && (date as string) < todayIso(now);
}

/** Soma dias a uma data AAAA-MM-DD, sem depender do fuso de quem roda. */
export function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

/** Dias de `today` ate `date`: 0 e hoje, 1 amanha, -1 ontem. */
export function daysUntil(date: string, today: string): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

/** Domingo da semana de `date`: a semana vai de segunda a domingo. */
export function endOfWeek(date: string): string {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, weekday === 0 ? 0 : 7 - weekday);
}

export type DueBucket = "overdue" | "today" | "week" | "later" | "none" | "past";

/** Faixa de prazo. Tarefa encerrada com data antiga nao esta atrasada: fica em `past`. */
export function dueBucket(date: string | null, today: string, open: boolean): DueBucket {
  if (!date) return "none";
  if (date < today) return open ? "overdue" : "past";
  if (date === today) return "today";
  return date <= endOfWeek(today) ? "week" : "later";
}

const relative = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" });
const steps: [Intl.RelativeTimeFormatUnit, number][] = [
  ["second", 60],
  ["minute", 60],
  ["hour", 24],
  ["day", 30],
  ["month", 12],
  ["year", Infinity],
];

/** "agora", "há 5 minutos", "ontem": para "editado por fulano há X". */
export function timeAgo(iso: string, now: Date = new Date()): string {
  let value = Math.round((new Date(iso).getTime() - now.getTime()) / 1000);
  if (Math.abs(value) < 45) return relative.format(0, "second");
  for (const [unit, size] of steps) {
    if (Math.abs(value) < size) return relative.format(value, unit);
    value = Math.round(value / size);
  }
  return relative.format(value, "year");
}

/** Data completa dentro de 2000 a 2100. Barra datas como 0002-12-25, que surgem no meio da digitacao. */
export function isReasonableDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  if (year < 2000 || year > 2100) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
