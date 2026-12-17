import { validUuid } from "@/lib/auth/validation";
import { validDate } from "@/lib/business/validation";

export function alegraId(value: unknown) {
  const id = typeof value === "number" || typeof value === "string" ? String(value) : "";
  return /^[1-9]\d{0,14}$/.test(id) ? id : null;
}

export function readDraft(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { id, clientId, contractId, date, dueDate, items } = value as Record<string, unknown>;
  if (!validUuid(id) || !validUuid(clientId) || (contractId !== null && !validUuid(contractId))) return null;
  if (typeof date !== "string" || typeof dueDate !== "string") return null;
  if (![date, dueDate].every(day => { try { return validDate(day); } catch { return false; } }) || dueDate < date) return null;
  if (!Array.isArray(items) || !items.length || items.length > 12) return null;
  const lines = [];
  for (const value of items) {
    if (!value || typeof value !== "object") return null;
    const itemId = alegraId(value.itemId);
    const taxId = value.taxId === "none" ? null : alegraId(value.taxId);
    const description = typeof value.description === "string" ? value.description.trim() : "";
    if (!itemId || (!taxId && value.taxId !== "none") || description.length > 200) return null;
    if (typeof value.price !== "string" || !/^\d{1,10}(\.\d{1,2})?$/.test(value.price) || Number(value.price) <= 0) return null;
    if (typeof value.quantity !== "string" || !/^[1-9]\d{0,5}$/.test(value.quantity)) return null;
    lines.push({ id: Number(itemId), price: Number(value.price), quantity: Number(value.quantity),
      description, tax: taxId ? [{ id: Number(taxId) }] : [] });
  }
  return { id, clientId, contractId, date, dueDate, items: lines };
}

export function canBill(role: string) {
  return role === "admin" || role === "accountant";
}

export const fiscalLabels: Record<string, string> = {
  PENDING: "Borrador pendiente de emisión",
  STAMPED_AND_WAITING_RESPONSE: "Enviada · esperando respuesta DIAN",
  STAMPED_AND_ACCEPTED: "Validada por la DIAN",
  STAMPED_AND_ACCEPTED_WITH_OBSERVATIONS: "Validada con observaciones",
  STAMPED_AND_REJECTED: "Rechazada por la DIAN",
};
