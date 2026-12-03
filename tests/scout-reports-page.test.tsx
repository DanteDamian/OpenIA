import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ access: vi.fn(), from: vi.fn(), eq: vi.fn(), gte: vi.fn(), org: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ requireAccess: mocks.access }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("not-found"); } }));

import Reports from "../src/app/(workspace)/convocatorias/reportes-scout/page";

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("AIGENTERRA_SCOUT_REPORTS_JSON", JSON.stringify([{
    id: "reporte-prueba", date: "2026-12-03", type: "Inicial", title: "Informe privado de prueba",
    summary: "Contenido autorizado", opportunities: [], ideas: [], prospects: [],
  }]));
  mocks.org.mockResolvedValue({ data: { slug: "aigenterra" } });
  const query = {
    select: vi.fn(() => query), eq: mocks.eq, order: vi.fn(() => query), limit: vi.fn(() => query),
    maybeSingle: vi.fn(() => ({ data: { started_at: "2026-12-03T13:00:00Z", status: "failed", checked_sources: 2 } })),
    gte: mocks.gte, count: 4,
  };
  mocks.eq.mockReturnValue(query);
  mocks.gte.mockReturnValue(query);
  mocks.from.mockImplementation((table: string) => table === "organizations"
    ? { select: () => ({ eq: mocks.eq.mockImplementationOnce(() => ({ maybeSingle: mocks.org })) }) }
    : query);
  mocks.access.mockResolvedValue({ organizationId: "tenant-a", supabase: { from: mocks.from } });
});

afterEach(() => vi.unstubAllEnvs());

describe("Página de informes de Scout", () => {
  it("muestra el informe y los indicadores de la organización sin mezclar fuentes", async () => {
    const html = renderToStaticMarkup(await Reports());
    expect(html).toContain("Informe privado de prueba");
    expect(html).toContain("Fallida");
    expect(html).toContain("No representan ejecuciones de Scout");
    expect(html).toContain('href="/convocatorias/radar/fuentes"');
    expect(mocks.eq).toHaveBeenCalledWith("id", "tenant-a");
    expect(mocks.eq.mock.calls.filter(args => args[0] === "organization_id"))
      .toEqual(Array.from({ length: 3 }, () => ["organization_id", "tenant-a"]));
  });

  it("no lee el radar para una organización distinta", async () => {
    mocks.org.mockResolvedValue({ data: { slug: "tenant-b" } });
    await expect(Reports()).rejects.toThrow("not-found");
    expect(mocks.from.mock.calls).toEqual([["organizations"]]);
  });

  it("no consulta datos si el guard de sesión rechaza el acceso", async () => {
    mocks.access.mockRejectedValue(new Error("redirect-login"));
    await expect(Reports()).rejects.toThrow("redirect-login");
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
