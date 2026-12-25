import { describe, expect, it } from "vitest";
import {
  analyzeCredit,
  buildManagerEmail,
  calculateItem,
  calculateSimulation,
  maskDocument,
  minimumDownPayment,
  simulatedScore,
  validateItems,
  type SimulationRecord
} from "../src/domain.js";
import { buildSeedSimulations, EQUIPMENTS } from "../src/seedData.js";

const terms = { monthlyRate: 0.021, installments: 24, graceDays: 30 };

describe("cálculo do financiamento", () => {
  it("parcela pela tabela Price com entrada de 30%", () => {
    const item = calculateItem(
      { equipmentId: "x", purchaseValue: 150000, downPayment: 45000 },
      terms
    );
    expect(item.financedValue).toBe(105000);
    expect(item.installmentValue).toBe(5614.55);
    expect(item.installmentsTotal).toBe(134749.2);
    expect(item.totalPaid).toBe(179749.2);
    expect(item.downPaymentRatio).toBeCloseTo(0.3);
  });

  it("carência acima de 30 dias capitaliza os meses excedentes", () => {
    const item = calculateItem(
      { equipmentId: "x", purchaseValue: 150000, downPayment: 45000 },
      { ...terms, graceDays: 60 }
    );
    expect(item.installmentValue).toBe(5732.46);
  });

  it("taxa zero divide o saldo sem juros", () => {
    const item = calculateItem(
      { equipmentId: "x", purchaseValue: 120000, downPayment: 60000 },
      { monthlyRate: 0, installments: 12, graceDays: 30 }
    );
    expect(item.installmentValue).toBe(5000);
    expect(item.totalPaid).toBe(120000);
  });

  it("soma os totais de até três equipamentos", () => {
    const { totals } = calculateSimulation(
      [
        { equipmentId: "a", purchaseValue: 118900, downPayment: 53505 },
        { equipmentId: "b", purchaseValue: 68750, downPayment: 20625 }
      ],
      terms
    );
    expect(totals.purchaseValue).toBe(187650);
    expect(totals.downPayment).toBe(74130);
    expect(totals.financedValue).toBe(113520);
    expect(totals.installmentValue).toBeGreaterThan(0);
  });

  it("entrada mínima é 30% arredondada para cima", () => {
    expect(minimumDownPayment(100000)).toBe(30000);
    expect(minimumDownPayment(68750)).toBe(20625);
    expect(minimumDownPayment(100.01)).toBe(30.01);
  });

  it("valida limite de equipamentos e entrada mínima", () => {
    expect(
      validateItems(
        [{ equipmentId: "vetor-rf9", purchaseValue: 148000, downPayment: 10000 }],
        EQUIPMENTS
      ).length
    ).toBeGreaterThan(0);
    expect(
      validateItems(
        Array.from({ length: 4 }, () => ({
          equipmentId: "vetor-rf9",
          purchaseValue: 148000,
          downPayment: 44400
        })),
        EQUIPMENTS
      ).length
    ).toBeGreaterThan(0);
    expect(
      validateItems(
        [{ equipmentId: "vetor-rf9", purchaseValue: 148000, downPayment: 44400 }],
        EQUIPMENTS
      )
    ).toEqual([]);
  });
});

describe("análise de crédito simulada", () => {
  const strongTotals = calculateSimulation(
    [{ equipmentId: "ecofocus-h7", purchaseValue: 118900, downPayment: 53505 }],
    terms
  ).totals;

  it("score fictício é determinístico e fica entre 320 e 920", () => {
    expect(simulatedScore("11222333000130")).toBe(919);
    expect(simulatedScore("11222333000130")).toBe(
      simulatedScore("11.222.333/0001-30")
    );
    expect(simulatedScore("")).toBe(320);
  });

  it("aprova perfil forte com documentos completos", () => {
    const result = analyzeCredit(
      {
        personType: "PJ",
        document: "11222333000130",
        monthlyIncome: 68000,
        profession: "Clínica de estética",
        hasIncomeProof: true,
        hasTaxReturn: true
      },
      strongTotals,
      terms
    );
    expect(result.decision).toBe("aprovado");
    expect(result.conditions).toEqual([]);
    expect(result.commitmentRatio).toBeLessThan(0.25);
  });

  it("aprova com condições quando falta documento e o score é intermediário", () => {
    const totals = calculateSimulation(
      [
        { equipmentId: "vetor-rf9", purchaseValue: 148000, downPayment: 44400 },
        { equipmentId: "aurora-ipl3", purchaseValue: 68750, downPayment: 20625 }
      ],
      { monthlyRate: 0.021, installments: 30, graceDays: 60 }
    ).totals;
    const result = analyzeCredit(
      {
        personType: "PF",
        document: "10000007919",
        monthlyIncome: 24000,
        profession: "Biomédica esteta",
        hasIncomeProof: true,
        hasTaxReturn: false
      },
      totals,
      { monthlyRate: 0.021, installments: 30, graceDays: 60 }
    );
    expect(result.simulatedScore).toBe(631);
    expect(result.decision).toBe("aprovado_com_condicoes");
    expect(result.conditions.length).toBeGreaterThan(0);
  });

  it("não aprova comprometimento de renda acima de 35%", () => {
    const result = analyzeCredit(
      {
        personType: "PF",
        document: "11222333000130",
        monthlyIncome: 8000,
        profession: "Esteticista",
        hasIncomeProof: true,
        hasTaxReturn: true
      },
      strongTotals,
      terms
    );
    expect(result.decision).toBe("nao_aprovado");
    expect(result.reasons.some((reason) => reason.severity === "bloqueio")).toBe(
      true
    );
  });

  it("não aprova score simulado abaixo de 550", () => {
    const result = analyzeCredit(
      {
        personType: "PF",
        document: "10000023757",
        monthlyIncome: 90000,
        profession: "Médica",
        hasIncomeProof: true,
        hasTaxReturn: true
      },
      strongTotals,
      terms
    );
    expect(result.simulatedScore).toBe(451);
    expect(result.decision).toBe("nao_aprovado");
  });
});

describe("e-mail da gestora e seed", () => {
  it("mascara o documento", () => {
    expect(maskDocument("11222333000130")).toBe("***.0130");
  });

  it("prévia do e-mail traz decisão, valores e aviso de demonstração", () => {
    const [simulation] = buildSeedSimulations();
    const email = buildManagerEmail(simulation as SimulationRecord);
    expect(email.status).toBe("fila_simulada");
    expect(email.subject).toContain(simulation.code);
    expect(email.body).toContain("APROVADO");
    expect(email.body).toContain("nenhum e-mail real foi enviado");
    expect(email.body).not.toContain("11222333000130");
  });

  it("seed tem três simulações fictícias com decisões variadas", () => {
    const simulations = buildSeedSimulations();
    expect(simulations).toHaveLength(3);
    expect(simulations.map((s) => s.credit.decision)).toEqual([
      "aprovado",
      "aprovado_com_condicoes",
      "aprovado"
    ]);
    expect(simulations[0].managerStatus).toBe("aprovada");
  });
});
