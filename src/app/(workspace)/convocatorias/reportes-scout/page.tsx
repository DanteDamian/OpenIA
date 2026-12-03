import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAccess } from "@/lib/auth/session";
import { canReadScoutReport, scoutDate, scoutDeadlineStatus, parseScoutReports, scoutToday } from "@/lib/scout/reports";

export const dynamic = "force-dynamic";

const action = "text-teal-800 underline underline-offset-4";
const timestamp = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", dateStyle: "medium", timeStyle: "short" });

function SourceLink({ url, children }: { url: string; children: string }) {
  return <a className={action} href={url} target="_blank" rel="noopener noreferrer">{children} <span aria-hidden="true">↗</span></a>;
}

export default async function ScoutReportsPage() {
  const access = await requireAccess();
  const db = access.supabase;
  const org = access.organizationId;
  // Selected organization is resolved from an active membership, not a raw cookie.
  const { data: organization } = await db.from("organizations").select("slug").eq("id", org).maybeSingle();
  if (!canReadScoutReport(organization?.slug)) notFound();

  const today = scoutToday();
  const { reports, invalid } = parseScoutReports(process.env.AIGENTERRA_SCOUT_REPORTS_JSON);
  const [recentRun, activeSources, upcoming] = await Promise.all([
    db.from("radar_runs").select("started_at,status,checked_sources").eq("organization_id", org)
      .order("started_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("radar_sources").select("id", { count: "exact", head: true }).eq("organization_id", org).eq("enabled", true),
    db.from("radar_opportunities").select("id", { count: "exact", head: true }).eq("organization_id", org)
      .eq("verification_status", "Verificada abierta").gte("deadline_on", today),
  ]);

  return <main className="space-y-6">
    <nav aria-label="Navegación de inteligencia comercial" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
      <Link className={action} href="/convocatorias">← Convocatorias</Link>
      <Link className={action} href="/convocatorias/radar">Radar GeoIA</Link>
      <Link className={action} href="/convocatorias/radar/fuentes">Fuentes de consulta</Link>
    </nav>
    <header>
      <p className="eyebrow">CONVOCATORIAS / INTELIGENCIA COMERCIAL</p>
      <h1 className="mt-2 text-3xl font-semibold">Reportes de AigenTerra Scout</h1>
      <p className="mt-2 max-w-3xl text-slate-600">Hallazgos para decidir qué investigar o evaluar. Este apartado no modifica convocatorias, responsables ni estados comerciales.</p>
    </header>

    <section className="card p-5" aria-labelledby="scout-radar">
      <h2 id="scout-radar" className="text-lg font-semibold">Estado del Radar GeoIA</h2>
      <p className="mt-1 text-sm text-slate-600">Datos del radar actual del CRM. No representan ejecuciones de Scout.</p>
      <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
        <div><dt className="text-slate-600">Fuentes habilitadas</dt><dd className="font-semibold">{activeSources.count ?? "No disponible"}</dd></div>
        <div><dt className="text-slate-600">Verificadas con cierre hoy o posterior</dt><dd className="font-semibold">{upcoming.count ?? "No disponible"}</dd></div>
        <div><dt className="text-slate-600">Última ejecución del CRM (Bogotá)</dt><dd className="font-semibold">{recentRun.error ? "No disponible" : recentRun.data
          ? <><time dateTime={recentRun.data.started_at}>{timestamp.format(new Date(recentRun.data.started_at))}</time><br />{({ failed: "Fallida", running: "En curso", completed: "Completada", partial: "Parcial" } as Record<string, string>)[recentRun.data.status] ?? recentRun.data.status} · {recentRun.data.checked_sources} fuentes</>
          : "Sin ejecuciones registradas"}</dd></div>
      </dl>
    </section>

    <section className="space-y-4" aria-labelledby="scout-history">
      <h2 id="scout-history" className="text-xl font-semibold">Historial de informes</h2>
      {invalid ? <p role="alert" className="card p-5 text-red-800">No fue posible leer los informes publicados.</p>
        : !reports.length && <p className="card p-5 text-slate-600">Aún no hay informes publicados.</p>}
      {reports.map(report => <article key={report.id} className="card space-y-5 p-5 sm:p-6" aria-labelledby={report.id}>
        <header>
          <p className="text-sm font-semibold text-teal-800">{report.type} · <time dateTime={report.date}>{scoutDate(report.date)}</time></p>
          <h3 id={report.id} className="mt-1 text-xl font-semibold">{report.title}</h3>
          <p className="mt-2 text-slate-700">{report.summary}</p>
        </header>
        <section aria-label="Oportunidades revisadas">
          <h4 className="font-semibold">Oportunidades revisadas</h4>
          <p className="mt-1 text-sm text-slate-600">Fechas del aviso original. Confirma vigencia, hora y requisitos en la fuente oficial. No hay elegibilidad confirmada.</p>
          <ul className="mt-3 grid gap-3 lg:grid-cols-3">
            {report.opportunities.map(item => <li className="rounded-lg border border-slate-200 p-4 text-sm" key={item.id}>
              <h5 className="font-semibold">{item.title}</h5>
              <p className="mt-1 text-slate-600">{item.issuer} · {item.country} · {item.id}</p>
              <p className="mt-2">{item.status} · <time dateTime={item.deadline}>{scoutDate(item.deadline)}</time></p>
              <p className="text-slate-600">{scoutDeadlineStatus(item.deadline, today)}</p>
              <p className="my-2">{item.next}</p><SourceLink url={item.url}>Aviso oficial</SourceLink>
            </li>)}
          </ul>
        </section>
        <div className="grid gap-5 lg:grid-cols-2">
          <section aria-label="Ideas de negocio">
            <h4 className="font-semibold">Ideas de negocio</h4>
            <p className="mt-1 text-sm text-slate-600">Puntuaciones preliminares, no validación de demanda.</p>
            <ul className="mt-2 divide-y divide-slate-200">
              {report.ideas.map(idea => <li className="py-3 text-sm" key={idea.title}><strong>{idea.title} · {idea.score}/100</strong><p className="my-1">{idea.next}</p><SourceLink url={idea.url}>Evidencia pública</SourceLink></li>)}
            </ul>
          </section>
          <section aria-label="Prospectos y referencias">
            <h4 className="font-semibold">Prospectos y referencias</h4>
            <p className="mt-1 text-sm text-slate-600">Investigación pública, sin contactos ni negociaciones.</p>
            <ul className="mt-2 divide-y divide-slate-200">
              {report.prospects.map(prospect => <li className="py-3 text-sm" key={prospect.title}><strong>{prospect.title}</strong><span className="ml-2 text-slate-600">{prospect.kind}</span><p className="my-1">{prospect.next}</p><SourceLink url={prospect.url}>Señal pública</SourceLink></li>)}
            </ul>
          </section>
        </div>
      </article>)}
    </section>
  </main>;
}
