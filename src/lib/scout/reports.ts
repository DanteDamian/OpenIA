const bogotaDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" });
const dateLabel = new Intl.DateTimeFormat("es-CO", { timeZone: "UTC", dateStyle: "long" });

export function scoutToday(now = new Date()) {
  return bogotaDay.format(now);
}

export function scoutDate(isoDay: string) {
  return dateLabel.format(new Date(isoDay + "T00:00:00Z"));
}

export function scoutDeadlineStatus(deadline: string, today: string) {
  if (deadline < today) return "Plazo publicado transcurrido";
  if (deadline === today) return "Cierre hoy · confirma la hora";
  return "Cierre publicado · sujeto a cambios";
}

export function canReadScoutReport(organizationSlug: string | null | undefined) {
  return organizationSlug === "aigenterra";
}

type Source = { title: string; next: string; url: string };
type Opportunity = Source & { id: string; issuer: string; country: string; deadline: string; status: string };
type Idea = Source & { score: number };
type Prospect = Source & { kind: string };
type ScoutReport = {
  id: string; date: string; type: string; title: string; summary: string;
  opportunities: Opportunity[]; ideas: Idea[]; prospects: Prospect[];
};

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}
function isoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function hasSource(value: unknown): value is Record<string, unknown> & Source {
  if (!record(value) || !nonEmpty(value.title) || !nonEmpty(value.next) || !nonEmpty(value.url)) return false;
  try {
    const url = new URL(value.url);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch { return false; }
}
function validOpportunity(value: unknown): value is Opportunity {
  return hasSource(value) && nonEmpty(value.id) && nonEmpty(value.issuer) &&
    nonEmpty(value.country) && isoDate(value.deadline) && nonEmpty(value.status);
}
function validIdea(value: unknown): value is Idea {
  return hasSource(value) && typeof value.score === "number" && Number.isInteger(value.score) &&
    value.score >= 0 && value.score <= 100;
}
function validProspect(value: unknown): value is Prospect {
  return hasSource(value) && nonEmpty(value.kind);
}
function unique<T>(entries: T[], key: (entry: T) => string) {
  return new Set(entries.map(key)).size === entries.length;
}
function validReport(value: unknown): value is ScoutReport {
  return record(value) && typeof value.id === "string" && /^[a-z0-9-]{1,80}$/.test(value.id) &&
    isoDate(value.date) && nonEmpty(value.title) && nonEmpty(value.type) && nonEmpty(value.summary) &&
    Array.isArray(value.opportunities) && value.opportunities.every(validOpportunity) &&
    unique(value.opportunities, entry => entry.id) &&
    Array.isArray(value.ideas) && value.ideas.every(validIdea) && unique(value.ideas, entry => entry.title) &&
    Array.isArray(value.prospects) && value.prospects.every(validProspect) && unique(value.prospects, entry => entry.title);
}

// The value comes from server-only runtime configuration, not from the public repository.
export function parseScoutReports(raw: string | undefined) {
  if (!raw?.trim()) return { reports: [] as ScoutReport[], invalid: false };
  try {
    const value: unknown = JSON.parse(raw);
    if (Array.isArray(value) && value.every(validReport) && unique(value, entry => entry.id)) {
      return { reports: value.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)), invalid: false };
    }
  } catch { /* Render a safe status without returning the payload. */ }
  return { reports: [] as ScoutReport[], invalid: true };
}
