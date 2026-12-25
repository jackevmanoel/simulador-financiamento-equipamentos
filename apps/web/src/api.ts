import {
  analyzeCredit,
  buildManagerEmail,
  calculateSimulation,
  maskDocument,
  validateItems,
  type EmailPreview,
  type Equipment,
  type FinancingTerms,
  type ItemInput,
  type ManagerStatus,
  type PersonType,
  type SimulationRecord
} from "./domain";
import { buildSeedEmails, buildSeedSimulations, EQUIPMENTS } from "./seedData";

export interface CreateSimulationInput {
  sellerEmail: string;
  sellerName: string;
  terms: FinancingTerms;
  items: ItemInput[];
  client: {
    personType: PersonType;
    name: string;
    document: string;
    profession: string;
    monthlyIncome: number;
    observations: string;
    incomeProofName: string | null;
    taxReturnName: string | null;
  };
}

export interface CreateSimulationResult {
  simulation: SimulationRecord;
  emailPreview: EmailPreview;
}

// ---------------------------------------------------------------------------
// Demo estática (GitHub Pages): camada fictícia no navegador, com as
// mesmas regras de domínio da API e persistência em localStorage.
// Nenhum dado sai do navegador, nenhum e-mail real é enviado e nenhuma
// consulta real a bureau acontece.
// ---------------------------------------------------------------------------

const STORAGE_KEY = "alavanca-simulador-demo-v1";

interface DemoState {
  simulations: SimulationRecord[];
  emails: EmailPreview[];
}

function loadDemo(): DemoState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as DemoState;
  } catch {
    // localStorage indisponível: segue com o seed em memória.
  }
  const simulations = buildSeedSimulations();
  return { simulations, emails: buildSeedEmails(simulations) };
}

function saveDemo(state: DemoState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Sem persistência, a demo continua funcionando na sessão.
  }
}

const demoApi = {
  async listEquipments(): Promise<Equipment[]> {
    return EQUIPMENTS;
  },
  async createSimulation(
    input: CreateSimulationInput
  ): Promise<CreateSimulationResult> {
    const errors = validateItems(input.items, EQUIPMENTS);
    if (errors.length > 0) throw new Error(errors.join(" "));
    const state = loadDemo();
    const { items, totals } = calculateSimulation(input.items, input.terms);
    const credit = analyzeCredit(
      {
        personType: input.client.personType,
        document: input.client.document,
        monthlyIncome: input.client.monthlyIncome,
        profession: input.client.profession,
        hasIncomeProof: input.client.incomeProofName !== null,
        hasTaxReturn: input.client.taxReturnName !== null
      },
      totals,
      input.terms
    );
    const year = new Date().getFullYear();
    const simulation: SimulationRecord = {
      id: `demo-${Date.now()}`,
      code: `SIM-${year}-${String(state.simulations.length + 1).padStart(4, "0")}`,
      sellerEmail: input.sellerEmail,
      sellerName: input.sellerName,
      terms: input.terms,
      items: items.map((item) => ({
        ...item,
        equipmentName:
          EQUIPMENTS.find((equipment) => equipment.id === item.equipmentId)
            ?.name ?? item.equipmentId
      })),
      totals,
      client: {
        personType: input.client.personType,
        name: input.client.name,
        documentMasked: maskDocument(input.client.document),
        profession: input.client.profession,
        monthlyIncome: input.client.monthlyIncome,
        observations: input.client.observations,
        incomeProofName: input.client.incomeProofName,
        taxReturnName: input.client.taxReturnName
      },
      credit,
      managerStatus: "aguardando",
      managerNote: "",
      createdAt: new Date().toISOString()
    };
    const emailPreview: EmailPreview = {
      id: `demo-email-${Date.now()}`,
      ...buildManagerEmail(simulation),
      createdAt: simulation.createdAt
    };
    state.simulations.push(simulation);
    state.emails.push(emailPreview);
    saveDemo(state);
    return { simulation, emailPreview };
  },
  async listSimulations(sellerEmail?: string): Promise<SimulationRecord[]> {
    const all = [...loadDemo().simulations].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    return sellerEmail
      ? all.filter(
          (simulation) =>
            simulation.sellerEmail.toLowerCase() === sellerEmail.toLowerCase()
        )
      : all;
  },
  async decideSimulation(
    id: string,
    status: Exclude<ManagerStatus, "aguardando">,
    note: string
  ): Promise<SimulationRecord> {
    const state = loadDemo();
    const simulation = state.simulations.find((item) => item.id === id);
    if (!simulation) throw new Error("Simulação não encontrada.");
    simulation.managerStatus = status;
    simulation.managerNote = note;
    saveDemo(state);
    return simulation;
  },
  async listEmails(): Promise<EmailPreview[]> {
    return [...loadDemo().emails].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  }
};

// ---------------------------------------------------------------------------
// API real (desenvolvimento local com a Fastify no ar)
// ---------------------------------------------------------------------------

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3333";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...init
  });
  const data = (await response.json()) as T & { errors?: string[] };
  if (!response.ok) {
    throw new Error(data.errors?.join(" ") ?? "Erro ao falar com a API.");
  }
  return data;
}

const httpApi = {
  listEquipments: () => request<Equipment[]>("/equipments"),
  createSimulation: (input: CreateSimulationInput) =>
    request<CreateSimulationResult>("/simulations", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  listSimulations: (sellerEmail?: string) =>
    request<SimulationRecord[]>(
      sellerEmail
        ? `/simulations?sellerEmail=${encodeURIComponent(sellerEmail)}`
        : "/manager/simulations"
    ),
  decideSimulation: (
    id: string,
    status: Exclude<ManagerStatus, "aguardando">,
    note: string
  ) =>
    request<SimulationRecord>(`/manager/simulations/${id}/decision`, {
      method: "PATCH",
      body: JSON.stringify({ status, note })
    }),
  listEmails: () => request<EmailPreview[]>("/manager/email-queue")
};

export const api =
  import.meta.env.VITE_DEMO_MODE === "true" ? demoApi : httpApi;
export const isDemo = import.meta.env.VITE_DEMO_MODE === "true";
