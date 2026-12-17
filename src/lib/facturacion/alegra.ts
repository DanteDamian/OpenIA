import "server-only";
import { alegraId } from "./model";

export function alegraCredentials() {
  const user = process.env.ALEGRA_API_USER?.trim();
  const token = process.env.ALEGRA_API_TOKEN?.trim();
  return user && token ? { user, token } : null;
}

export function billingConfig() {
  const credentials = alegraCredentials();
  const templateId = alegraId(process.env.ALEGRA_NUMBER_TEMPLATE_ID);
  return credentials && templateId ? { ...credentials, templateId } : null;
}

export class AlegraError extends Error {
  constructor(public status: number, public code?: number) {
    super("Alegra API request failed");
  }
}

export async function alegra(path: string, body?: unknown, key?: string): Promise<unknown> {
  const config = alegraCredentials();
  if (!config) throw new AlegraError(503);
  const headers: Record<string, string> = {
    Authorization: "Basic " + Buffer.from(config.user + ":" + config.token).toString("base64"),
    Accept: "application/json",
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (key) headers["Idempotency-Key"] = key;
  const response = await fetch("https://api.alegra.com/api/v1/" + path, {
    method: body === undefined ? "GET" : "POST", headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(12000),
  });
  const data = await response.json().catch(() => null);
  if (response.status === 303 && key && data?.resource) return data.resource;
  if (!response.ok) throw new AlegraError(response.status, typeof data?.code === "number" ? data.code : undefined);
  return data;
}

export function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function rows(value: unknown) {
  if (!Array.isArray(value)) throw new AlegraError(502);
  return value.map(record);
}

export async function options(endpoint: "items" | "taxes") {
  const list = [];
  for (let start = 0; ; start += 30) {
    const page = rows(await alegra(endpoint + (endpoint === "items" ? "?status=active&limit=30&start=" + start : "")));
    list.push(...page.flatMap(item => {
      const id = alegraId(item.id);
      if (!id || typeof item.name !== "string") return [];
      return [{ id, name: item.name + (endpoint === "taxes" && item.percentage != null ? " · " + item.percentage + "%" : "") }];
    }));
    if (endpoint === "taxes" || page.length < 30) return list;
    if (start >= 270) throw new AlegraError(422);
  }
}

export function invoiceInfo(value: unknown) {
  const invoice = record(value);
  const stamp = record(invoice.stamp);
  const numberTemplate = record(invoice.numberTemplate);
  const currency = record(invoice.currency);
  const https = (url: unknown) => {
    try { return typeof url === "string" && new URL(url).protocol === "https:" ? url : null; }
    catch { return null; }
  };
  const fiscal = invoice.emissionStatus ?? invoice.emission_status;
  return {
    id: alegraId(invoice.id),
    templateId: alegraId(numberTemplate.id),
    clientId: alegraId(record(invoice.client).id ?? invoice.client),
    clientName: typeof record(invoice.client).name === "string" ? String(record(invoice.client).name) : "",
    fiscal: typeof fiscal === "string" ? fiscal : "",
    status: typeof invoice.status === "string" ? invoice.status : "",
    number: typeof numberTemplate.fullNumber === "string" ? numberTemplate.fullNumber : null,
    cufe: typeof stamp.cufe === "string" ? stamp.cufe : typeof invoice.cufe === "string" ? invoice.cufe : null,
    currency: typeof currency.code === "string" ? currency.code : null,
    total: typeof invoice.total === "number" || typeof invoice.total === "string" ? invoice.total : null,
    pdf: https(invoice.pdf), xml: https(invoice.xml),
    items: Array.isArray(invoice.items) ? invoice.items.map(record).map(item => ({
      name: typeof item.name === "string" ? item.name : "Servicio",
      description: typeof item.description === "string" ? item.description : "",
      quantity: Number(item.quantity), price: Number(item.price),
    })) : [],
  };
}
