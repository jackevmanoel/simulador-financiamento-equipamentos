import {
  analyzeCredit,
  buildManagerEmail,
  calculateSimulation,
  maskDocument,
  type EmailPreview,
  type Equipment,
  type SimulationRecord
} from "./domain.js";

// Catálogo 100% fictício: marca, equipamentos e valores inventados para
// a demonstração. Nenhum nome, preço ou taxa vem de empresa real.
export const EQUIPMENTS: Equipment[] = [
  {
    id: "vetor-rf9",
    code: "ALV-RF9",
    name: "Vetor RF-9, radiofrequência microagulhada",
    category: "Radiofrequência",
    suggestedPrice: 148000,
    blurb: "Plataforma de radiofrequência com cartuchos descartáveis."
  },
  {
    id: "foton-co2",
    code: "ALV-LX40",
    name: "Fóton LX-40, laser de CO2 fracionado",
    category: "Laser",
    suggestedPrice: 196500,
    blurb: "Laser fracionado para rejuvenescimento e cicatrizes."
  },
  {
    id: "gelopro-crio4",
    code: "ALV-CR4",
    name: "GeloPro Crio-4, criolipólise de placas",
    category: "Contorno corporal",
    suggestedPrice: 92400,
    blurb: "Quatro aplicadores de placa com resfriamento controlado."
  },
  {
    id: "ecofocus-h7",
    code: "ALV-H7",
    name: "EcoFocus H-7, ultrassom microfocado",
    category: "Ultrassom",
    suggestedPrice: 118900,
    blurb: "Ultrassom macro e microfocado para face e corpo."
  },
  {
    id: "aurora-ipl3",
    code: "ALV-IPL3",
    name: "Aurora IPL-3, luz intensa pulsada",
    category: "Luz pulsada",
    suggestedPrice: 68750,
    blurb: "Ponteiras intercambiáveis para manchas e depilação."
  },
  {
    id: "fiolaser-el12",
    code: "ALV-EL12",
    name: "FioLaser EL-12, endolaser de diodo",
    category: "Laser",
    suggestedPrice: 134200,
    blurb: "Endolaser com fibras ópticas para flacidez localizada."
  }
];

interface SeedSpec {
  code: string;
  sellerEmail: string;
  sellerName: string;
  terms: SimulationRecord["terms"];
  items: { equipmentId: string; purchaseValue: number; downPayment: number }[];
  client: {
    personType: "PF" | "PJ";
    name: string;
    document: string;
    profession: string;
    monthlyIncome: number;
    observations: string;
    incomeProofName: string | null;
    taxReturnName: string | null;
  };
  managerStatus: SimulationRecord["managerStatus"];
  managerNote: string;
  createdAt: string;
}

const SEED_SPECS: SeedSpec[] = [
  {
    code: "SIM-2026-0001",
    sellerEmail: "marina.costa@alavanca-equipamentos.exemplo",
    sellerName: "Marina Costa",
    terms: { monthlyRate: 0.021, installments: 24, graceDays: 30 },
    items: [
      { equipmentId: "ecofocus-h7", purchaseValue: 118900, downPayment: 53505 }
    ],
    client: {
      personType: "PJ",
      name: "Clínica Vitta Estética Ltda. (fictícia)",
      document: "11222333000130",
      profession: "Clínica de estética",
      monthlyIncome: 68000,
      observations: "Cliente indicada por outra clínica da região.",
      incomeProofName: "faturamento-90-dias.pdf",
      taxReturnName: "irpj-2025.pdf"
    },
    managerStatus: "aprovada",
    managerNote: "Operação liberada, contrato em assinatura.",
    createdAt: "2026-12-20T14:32:00.000Z"
  },
  {
    code: "SIM-2026-0002",
    sellerEmail: "marina.costa@alavanca-equipamentos.exemplo",
    sellerName: "Marina Costa",
    terms: { monthlyRate: 0.021, installments: 30, graceDays: 60 },
    items: [
      { equipmentId: "vetor-rf9", purchaseValue: 148000, downPayment: 44400 },
      { equipmentId: "aurora-ipl3", purchaseValue: 68750, downPayment: 20625 }
    ],
    client: {
      personType: "PF",
      name: "Renata Almeida (fictícia)",
      document: "10000007919",
      profession: "Biomédica esteta",
      monthlyIncome: 24000,
      observations: "Primeira compra de equipamento próprio.",
      incomeProofName: "holerites-90-dias.pdf",
      taxReturnName: null
    },
    managerStatus: "aguardando",
    managerNote: "",
    createdAt: "2026-12-23T17:05:00.000Z"
  },
  {
    code: "SIM-2026-0003",
    sellerEmail: "rafael.pires@alavanca-equipamentos.exemplo",
    sellerName: "Rafael Pires",
    terms: { monthlyRate: 0.021, installments: 18, graceDays: 30 },
    items: [
      { equipmentId: "gelopro-crio4", purchaseValue: 92400, downPayment: 46200 }
    ],
    client: {
      personType: "PJ",
      name: "Studio Corpo Livre ME (fictícia)",
      document: "22333444000100",
      profession: "Studio de estética corporal",
      monthlyIncome: 39000,
      observations: "",
      incomeProofName: "extratos-90-dias.pdf",
      taxReturnName: "irpj-2025.pdf"
    },
    managerStatus: "aguardando",
    managerNote: "",
    createdAt: "2026-12-24T11:48:00.000Z"
  }
];

export function buildSeedSimulations(): SimulationRecord[] {
  return SEED_SPECS.map((spec, index) => {
    const { items, totals } = calculateSimulation(spec.items, spec.terms);
    const credit = analyzeCredit(
      {
        personType: spec.client.personType,
        document: spec.client.document,
        monthlyIncome: spec.client.monthlyIncome,
        profession: spec.client.profession,
        hasIncomeProof: spec.client.incomeProofName !== null,
        hasTaxReturn: spec.client.taxReturnName !== null
      },
      totals,
      spec.terms
    );
    return {
      id: `seed-${index + 1}`,
      code: spec.code,
      sellerEmail: spec.sellerEmail,
      sellerName: spec.sellerName,
      terms: spec.terms,
      items: items.map((item) => ({
        ...item,
        equipmentName:
          EQUIPMENTS.find((equipment) => equipment.id === item.equipmentId)
            ?.name ?? item.equipmentId
      })),
      totals,
      client: {
        personType: spec.client.personType,
        name: spec.client.name,
        documentMasked: maskDocument(spec.client.document),
        profession: spec.client.profession,
        monthlyIncome: spec.client.monthlyIncome,
        observations: spec.client.observations,
        incomeProofName: spec.client.incomeProofName,
        taxReturnName: spec.client.taxReturnName
      },
      credit,
      managerStatus: spec.managerStatus,
      managerNote: spec.managerNote,
      createdAt: spec.createdAt
    };
  });
}

export function buildSeedEmails(
  simulations: SimulationRecord[]
): EmailPreview[] {
  return simulations.map((simulation, index) => ({
    id: `seed-email-${index + 1}`,
    ...buildManagerEmail(simulation),
    createdAt: simulation.createdAt
  }));
}
