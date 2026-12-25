// Domínio puro do simulador de financiamento de equipamentos.
// Sem framework, sem banco: as mesmas regras rodam na API, nos testes
// e, espelhadas, na camada fictícia da demo estática.
//
// HONESTIDADE DA SIMULAÇÃO: no sistema original, a análise consultava
// o Serasa via API. Nesta demo pública nenhuma consulta ao Serasa
// acontece: o "score" é um número simulado derivado de forma
// determinística do documento informado, só para exercitar o motor de
// regras no lugar da consulta real. Nenhum e-mail real é enviado: o e-mail da gestora é gerado
// como prévia e registrado numa fila simulada.

export interface Equipment {
  id: string;
  code: string;
  name: string;
  category: string;
  suggestedPrice: number;
  blurb: string;
}

export interface FinancingTerms {
  /** Taxa mensal como fração: 0.021 = 2,1% a.m. */
  monthlyRate: number;
  installments: number;
  /** Dias até o primeiro vencimento. */
  graceDays: number;
}

export interface ItemInput {
  equipmentId: string;
  purchaseValue: number;
  downPayment: number;
}

export interface ItemCalculation {
  equipmentId: string;
  purchaseValue: number;
  downPayment: number;
  downPaymentRatio: number;
  financedValue: number;
  installmentValue: number;
  installmentsTotal: number;
  totalPaid: number;
  totalWithDownPayment: number;
}

export interface SimulationTotals {
  purchaseValue: number;
  downPayment: number;
  downPaymentRatio: number;
  financedValue: number;
  installmentValue: number;
  installmentsTotal: number;
  totalPaid: number;
}

export const MIN_DOWN_PAYMENT_RATIO = 0.3;
export const MAX_EQUIPMENTS = 3;
export const DEFAULT_TERMS: FinancingTerms = {
  monthlyRate: 0.021,
  installments: 24,
  graceDays: 30
};

const round2 = (value: number) => Math.round(value * 100) / 100;

/**
 * Parcela pela tabela Price. A carência de 30 dias é o vencimento normal
 * da primeira parcela; carência maior capitaliza os meses excedentes
 * sobre o saldo financiado antes de montar a série de parcelas.
 */
export function calculateItem(
  input: ItemInput,
  terms: FinancingTerms
): ItemCalculation {
  const purchaseValue = round2(Math.max(0, input.purchaseValue));
  const downPayment = round2(
    Math.min(purchaseValue, Math.max(0, input.downPayment))
  );
  const financedValue = round2(purchaseValue - downPayment);
  const rate = Math.max(0, terms.monthlyRate);
  const installments = Math.max(1, Math.floor(terms.installments));
  const extraGraceMonths = Math.max(0, terms.graceDays - 30) / 30;
  const capitalized =
    financedValue * Math.pow(1 + rate, extraGraceMonths);

  let installmentValue: number;
  if (capitalized <= 0) {
    installmentValue = 0;
  } else if (rate === 0) {
    installmentValue = capitalized / installments;
  } else {
    installmentValue =
      (capitalized * rate) / (1 - Math.pow(1 + rate, -installments));
  }
  installmentValue = round2(installmentValue);

  const installmentsTotal = round2(installmentValue * installments);
  return {
    equipmentId: input.equipmentId,
    purchaseValue,
    downPayment,
    downPaymentRatio: purchaseValue > 0 ? downPayment / purchaseValue : 0,
    financedValue,
    installmentValue,
    installmentsTotal,
    totalPaid: round2(downPayment + installmentsTotal),
    totalWithDownPayment: purchaseValue
  };
}

