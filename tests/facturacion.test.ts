import { describe, expect, it } from "vitest";
import { canBill, readDraft } from "@/lib/facturacion/model";

const id = "3f0833b2-16da-4efb-87f0-557789a5fbca";
const item = { itemId: "123", taxId: "6", quantity: "2", price: "12345.30", description: "Hito SIG" };
const draft = { id, clientId: id, contractId: null, date: "2026-12-16", dueDate: "2026-12-20", items: [item] };

describe("Facturación de servicios", () => {
  it("preserva referencias y adapta conceptos para el borrador de Alegra", () => {
    expect(readDraft(draft)).toMatchObject({ clientId: id, items: [{ id: 123, quantity: 2, price: 12345.3, tax: [{ id: 6 }] }] });
  });
  it("rechaza vencimientos inválidos y exige una decisión explícita sobre impuestos", () => {
    expect(readDraft({ ...draft, dueDate: "2026-12-15" })).toBeNull();
    expect(readDraft({ ...draft, date: "2026-11-31" })).toBeNull();
    expect(readDraft({ ...draft, items: [{ ...item, taxId: "" }] })).toBeNull();
    expect(readDraft({ ...draft, items: [{ ...item, price: "0.001" }] })).toBeNull();
    expect(readDraft({ ...draft, items: [{ ...item, taxId: "none" }] })?.items[0].tax).toEqual([]);
  });
  it("limita facturación a administración y contabilidad", () => {
    expect(canBill("admin") && canBill("accountant")).toBe(true);
    expect(canBill("viewer") || canBill("manager")).toBe(false);
  });
});

