import type {
  EmailPreview,
  Equipment,
  ManagerStatus,
  SimulationRecord
} from "./domain.js";
import {
  buildSeedEmails,
  buildSeedSimulations,
  EQUIPMENTS
} from "./seedData.js";

export interface Store {
  listEquipments(): Promise<Equipment[]>;
  listSimulations(sellerEmail?: string): Promise<SimulationRecord[]>;
  getSimulation(id: string): Promise<SimulationRecord | null>;
  createSimulation(
    simulation: SimulationRecord,
    email: EmailPreview
  ): Promise<SimulationRecord>;
  decideSimulation(
    id: string,
    status: Exclude<ManagerStatus, "aguardando">,
    note: string
  ): Promise<SimulationRecord | null>;
  listEmails(): Promise<EmailPreview[]>;
  nextCode(): Promise<string>;
}

export class MemoryStore implements Store {
  private simulations: SimulationRecord[];
  private emails: EmailPreview[];

  constructor(seed = true) {
    this.simulations = seed ? buildSeedSimulations() : [];
    this.emails = seed ? buildSeedEmails(this.simulations) : [];
  }

  async listEquipments() {
    return EQUIPMENTS;
  }

  async listSimulations(sellerEmail?: string) {
    const all = [...this.simulations].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    return sellerEmail
      ? all.filter(
          (simulation) =>
            simulation.sellerEmail.toLowerCase() === sellerEmail.toLowerCase()
        )
      : all;
  }

  async getSimulation(id: string) {
    return this.simulations.find((simulation) => simulation.id === id) ?? null;
  }

  async createSimulation(simulation: SimulationRecord, email: EmailPreview) {
    this.simulations.push(simulation);
    this.emails.push(email);
    return simulation;
  }

  async decideSimulation(
    id: string,
    status: Exclude<ManagerStatus, "aguardando">,
    note: string
  ) {
    const simulation = this.simulations.find((item) => item.id === id);
    if (!simulation) return null;
    simulation.managerStatus = status;
    simulation.managerNote = note;
    return simulation;
  }

  async listEmails() {
    return [...this.emails].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  }

  async nextCode() {
    const year = new Date().getFullYear();
    const sequence = String(this.simulations.length + 1).padStart(4, "0");
    return `SIM-${year}-${sequence}`;
  }
}
