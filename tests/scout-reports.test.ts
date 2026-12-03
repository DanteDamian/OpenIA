import { describe, expect, it } from "vitest";
import { canReadScoutReport, parseScoutReports, scoutDate, scoutDeadlineStatus, scoutToday } from "@/lib/scout/reports";

const mockOpportunity = { id: "TEST-001", title: "Prueba", issuer: "Entidad de prueba", country: "Colombia", deadline: "2026-12-10", status: "Evaluar", next: "Confirmar requisitos", url: "https://example.com/notice" };
const mockReport = { id: "prueba-1", date: "2026-12-03", type: "Semanal", title: "Informe de prueba", summary: "Contenido de prueba", opportunities: [mockOpportunity], ideas: [], prospects: [] };

describe("Reportes de Scout", () => {
  it("delimita el historial a la organización AigenTerra", () => {
    expect(canReadScoutReport("aigenterra")).toBe(true);
    for (const slug of [undefined, null, "otro-cliente", "aigenterra-test"]) expect(canReadScoutReport(slug)).toBe(false);
  });

  it("calcula el día en Bogotá y distingue el cierre vigente y transcurrido", () => {
    expect(scoutToday(new Date("2026-12-11T04:59:00Z"))).toBe("2026-12-10");
    expect(scoutToday(new Date("2026-12-11T05:00:00Z"))).toBe("2026-12-11");
    expect(scoutDeadlineStatus("2026-12-10", "2026-12-09")).toMatch(/sujeto a cambios/);
    expect(scoutDeadlineStatus("2026-12-10", "2026-12-10")).toMatch(/confirma la hora/);
    expect(scoutDeadlineStatus("2026-12-10", "2026-12-11")).toMatch(/transcurrido/);
    expect(scoutDate("2026-12-10")).toContain("10 de diciembre");
  });

  it("ordena por fecha y tolera la falta de configuración", () => {
    const latest = { ...mockReport, id: "prueba-2", date: "2026-12-04" };
    expect(parseScoutReports(JSON.stringify([mockReport, latest]))).toEqual({ reports: [latest, mockReport], invalid: false });
    expect(parseScoutReports(undefined)).toEqual({ reports: [], invalid: false });
  });

  it("rechaza documentos malformados, duplicados, fechas inválidas y enlaces inseguros", () => {
    expect(parseScoutReports("{")).toEqual({ reports: [], invalid: true });
    for (const reports of [
      [mockReport, mockReport],
      [{ ...mockReport, opportunities: [mockOpportunity, mockOpportunity] }],
      [{ ...mockReport, date: "2026-02-30" }],
      [{ ...mockReport, opportunities: [{ ...mockOpportunity, url: "javascript:alert(1)" }] }],
    ]) expect(parseScoutReports(JSON.stringify(reports))).toEqual({ reports: [], invalid: true });
  });
});