export function calculateSimulation(
  items: ItemInput[],
  terms: FinancingTerms
): { items: ItemCalculation[]; totals: SimulationTotals } {
  const calculated = items.map((item) => calculateItem(item, terms));
  const sum = (pick: (item: ItemCalculation) => number) =>
    round2(calculated.reduce((acc, item) => acc + pick(item), 0));
  const purchaseValue = sum((item) => item.purchaseValue);
  const downPayment = sum((item) => item.downPayment);
  return {
    items: calculated,
    totals: {
      purchaseValue,
      downPayment,
      downPaymentRatio: purchaseValue > 0 ? downPayment / purchaseValue : 0,
      financedValue: sum((item) => item.financedValue),
      installmentValue: sum((item) => item.installmentValue),
      installmentsTotal: sum((item) => item.installmentsTotal),
      totalPaid: sum((item) => item.totalPaid)
    }
  };
}

/** Entrada mínima de 30% por equipamento, arredondada para cima no centavo. */
export function minimumDownPayment(purchaseValue: number): number {
  return Math.ceil(purchaseValue * MIN_DOWN_PAYMENT_RATIO * 100) / 100;
}

export function validateItems(
  items: ItemInput[],
  catalog: Equipment[]
): string[] {
  const errors: string[] = [];
  if (items.length === 0) errors.push("Selecione pelo menos um equipamento.");
  if (items.length > MAX_EQUIPMENTS) {
    errors.push(`Selecione no máximo ${MAX_EQUIPMENTS} equipamentos.`);
  }
  const known = new Set(catalog.map((equipment) => equipment.id));
  for (const item of items) {
    if (!known.has(item.equipmentId)) {
      errors.push(`Equipamento desconhecido: ${item.equipmentId}.`);
      continue;
    }
    if (!(item.purchaseValue > 0)) {
      errors.push("Valor da compra precisa ser maior que zero.");
    }
    if (item.downPayment < minimumDownPayment(item.purchaseValue)) {
      errors.push("Entrada abaixo do mínimo de 30% do valor da compra.");
    }
    if (item.downPayment > item.purchaseValue) {
      errors.push("Entrada não pode passar do valor da compra.");
    }
  }
  return errors;
}

// ---------------------------------------------------------------------------
// Análise de crédito simulada
// ---------------------------------------------------------------------------

export type PersonType = "PF" | "PJ";
export type CreditDecision =
  | "aprovado"
  | "aprovado_com_condicoes"
  | "nao_aprovado";

export interface CreditInput {
  personType: PersonType;
  /** CPF ou CNPJ digitado; usado só para derivar o score fictício. */
  document: string;
  monthlyIncome: number;
  profession: string;
  hasIncomeProof: boolean;
  hasTaxReturn: boolean;
}

export interface CreditReason {
  severity: "ok" | "atencao" | "bloqueio";
  text: string;
}

export interface CreditResult {
  /** Score fictício de 320 a 920, determinístico por documento. */
  simulatedScore: number;
  commitmentRatio: number;
  decision: CreditDecision;
  reasons: CreditReason[];
  conditions: string[];
}

/**
 * Score fictício: hash simples dos dígitos do documento mapeado para
 * 320..920. Mesmo documento, mesmo score, em qualquer ambiente.
 * Não representa consulta real nenhuma.
 */
export function simulatedScore(document: string): number {
  const digits = document.replace(/\D/g, "");
  if (digits.length === 0) return 320;
  let hash = 7;
  for (const char of digits) {
    hash = (hash * 31 + Number(char) * 17 + 11) % 100000;
  }
  return 320 + (hash % 601);
}

