import { PrismaClient } from "@prisma/client";
import type {
  CreditResult,
  EmailPreview,
  Equipment,
  FinancingTerms,
  ItemCalculation,
  ManagerStatus,
  SimulationRecord,
  SimulationTotals,
  ClientData
} from "./domain.js";
import type { Store } from "./store.js";

// Implementação PostgreSQL via Prisma. Os snapshots calculados ficam em
// colunas JSON para a simulação registrada nunca mudar retroativamente
// se a regra de cálculo evoluir.
export class PrismaStore implements Store {
  private prisma = new PrismaClient();

  async listEquipments(): Promise<Equipment[]> {
    return this.prisma.equipment.findMany({ orderBy: { name: "asc" } });
  }

  private toRecord(row: {
    id: string;
    code: string;
    sellerEmail: string;
    sellerName: string;
    terms: unknown;
    items: unknown;
    totals: unknown;
    client: unknown;
    credit: unknown;
    managerStatus: string;
    managerNote: string;
    createdAt: Date;
  }): SimulationRecord {
    return {
      id: row.id,
      code: row.code,
      sellerEmail: row.sellerEmail,
      sellerName: row.sellerName,
      terms: row.terms as FinancingTerms,
      items: row.items as (ItemCalculation & { equipmentName: string })[],
      totals: row.totals as SimulationTotals,
      client: row.client as ClientData,
      credit: row.credit as CreditResult,
      managerStatus: row.managerStatus as ManagerStatus,
      managerNote: row.managerNote,
      createdAt: row.createdAt.toISOString()
    };
  }

  async listSimulations(sellerEmail?: string) {
    const rows = await this.prisma.simulation.findMany({
      where: sellerEmail ? { sellerEmail } : undefined,
      orderBy: { createdAt: "desc" }
    });
    return rows.map((row: Parameters<PrismaStore["toRecord"]>[0]) => this.toRecord(row));
  }

  async getSimulation(id: string) {
    const row = await this.prisma.simulation.findUnique({ where: { id } });
    return row ? this.toRecord(row) : null;
  }

  async createSimulation(simulation: SimulationRecord, email: EmailPreview) {
    const row = await this.prisma.simulation.create({
      data: {
        code: simulation.code,
        sellerEmail: simulation.sellerEmail,
        sellerName: simulation.sellerName,
        terms: simulation.terms as object,
        items: simulation.items as object,
        totals: simulation.totals as object,
        client: simulation.client as object,
        credit: simulation.credit as object,
        managerStatus: simulation.managerStatus,
        managerNote: simulation.managerNote,
        emails: {
          create: {
            simulationCode: email.simulationCode,
            to: email.to,
            subject: email.subject,
            body: email.body,
            status: email.status
          }
        }
      }
    });
    return this.toRecord(row);
  }

  async decideSimulation(
    id: string,
    status: Exclude<ManagerStatus, "aguardando">,
    note: string
  ) {
    try {
      const row = await this.prisma.simulation.update({
        where: { id },
        data: { managerStatus: status, managerNote: note }
      });
      return this.toRecord(row);
    } catch {
      return null;
    }
  }

  async listEmails(): Promise<EmailPreview[]> {
    const rows = await this.prisma.emailQueue.findMany({
      orderBy: { createdAt: "desc" }
    });
    return rows.map((row: {
      id: string;
      simulationCode: string;
      to: string;
      subject: string;
      body: string;
      createdAt: Date;
    }) => ({
      id: row.id,
      simulationCode: row.simulationCode,
      to: row.to,
      subject: row.subject,
      body: row.body,
      status: "fila_simulada" as const,
      createdAt: row.createdAt.toISOString()
    }));
  }

  async nextCode() {
    const count = await this.prisma.simulation.count();
    const year = new Date().getFullYear();
    return `SIM-${year}-${String(count + 1).padStart(4, "0")}`;
  }
}
