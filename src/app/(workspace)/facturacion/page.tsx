import { notFound } from "next/navigation";
import { requireAccess } from "@/lib/auth/session";
import { adminConfiguration } from "@/lib/supabase/admin";
import { alegra, alegraCredentials, billingConfig, options, rows } from "@/lib/facturacion/alegra";
import { alegraId, canBill } from "@/lib/facturacion/model";
import { bogotaToday } from "@/lib/business/deadline-alert";
import { BillingWorkspace } from "@/features/facturacion/workspace";

export default async function BillingPage() {
  const access = await requireAccess();
  if (!canBill(access.role)) notFound();
  const scope = await access.supabase.from("organizations").select("id")
    .eq("id", access.organizationId).eq("slug", "aigenterra").maybeSingle();
  if (!scope.data) notFound();

  const title = <h1 className="text-3xl font-semibold">Facturación electrónica</h1>;
  if (!alegraCredentials() || !adminConfiguration()) return <section className="space-y-4">
    {title}
    <p role="status" className="card p-5">Conexión con Alegra pendiente. El administrador debe configurar el usuario y el token de API en Vercel.</p>
  </section>;

  if (!billingConfig()) {
    try {
      const templates = rows(await alegra("number-templates?documentType=invoice&limit=30"));
      return <section className="space-y-4">
        {title}
        <p>Vincula en Vercel el ID de la numeración electrónica autorizada para AIGENTERRA.</p>
        <ul className="card space-y-2 p-5">{templates.flatMap(template => {
          const id = alegraId(template.id);
          return id ? [<li key={id}>{String(template.name ?? template.prefix ?? "Numeración")} · ID <code>{id}</code></li>] : [];
        })}</ul>
      </section>;
    } catch {
      return <section className="space-y-4">{title}<p role="alert">Alegra no respondió a la consulta de numeraciones. Verifica las credenciales y el acceso a la API.</p></section>;
    }
  }

  const org = access.organizationId;
  const [clients, contracts, requests, catalog] = await Promise.all([
    access.supabase.from("clients").select("id,legal_name,document_number").eq("organization_id", org).eq("status", "active").not("document_number", "is", null).order("legal_name"),
    access.supabase.from("contracts").select("id,client_id,number,title").eq("organization_id", org).order("number"),
    access.supabase.from("alegra_invoice_requests").select("id,client_id,provider_id,submitted_at,created_at").eq("organization_id", org)
      .order("created_at", { ascending: false }).limit(100),
    Promise.all([options("items"), options("taxes")]).catch(() => null),
  ]);
  return <section className="space-y-5">
    {title}
    {(clients.error || contracts.error || requests.error)
      ? <p role="alert">No se pudieron consultar los registros de facturación.</p>
      : <BillingWorkspace date={bogotaToday()} clients={clients.data || []} contracts={contracts.data || []} requests={requests.data || []}
        services={catalog?.[0] ?? null} taxes={catalog?.[1] ?? []} />}
  </section>;
}