export function analyzeCredit(
  input: CreditInput,
  totals: SimulationTotals,
  terms: FinancingTerms
): CreditResult {
  const score = simulatedScore(input.document);
  const commitmentRatio =
    input.monthlyIncome > 0
      ? totals.installmentValue / input.monthlyIncome
      : 1;
  const reasons: CreditReason[] = [];
  const conditions: string[] = [];
  let blocked = false;
  let conditional = false;

  // Score fictício
  if (score >= 700) {
    reasons.push({
      severity: "ok",
      text: `Score simulado ${score}: faixa forte para o valor financiado.`
    });
  } else if (score >= 550) {
    conditional = true;
    reasons.push({
      severity: "atencao",
      text: `Score simulado ${score}: faixa intermediária, pede reforço de garantia.`
    });
    conditions.push(
      "Reforço de garantia: entrada de pelo menos 40% ou avalista."
    );
  } else {
    blocked = true;
    reasons.push({
      severity: "bloqueio",
      text: `Score simulado ${score}: abaixo do mínimo de 550 da política simulada.`
    });
  }

  // Comprometimento de renda
  const commitmentPct = Math.round(commitmentRatio * 1000) / 10;
  if (commitmentRatio <= 0.25) {
    reasons.push({
      severity: "ok",
      text: `Parcela compromete ${commitmentPct}% da renda mensal declarada, dentro do limite de 25%.`
    });
  } else if (commitmentRatio <= 0.35) {
    conditional = true;
    reasons.push({
      severity: "atencao",
      text: `Parcela compromete ${commitmentPct}% da renda mensal declarada, acima dos 25% recomendados.`
    });
    conditions.push(
      "Reduzir o comprometimento: aumentar a entrada ou alongar o prazo até a parcela caber em 25% da renda."
    );
  } else {
    blocked = true;
    reasons.push({
      severity: "bloqueio",
      text: `Parcela compromete ${commitmentPct}% da renda mensal declarada, acima do teto de 35%.`
    });
  }

  // Entrada
  const downPct = Math.round(totals.downPaymentRatio * 1000) / 10;
  if (totals.downPaymentRatio >= 0.4) {
    reasons.push({
      severity: "ok",
      text: `Entrada de ${downPct}% do total: acima do mínimo, reduz o risco da operação.`
    });
  } else {
    reasons.push({
      severity: "ok",
      text: `Entrada de ${downPct}% do total: atende ao mínimo de 30%.`
    });
    if (score < 700) {
      conditions.push("Elevar a entrada para 40% do valor total.");
    }
  }

  // Prazo
  if (terms.installments > 24 && score < 650) {
    conditional = true;
    reasons.push({
      severity: "atencao",
      text: `Prazo de ${terms.installments} parcelas com score simulado abaixo de 650.`
    });
    conditions.push("Prazo máximo de 24 parcelas nesta faixa de score.");
  } else {
    reasons.push({
      severity: "ok",
      text: `Prazo de ${terms.installments} parcelas compatível com o perfil simulado.`
    });
  }

  // Documentos
  if (input.hasIncomeProof && input.hasTaxReturn) {
    reasons.push({
      severity: "ok",
      text: "Comprovante de renda e declaração de imposto de renda anexados."
    });
  } else {
    conditional = true;
    if (!input.hasIncomeProof) {
      reasons.push({
        severity: "atencao",
        text: "Comprovante de renda dos últimos 90 dias não anexado."
      });
      conditions.push(
        "Anexar comprovante de renda dos últimos 90 dias antes da liberação."
      );
    }
    if (!input.hasTaxReturn) {
      reasons.push({
        severity: "atencao",
        text: "Declaração de imposto de renda não anexada."
      });
      conditions.push(
        "Anexar a declaração de imposto de renda antes da liberação."
      );
    }
  }

  const decision: CreditDecision = blocked
    ? "nao_aprovado"
    : conditional
      ? "aprovado_com_condicoes"
      : "aprovado";

  return {
    simulatedScore: score,
    commitmentRatio,
    decision,
    reasons,
    conditions: decision === "aprovado" ? [] : [...new Set(conditions)]
  };
}

// ---------------------------------------------------------------------------
// Simulação registrada, e-mail da gestora e decisão da gestão
// ---------------------------------------------------------------------------

export type ManagerStatus = "aguardando" | "aprovada" | "recusada";

export interface ClientData {
  personType: PersonType;
  name: string;
  documentMasked: string;
  profession: string;
  monthlyIncome: number;
  observations: string;
  incomeProofName: string | null;
  taxReturnName: string | null;
}

export interface SimulationRecord {
  id: string;
  code: string;
  sellerEmail: string;
  sellerName: string;
  terms: FinancingTerms;
  items: (ItemCalculation & { equipmentName: string })[];
  totals: SimulationTotals;
  client: ClientData;
  credit: CreditResult;
  managerStatus: ManagerStatus;
  managerNote: string;
  createdAt: string;
}

