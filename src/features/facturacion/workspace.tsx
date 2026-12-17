"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { fiscalLabels } from "@/lib/facturacion/model";
import type { invoiceInfo } from "@/lib/facturacion/alegra";

type Choice = { id: string; name: string };
type Client = { id: string; legal_name: string; document_number: string };
type Contract = { id: string; client_id: string; number: string; title: string };
type Entry = { id: string; client_id: string; provider_id: string | null; submitted_at: string | null; created_at: string };
type Invoice = ReturnType<typeof invoiceInfo>;
const inputClass = "mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2";
const money = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP" });

export function BillingWorkspace({ date, clients, contracts, requests, services, taxes }: {
  date: string; clients: Client[]; contracts: Contract[]; requests: Entry[]; services: Choice[] | null; taxes: Choice[];
}) {
  const router = useRouter();
  const [clientId, setClientId] = useState("");
  const [lineKeys, setLineKeys] = useState(["first"]);
  const [draftId, setDraftId] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [review, setReview] = useState<{ id: string; invoice: Invoice; submitted: boolean } | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  async function call(method: "GET" | "POST", id: string, body?: object) {
    const response = await fetch("/api/facturacion" + (method === "GET" ? "?id=" + id : ""), {
      method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "No se pudo completar la operación.");
    return result;
  }

  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try { await action(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudo completar la operación."); }
    finally { setBusy(false); router.refresh(); }
  }

  async function consult(id: string) {
    const result = await call("GET", id);
    setConfirmed(false);
    setReview({ id, invoice: result.invoice, submitted: result.submitted });
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const id = draftId || crypto.randomUUID();
    setDraftId(id);
    void perform(async () => {
      await call("POST", id, {
        action: "draft", id, clientId, contractId: values.get("contractId") || null,
        date: values.get("date"), dueDate: values.get("dueDate"),
        items: lineKeys.map(key => ({
          itemId: values.get(key + "-item"), price: values.get(key + "-price"),
          quantity: values.get(key + "-quantity"), taxId: values.get(key + "-tax"),
          description: values.get(key + "-description"),
        })),
      });
      form.reset();
      setClientId("");
      setLineKeys(["first"]);
      setDraftId("");
      await consult(id);
      setNotice("Borrador guardado en Alegra.");
    });
  }

  function issue() {
    if (!review || !confirmed) return;
    const id = review.id;
    void perform(async () => {
      setConfirmed(false);
      const result = await call("POST", id, { action: "issue", id });
      setReview({ ...review, submitted: true });
      await consult(id);
      setNotice(result.message);
    });
  }

  return <>
    {error && <p role="alert" className="card p-4 text-red-800">{error}</p>}
    {notice && <p role="status" className="card p-4">{notice}</p>}
    <section className="card space-y-4 p-5">
      <h2 className="text-xl font-semibold">Preparar factura en COP</h2>
      {(!services?.length || !clients.length) ? <p>{services === null
        ? "No se pudo consultar el catálogo de Alegra. Puedes consultar las facturas existentes."
        : "Debes tener un cliente identificado en el CRM y en Alegra y al menos un servicio activo en Alegra."}</p>
        : <form onSubmit={create} className="space-y-4">
          <fieldset disabled={busy} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label>Cliente<select required value={clientId} onChange={event => setClientId(event.target.value)} className={inputClass}>
                <option value="">Selecciona</option>{clients.map(client => <option key={client.id} value={client.id}>{client.legal_name} · {client.document_number}</option>)}
              </select></label>
              <label>Contrato<select key={clientId} className={inputClass} name="contractId">
                <option value="">Sin contrato vinculado</option>{contracts.filter(contract => contract.client_id === clientId)
                  .map(contract => <option key={contract.id} value={contract.id}>{contract.number} · {contract.title}</option>)}
              </select></label>
              <label>Fecha de factura<input className={inputClass} type="date" name="date" defaultValue={date} required /></label>
              <label>Fecha de vencimiento<input className={inputClass} type="date" name="dueDate" defaultValue={date} required /></label>
            </div>
            {lineKeys.map((key, index) => <fieldset key={key} className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-2">
              <legend className="px-2 font-medium">Concepto {index + 1}</legend>
              <label>Servicio de Alegra<select required name={key + "-item"} className={inputClass}><option value="">Selecciona</option>
                {services.map(service => <option key={service.id} value={service.id}>{service.name}</option>)}</select></label>
              <label>Detalle<input maxLength={200} name={key + "-description"} className={inputClass} /></label>
              <label>Cantidad<input className={inputClass} type="number" min="1" max="999999" step="1" defaultValue="1" name={key + "-quantity"} required /></label>
              <label>Valor unitario antes de impuestos<input className={inputClass} type="number" min="0.01" max="9999999999.99" step="0.01" name={key + "-price"} required /></label>
              <label>Impuesto<select className={inputClass} required name={key + "-tax"}><option value="">Selecciona</option>
                {taxes.map(tax => <option key={tax.id} value={tax.id}>{tax.name}</option>)}<option value="none">Sin impuesto asociado</option></select></label>
              {lineKeys.length > 1 && <button type="button" onClick={() => setLineKeys(keys => keys.filter(item => item !== key))} className="self-end text-sm underline">Quitar concepto</button>}
            </fieldset>)}
            <div className="flex flex-wrap items-center gap-4">
              <button type="button" disabled={lineKeys.length >= 12} className="text-sm underline" onClick={() => setLineKeys(keys => [...keys, crypto.randomUUID()])}>Añadir concepto</button>
              <button className="button-primary" type="submit">Guardar borrador en Alegra</button>
              {draftId && <button type="button" className="text-sm underline" onClick={() => { setDraftId(""); setError(""); }}>Iniciar otro borrador</button>}
            </div>
          </fieldset>
        </form>}
    </section>
    {review && <section className="card space-y-3 p-5">
      <h2 className="text-xl font-semibold">Revisión de factura {review.invoice.number || ""}</h2>
      {review.invoice.clientName && <p>Cliente {review.invoice.clientName}</p>}
      <p>{fiscalLabels[review.invoice.fiscal] || (review.submitted ? "Emisión por verificar en Alegra" : "Estado de Alegra · " + review.invoice.status)}</p>
      {review.invoice.cufe && <p className="break-all text-sm">CUFE {review.invoice.cufe}</p>}
      {review.invoice.items.length > 0 && <ul className="space-y-1">
        {review.invoice.items.map((item, index) => <li key={index}>{item.quantity} × {item.name} · {money.format(item.price)} {item.description && "· " + item.description}</li>)}
      </ul>}
      {review.invoice.total != null && <p><strong>Total {money.format(Number(review.invoice.total))}</strong></p>}
      <div className="flex flex-wrap gap-4">
        {review.invoice.pdf && <a className="underline" href={review.invoice.pdf} target="_blank" rel="noreferrer">Abrir PDF</a>}
        {review.invoice.xml && <a className="underline" href={review.invoice.xml} target="_blank" rel="noreferrer">Abrir XML</a>}
        <button disabled={busy} type="button" className="underline" onClick={() => void perform(() => consult(review.id))}>Consultar estado</button>
      </div>
      {!review.submitted && review.invoice.status === "draft" && review.invoice.fiscal === "PENDING" &&
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} /> Revisé los datos y autorizo el envío a la DIAN.</label>
          <button type="button" disabled={!confirmed || busy} onClick={issue} className="button-primary disabled:opacity-50">Emitir con Alegra</button>
        </div>}
    </section>}
    <section className="card space-y-3 p-5">
      <h2 className="text-xl font-semibold">Últimos registros</h2>
      {!requests.length && <p>Aún no hay facturas preparadas desde el CRM.</p>}
      {requests.map(entry => <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
        <div><p>{clients.find(client => client.id === entry.client_id)?.legal_name ?? "Cliente"}</p>
          <p className="break-all text-xs text-slate-600">{entry.provider_id ? "ID Alegra " + entry.provider_id : "Referencia CRM " + entry.id} · {entry.created_at.slice(0, 10)}</p></div>
        <button type="button" disabled={busy} className="text-sm underline" onClick={() => void perform(async () => {
          if (!entry.provider_id) await call("POST", entry.id, { action: "draft", id: entry.id });
          await consult(entry.id);
        })}>{entry.provider_id ? "Revisar factura" : "Recuperar borrador"}</button>
      </div>)}
    </section>
  </>;
}
