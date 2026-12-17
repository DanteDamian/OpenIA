import { getAccess } from "@/lib/auth/session";
import { boundedJson, json } from "@/lib/auth/http";
import { sameOrigin, validUuid } from "@/lib/auth/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { alegra, AlegraError, billingConfig, invoiceInfo, record, rows } from "@/lib/facturacion/alegra";
import { alegraId, canBill, readDraft } from "@/lib/facturacion/model";

const table = "alegra_invoice_requests";

async function billingAccess() {
  const access = await getAccess();
  if (access.status !== "authorized" || !canBill(access.role)) return null;
  const { data } = await access.supabase.from("organizations").select("id")
    .eq("id", access.organizationId).eq("slug", "aigenterra").maybeSingle();
  return data ? access : null;
}

function providerFailure(error: unknown) {
  if (error instanceof AlegraError) {
    const code = error.code ? " Código de Alegra: " + error.code + "." : "";
    if (error.status === 401 || error.status === 403) return json({ error: "Alegra rechazó las credenciales o el acceso a la API." }, 502);
    if (error.status === 400 || error.status === 422) return json({ error: "Alegra rechazó los datos. Revisa cliente, impuestos y numeración." + code }, 422);
  }
  return json({ error: "No se pudo confirmar la operación en Alegra. Consulta su estado antes de volver a emitir." }, 502);
}

export async function GET(request: Request) {
  const access = await billingAccess();
  if (!access) return json({ error: "Sin acceso a facturación." }, 403);
  const id = new URL(request.url).searchParams.get("id");
  if (!validUuid(id)) return json({ error: "Documento inválido." }, 400);
  const { data, error } = await access.supabase.from(table).select("provider_id,submitted_at")
    .eq("organization_id", access.organizationId).eq("id", id).maybeSingle();
  if (error || !data?.provider_id) return json({ error: "Documento todavía no disponible en Alegra." }, 404);
  try {
    return json({ invoice: invoiceInfo(await alegra("invoices/" + data.provider_id + "?fields=pdf,xml")), submitted: !!data.submitted_at });
  } catch (error) { return providerFailure(error); }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: "Origen no autorizado." }, 403);
  const access = await billingAccess();
  if (!access) return json({ error: "Sin acceso a facturación." }, 403);
  const config = billingConfig();
  const admin = createSupabaseAdminClient();
  if (!config || !admin) return json({ error: "La conexión con Alegra está pendiente de configuración." }, 503);

  const body = record(await boundedJson(request));
  const id = body.id;
  if (!validUuid(id)) return json({ error: "Documento inválido." }, 400);
  const organization = access.organizationId;
  const read = () => admin.from(table).select("*").eq("organization_id", organization).eq("id", id).maybeSingle();
  const initial = await read();
  if (initial.error) return json({ error: "No se pudo consultar el registro de facturación." }, 503);
  let entry = initial.data;

  try {
    if (body.action === "issue") {
      if (!entry?.provider_id) return json({ error: "Primero crea y revisa el borrador." }, 409);
      if (entry.submitted_at) return json({ error: "Ya se intentó emitir. Consulta el estado o revisa la factura en Alegra." }, 409);
      const invoice = invoiceInfo(await alegra("invoices/" + entry.provider_id));
      if (invoice.id !== entry.provider_id || invoice.status !== "draft" || invoice.fiscal !== "PENDING" ||
          invoice.templateId !== config.templateId || invoice.clientId !== alegraId(record(entry.payload).client) || (invoice.currency && invoice.currency !== "COP")) {
        return json({ error: "La factura no está en borrador o cambió su numeración o moneda. Revísala en Alegra." }, 409);
      }
      const claim = await admin.from(table).update({ submitted_at: new Date().toISOString(), submitted_by: access.userId })
        .eq("organization_id", organization).eq("id", id).is("submitted_at", null).select("id").maybeSingle();
      if (!claim.data || claim.error) return json({ error: "El envío ya está en curso o no se pudo reservar." }, 409);
      await alegra("invoices/stamp", { ids: [entry.provider_id] });
      return json({ id, message: "Solicitud de emisión enviada a Alegra. Consulta la respuesta de la DIAN." });
    }
    if (body.action !== "draft") return json({ error: "Acción inválida." }, 400);

    if (!entry) {
      const draft = readDraft(body);
      if (!draft) return json({ error: "Revisa el cliente, fechas, servicios, valores e impuestos." }, 400);
      const { data: client, error } = await access.supabase.from("clients").select("document_number,status")
        .eq("organization_id", organization).eq("id", draft.clientId).maybeSingle();
      if (error || !client?.document_number || client.status !== "active") return json({ error: "El cliente activo debe tener identificación registrada." }, 400);
      if (draft.contractId) {
        const { data: contract } = await access.supabase.from("contracts").select("id")
          .eq("organization_id", organization).eq("client_id", draft.clientId).eq("id", draft.contractId).maybeSingle();
        if (!contract) return json({ error: "El contrato seleccionado no corresponde al cliente." }, 400);
      }
      const contacts = rows(await alegra("contacts?" + new URLSearchParams({ identification: client.document_number, type: "client", status: "active", limit: "30" })));
      const exact = contacts.filter(contact => String(record(contact.identificationObject).number ?? contact.identification ?? "") === client.document_number);
      const contactId = exact.length === 1 ? alegraId(exact[0].id) : null;
      if (!contactId) return json({ error: "Debe existir un solo cliente activo en Alegra con la misma identificación del CRM." }, 422);

      const payload = { status: "draft", client: Number(contactId), numberTemplate: { id: Number(config.templateId) },
        date: draft.date, dueDate: draft.dueDate, ...(draft.dueDate > draft.date ? { periodicity: "MANUAL" } : {}),
        items: draft.items, observations: "Referencia CRM " + id };
      const saved = await admin.from(table).upsert({
        id, organization_id: organization, client_id: draft.clientId, contract_id: draft.contractId,
        created_by: access.userId, payload,
      }, { onConflict: "id", ignoreDuplicates: true });
      if (saved.error) return json({ error: "No se pudo reservar el borrador en el CRM." }, 503);
      const reserved = await read();
      if (reserved.error || !reserved.data) return json({ error: "No se pudo verificar el borrador reservado." }, 409);
      entry = reserved.data;
    }
    if (entry.provider_id) return json({ id });
    // Alegra conserva la clave durante 24 h. Dejar margen para conciliar resultados inciertos.
    if (Date.now() - Date.parse(entry.created_at) >= 23 * 60 * 60 * 1000) {
      return json({ error: "Venció el plazo de reintento. Busca la referencia CRM del registro en Alegra antes de crear otro borrador." }, 409);
    }
    const invoice = invoiceInfo(await alegra("invoices", entry.payload, id));
    if (!invoice.id) return json({ error: "Alegra no devolvió el identificador. Reintenta desde el mismo registro." }, 502);
    const saved = await admin.from(table).update({ provider_id: invoice.id }).eq("organization_id", organization)
      .eq("id", id).is("provider_id", null);
    if (saved.error) return json({ error: "No se pudo registrar la respuesta. Reintenta desde el mismo registro." }, 503);
    return json({ id });
  } catch (error) {
    return providerFailure(error);
  }
}
