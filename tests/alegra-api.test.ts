import { afterEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { alegra, invoiceInfo } from "@/lib/facturacion/alegra";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("reuses the original invoice from an idempotent draft retry", async () => {
  vi.stubEnv("ALEGRA_API_USER", "test@example.invalid");
  vi.stubEnv("ALEGRA_API_TOKEN", "fixture");
  const result = { id: "123", status: "draft", emissionStatus: "PENDING" };
  const mockFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ resource: result }), { status: 303 }));
  vi.stubGlobal("fetch", mockFetch);
  expect(await alegra("invoices", { status: "draft" }, "request-key")).toEqual(result);
  expect(mockFetch).toHaveBeenCalledWith("https://api.alegra.com/api/v1/invoices", expect.objectContaining({
    method: "POST", redirect: "manual", headers: expect.objectContaining({ "Idempotency-Key": "request-key" }),
  }));
});

it("preserves the provider's tax validation status and accepts HTTPS download links", () => {
  expect(invoiceInfo({
    id: "2", status: "open", emissionStatus: "STAMPED_AND_REJECTED", stamp: { cufe: "test" },
    pdf: "https://example.invalid/invoice.pdf", xml: "javascript:alert(1)", numberTemplate: { id: "3", fullNumber: "FE-2" },
  })).toMatchObject({ id: "2", templateId: "3", number: "FE-2", fiscal: "STAMPED_AND_REJECTED",
    cufe: "test", pdf: "https://example.invalid/invoice.pdf", xml: null });
});