export interface EmailPreview {
  id: string;
  simulationCode: string;
  to: string;
  subject: string;
  body: string;
  status: "fila_simulada";
  createdAt: string;
}

export const MANAGER_EMAIL = "gestora@alavanca-equipamentos.exemplo";

export function maskDocument(document: string): string {
  const digits = document.replace(/\D/g, "");
  if (digits.length <= 4) return "***";
  return `***.${digits.slice(-4)}`;
}

const brl = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const decisionLabel: Record<CreditDecision, string> = {
  aprovado: "APROVADO",
  aprovado_com_condicoes: "APROVADO COM CONDIÇÕES",
  nao_aprovado: "NÃO APROVADO"
};

/** Monta a prévia do e-mail detalhado que iria para a gestora. */
export function buildManagerEmail(
  simulation: SimulationRecord
): Omit<EmailPreview, "id" | "createdAt"> {
  const ratePct = (simulation.terms.monthlyRate * 100)
    .toFixed(2)
    .replace(".", ",");
  const lines: string[] = [
    `Nova análise de crédito ${simulation.code} aguardando sua decisão.`,
    "",
    `Vendedor: ${simulation.sellerName} (${simulation.sellerEmail})`,
    `Cliente: ${simulation.client.name} (${simulation.client.personType}, documento ${simulation.client.documentMasked})`,
    `Profissão/perfil: ${simulation.client.profession}`,
    `Renda mensal declarada: ${brl(simulation.client.monthlyIncome)}`,
    "",
    "Equipamentos:"
  ];
  for (const item of simulation.items) {
    lines.push(
      `- ${item.equipmentName}: compra ${brl(item.purchaseValue)}, entrada ${brl(item.downPayment)}, parcela ${brl(item.installmentValue)}`
    );
  }
  lines.push(
    "",
    `Condições: ${simulation.terms.installments}x, taxa ${ratePct}% a.m., carência de ${simulation.terms.graceDays} dias para o primeiro vencimento.`,
    `Total da compra: ${brl(simulation.totals.purchaseValue)}`,
    `Entrada total: ${brl(simulation.totals.downPayment)}`,
    `Valor financiado: ${brl(simulation.totals.financedValue)}`,
    `Parcela mensal total: ${brl(simulation.totals.installmentValue)}`,
    `Total pago ao fim do contrato: ${brl(simulation.totals.totalPaid)}`,
    "",
    `Resultado da análise simulada: ${decisionLabel[simulation.credit.decision]}`,
    `Score simulado nesta demo: ${simulation.credit.simulatedScore} (sem consulta ao Serasa; no sistema original, a consulta era via API do Serasa)`,
    `Comprometimento de renda: ${Math.round(simulation.credit.commitmentRatio * 1000) / 10}%`,
    "",
    "Motivos:"
  );
  for (const reason of simulation.credit.reasons) {
    lines.push(`- ${reason.text}`);
  }
  if (simulation.credit.conditions.length > 0) {
    lines.push("", "Condições:");
    for (const condition of simulation.credit.conditions) {
      lines.push(`- ${condition}`);
    }
  }
  lines.push(
    "",
    `Documentos: comprovante de renda ${simulation.client.incomeProofName ?? "não anexado"}; imposto de renda ${simulation.client.taxReturnName ?? "não anexado"}.`,
    simulation.client.observations
      ? `Observações do vendedor: ${simulation.client.observations}`
      : "Sem observações do vendedor.",
    "",
    "Abra o painel de gestão simulada para aprovar ou recusar esta operação.",
    "Mensagem de demonstração: nenhum e-mail real foi enviado."
  );
  return {
    simulationCode: simulation.code,
    to: MANAGER_EMAIL,
    subject: `[Simulação ${simulation.code}] Análise de crédito ${decisionLabel[simulation.credit.decision].toLowerCase()} - ${simulation.client.name}`,
    body: lines.join("\n"),
    status: "fila_simulada"
  };
}
