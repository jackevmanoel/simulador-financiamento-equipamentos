import { useEffect, useMemo, useState } from "react";
import { api, isDemo } from "./api";
import {
  calculateSimulation,
  MAX_EQUIPMENTS,
  minimumDownPayment,
  type CreditDecision,
  type EmailPreview,
  type Equipment,
  type ManagerStatus,
  type PersonType,
  type SimulationRecord
} from "./domain";

type View = "nova" | "historico" | "gestao" | "emails";

const brl = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const pct = (ratio: number) =>
  `${(Math.round(ratio * 1000) / 10).toLocaleString("pt-BR")}%`;

function parseMoney(raw: string): number {
  const cleaned = raw.replace(/[R$\s]/g, "");
  if (!cleaned) return 0;
  const normalized = cleaned.includes(",")
    ? cleaned.replace(/\./g, "").replace(",", ".")
    : cleaned;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : 0;
}

const moneyText = (value: number) =>
  value.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

const decisionLabel: Record<CreditDecision, string> = {
  aprovado: "Aprovado",
  aprovado_com_condicoes: "Aprovado com condições",
  nao_aprovado: "Não aprovado"
};

const managerLabel: Record<ManagerStatus, string> = {
  aguardando: "Aguardando gestora",
  aprovada: "Aprovada pela gestora",
  recusada: "Recusada pela gestora"
};

const PROFESSIONS = [
  "Clínica de estética",
  "Biomédica esteta",
  "Médica dermatologista",
  "Fisioterapeuta dermatofuncional",
  "Esteticista",
  "Studio de estética corporal",
  "Farmacêutica esteta",
  "Outra"
];

interface ItemDraft {
  purchaseRaw: string;
  downRaw: string;
  downEdited: boolean;
}

export default function App() {
  const [view, setView] = useState<View>("nova");
  const [step, setStep] = useState(1);
  const [equipments, setEquipments] = useState<Equipment[]>([]);
  const [sellerName, setSellerName] = useState("");
  const [sellerEmail, setSellerEmail] = useState("");
  const [selected, setSelected] = useState<Record<string, ItemDraft>>({});
  const [ratePct, setRatePct] = useState("2,10");
  const [installments, setInstallments] = useState(24);
  const [graceDays, setGraceDays] = useState(30);
  const [personType, setPersonType] = useState<PersonType>("PJ");
  const [clientName, setClientName] = useState("");
  const [document, setDocument] = useState("");
  const [profession, setProfession] = useState(PROFESSIONS[0]);
  const [incomeRaw, setIncomeRaw] = useState("");
  const [observations, setObservations] = useState("");
  const [incomeProofName, setIncomeProofName] = useState<string | null>(null);
  const [taxReturnName, setTaxReturnName] = useState<string | null>(null);
  const [result, setResult] = useState<SimulationRecord | null>(null);
  const [resultEmail, setResultEmail] = useState<EmailPreview | null>(null);
  const [history, setHistory] = useState<SimulationRecord[]>([]);
  const [managerList, setManagerList] = useState<SimulationRecord[]>([]);
  const [emails, setEmails] = useState<EmailPreview[]>([]);
  const [managerFilter, setManagerFilter] = useState<"todas" | ManagerStatus>(
    "todas"
  );
  const [expanded, setExpanded] = useState<string | null>(null);
  const [managerNotes, setManagerNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .listEquipments()
      .then(setEquipments)
      .catch(() => setError("Não foi possível carregar o catálogo."));
  }, []);

  const terms = useMemo(
    () => ({
      monthlyRate: parseMoney(ratePct) / 100,
      installments,
      graceDays
    }),
    [ratePct, installments, graceDays]
  );

  const itemInputs = useMemo(
    () =>
      Object.entries(selected).map(([equipmentId, draft]) => ({
        equipmentId,
        purchaseValue: parseMoney(draft.purchaseRaw),
        downPayment: parseMoney(draft.downRaw)
      })),
    [selected]
  );

  const calculation = useMemo(
    () =>
      itemInputs.length > 0
        ? calculateSimulation(itemInputs, terms)
        : null,
    [itemInputs, terms]
  );

  const selectedCount = Object.keys(selected).length;

  function toggleEquipment(equipment: Equipment) {
    setError("");
    setSelected((current) => {
      if (current[equipment.id]) {
        const next = { ...current };
        delete next[equipment.id];
        return next;
      }
      if (Object.keys(current).length >= MAX_EQUIPMENTS) {
        setError(`Selecione no máximo ${MAX_EQUIPMENTS} equipamentos.`);
        return current;
      }
      return {
        ...current,
        [equipment.id]: {
          purchaseRaw: moneyText(equipment.suggestedPrice),
          downRaw: moneyText(minimumDownPayment(equipment.suggestedPrice)),
          downEdited: false
        }
      };
    });
  }

  function updateItem(id: string, patch: Partial<ItemDraft>) {
    setSelected((current) => {
      const draft = { ...current[id], ...patch };
      if (patch.purchaseRaw !== undefined && !draft.downEdited) {
        draft.downRaw = moneyText(
          minimumDownPayment(parseMoney(draft.purchaseRaw))
        );
      }
      return { ...current, [id]: draft };
    });
  }

  function goToStep(next: number) {
    setError("");
    if (next === 2 && step === 1) {
      if (sellerName.trim().length < 2) {
        setError("Informe o nome do vendedor.");
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sellerEmail.trim())) {
        setError("Informe um e-mail válido do vendedor.");
        return;
      }
    }
    if (next === 3 && step === 2) {
      if (selectedCount === 0) {
        setError("Selecione pelo menos um equipamento.");
        return;
      }
      for (const item of itemInputs) {
        if (item.purchaseValue <= 0) {
          setError("Valor da compra precisa ser maior que zero.");
          return;
        }
        if (item.downPayment < minimumDownPayment(item.purchaseValue)) {
          setError("Entrada abaixo do mínimo de 30% em um dos equipamentos.");
          return;
        }
      }
    }
    setStep(next);
    window.scrollTo({ top: 0 });
  }

  async function submitAnalysis() {
    setError("");
    if (clientName.trim().length < 2) {
      setError("Informe em nome de quem será a análise.");
      return;
    }
    if (document.replace(/\D/g, "").length < 11) {
      setError(
        personType === "PF"
          ? "Informe o CPF do cliente para a análise simulada."
          : "Informe o CNPJ do cliente para a análise simulada."
      );
      return;
    }
    if (parseMoney(incomeRaw) <= 0) {
      setError("Informe a renda ou faturamento mensal declarado.");
      return;
    }
    setBusy(true);
    try {
      const { simulation, emailPreview } = await api.createSimulation({
        sellerEmail: sellerEmail.trim(),
        sellerName: sellerName.trim(),
        terms,
        items: itemInputs,
        client: {
          personType,
          name: clientName.trim(),
          document,
          profession,
          monthlyIncome: parseMoney(incomeRaw),
          observations: observations.trim(),
          incomeProofName,
          taxReturnName
        }
      });
      setResult(simulation);
      setResultEmail(emailPreview);
      setStep(4);
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao enviar a análise.");
    } finally {
      setBusy(false);
    }
  }

  async function openView(next: View) {
    setView(next);
    setError("");
    setExpanded(null);
    window.scrollTo({ top: 0 });
    try {
      if (next === "historico") {
        setHistory(
          sellerEmail.trim()
            ? await api.listSimulations(sellerEmail.trim())
            : []
        );
      }
      if (next === "gestao") setManagerList(await api.listSimulations());
      if (next === "emails") setEmails(await api.listEmails());
    } catch {
      setError("Não foi possível carregar os registros.");
    }
  }

  async function decide(
    simulation: SimulationRecord,
    status: "aprovada" | "recusada"
  ) {
    setBusy(true);
    try {
      const updated = await api.decideSimulation(
        simulation.id,
        status,
        managerNotes[simulation.id] ?? ""
      );
      setManagerList((current) =>
        current.map((item) => (item.id === updated.id ? updated : item))
      );
      if (result?.id === updated.id) setResult(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao registrar decisão.");
    } finally {
      setBusy(false);
    }
  }

  function newSimulation() {
    setSelected({});
    setClientName("");
    setDocument("");
    setIncomeRaw("");
    setObservations("");
    setIncomeProofName(null);
    setTaxReturnName(null);
    setResult(null);
    setResultEmail(null);
    setStep(2);
    setView("nova");
    window.scrollTo({ top: 0 });
  }

  const filteredManager = managerList.filter(
    (simulation) =>
      managerFilter === "todas" || simulation.managerStatus === managerFilter
  );

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <div>
            <strong>Alavanca Equipamentos</strong>
            <small>Simulador de financiamento</small>
          </div>
        </div>
        <nav className="topnav" aria-label="Navegação principal">
          <NavButton active={view === "nova"} onClick={() => openView("nova")}>
            Nova simulação
          </NavButton>
          <NavButton
            active={view === "historico"}
            onClick={() => openView("historico")}
          >
            Meu histórico
          </NavButton>
          <NavButton active={view === "gestao"} onClick={() => openView("gestao")}>
            Gestão simulada
          </NavButton>
          <NavButton active={view === "emails"} onClick={() => openView("emails")}>
            E-mails da gestora
          </NavButton>
        </nav>
      </header>

      <main>
        <p className="demo-note">
          Demonstração com dados 100% fictícios. No sistema original, a
          análise consultava o Serasa via API e o resultado aparecia para o
          vendedor, com e-mail detalhado para a gestora. Nesta demo, regras
          simuladas ocupam o lugar da consulta ao Serasa e nenhum e-mail
          real é enviado: a gestora recebe uma prévia na fila simulada.
          {isDemo ? " Nesta demo, tudo fica salvo só no seu navegador." : ""}
        </p>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        {view === "nova" && (
          <>
            <ol className="steps" aria-label="Etapas da simulação">
              {["Acesso", "Simulação", "Cadastro", "Resultado"].map(
                (label, index) => (
                  <li
                    key={label}
                    className={
                      step === index + 1
                        ? "current"
                        : step > index + 1
                          ? "done"
                          : ""
                    }
                    aria-current={step === index + 1 ? "step" : undefined}
                  >
                    <span>{index + 1}</span>
                    {label}
                  </li>
                )
              )}
            </ol>

            {step === 1 && (
              <section className="panel narrow">
                <h1>Quem está simulando?</h1>
                <p className="lede">
                  O e-mail do vendedor registra a simulação no histórico e
                  identifica quem conduziu a venda.
                </p>
                <label>
                  Nome do vendedor
                  <input
                    value={sellerName}
                    onChange={(event) => setSellerName(event.target.value)}
                    placeholder="Ex.: Marina Costa"
                    autoComplete="name"
                  />
                </label>
                <label>
                  E-mail do vendedor
                  <input
                    value={sellerEmail}
                    onChange={(event) => setSellerEmail(event.target.value)}
                    placeholder="vendedor@empresa.exemplo"
                    type="email"
                    autoComplete="email"
                  />
                </label>
                <button
                  className="primary"
                  type="button"
                  onClick={() => goToStep(2)}
                >
                  Iniciar simulação
                </button>
                <button
                  className="ghost"
                  type="button"
                  onClick={() => {
                    setSellerName("Marina Costa");
                    setSellerEmail(
                      "marina.costa@alavanca-equipamentos.exemplo"
                    );
                  }}
                >
                  Usar vendedor de demonstração
                </button>
              </section>
            )}

            {step === 2 && (
              <section className="panel">
                <div className="panel-head">
                  <h1>Equipamentos e condições</h1>
                  <span className="counter">
                    {selectedCount}/{MAX_EQUIPMENTS} selecionados
                  </span>
                </div>
                <div className="equipment-grid">
                  {equipments.map((equipment) => {
                    const draft = selected[equipment.id];
                    const itemCalc = calculation?.items.find(
                      (item) => item.equipmentId === equipment.id
                    );
                    const purchase = draft ? parseMoney(draft.purchaseRaw) : 0;
                    const down = draft ? parseMoney(draft.downRaw) : 0;
                    const belowMinimum =
                      draft !== undefined &&
                      purchase > 0 &&
                      down < minimumDownPayment(purchase);
                    return (
                      <article
                        key={equipment.id}
                        className={`equipment ${draft ? "chosen" : ""}`}
                      >
                        <button
                          type="button"
                          className="equipment-toggle"
                          aria-pressed={draft !== undefined}
                          onClick={() => toggleEquipment(equipment)}
                        >
                          <span className="equipment-code">
                            {equipment.code} · {equipment.category}
                          </span>
                          <strong>{equipment.name}</strong>
                          <span>{equipment.blurb}</span>
                          <span className="equipment-price">
                            Valor sugerido {brl(equipment.suggestedPrice)}
                          </span>
                          <span className="check" aria-hidden="true">
                            {draft ? "Selecionado" : "Selecionar"}
                          </span>
                        </button>
                        {draft && itemCalc && (
                          <div className="item-form">
                            <label>
                              Valor da compra (R$)
                              <input
                                inputMode="decimal"
                                value={draft.purchaseRaw}
                                onChange={(event) =>
                                  updateItem(equipment.id, {
                                    purchaseRaw: event.target.value
                                  })
                                }
                              />
                            </label>
                            <label>
                              Entrada, mínimo de 30% (R$)
                              <input
                                inputMode="decimal"
                                value={draft.downRaw}
                                aria-invalid={belowMinimum}
                                onChange={(event) =>
                                  updateItem(equipment.id, {
                                    downRaw: event.target.value,
                                    downEdited: true
                                  })
                                }
                              />
                            </label>
                            {belowMinimum && (
                              <p className="field-error">
                                Entrada mínima de{" "}
                                {brl(minimumDownPayment(purchase))} para este
                                valor.
                              </p>
                            )}
                            <dl className="item-numbers">
                              <div>
                                <dt>Entrada</dt>
                                <dd>
                                  {brl(itemCalc.downPayment)} (
                                  {pct(itemCalc.downPaymentRatio)})
                                </dd>
                              </div>
                              <div>
                                <dt>Valor parcelado</dt>
                                <dd>{brl(itemCalc.financedValue)}</dd>
                              </div>
                              <div>
                                <dt>Parcela</dt>
                                <dd className="strong">
                                  {brl(itemCalc.installmentValue)}
                                </dd>
                              </div>
                              <div>
                                <dt>Total pago</dt>
                                <dd>{brl(itemCalc.totalPaid)}</dd>
                              </div>
                            </dl>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>

                <div className="terms">
                  <h2>Condições do financiamento</h2>
                  <div className="terms-grid">
                    <label>
                      Taxa mensal (% a.m.)
                      <input
                        inputMode="decimal"
                        value={ratePct}
                        onChange={(event) => setRatePct(event.target.value)}
                      />
                    </label>
                    <label>
                      Prazo
                      <select
                        value={installments}
                        onChange={(event) =>
                          setInstallments(Number(event.target.value))
                        }
                      >
                        {[6, 12, 18, 21, 24, 30, 36].map((option) => (
                          <option key={option} value={option}>
                            {option}x
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Carência do 1º vencimento
                      <select
                        value={graceDays}
                        onChange={(event) =>
                          setGraceDays(Number(event.target.value))
                        }
                      >
                        {[30, 45, 60, 90].map((option) => (
                          <option key={option} value={option}>
                            {option} dias
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <p className="hint">
                    Carência acima de 30 dias capitaliza os meses excedentes
                    sobre o saldo financiado.
                  </p>
                </div>

                {calculation && (
                  <Summary
                    totals={calculation.totals}
                    installments={installments}
                    graceDays={graceDays}
                    ratePct={ratePct}
                  />
                )}

                <div className="actions">
                  <button
                    className="ghost"
                    type="button"
                    onClick={() => goToStep(1)}
                  >
                    Voltar
                  </button>
                  <button
                    className="primary"
                    type="button"
                    onClick={() => goToStep(3)}
                  >
                    Continuar para o cadastro
                  </button>
                </div>
              </section>
            )}

            {step === 3 && calculation && (
              <section className="panel">
                <h1>Cadastro para a análise</h1>
                <Summary
                  totals={calculation.totals}
                  installments={installments}
                  graceDays={graceDays}
                  ratePct={ratePct}
                  compact
                />
                <p className="seller-line">
                  Vendedor: {sellerName} · {sellerEmail}
                </p>

                <fieldset className="person-type">
                  <legend>Em nome de quem será esta análise de crédito?</legend>
                  <label className="radio-card">
                    <input
                      type="radio"
                      name="personType"
                      checked={personType === "PF"}
                      onChange={() => setPersonType("PF")}
                    />
                    Pessoa física
                  </label>
                  <label className="radio-card">
                    <input
                      type="radio"
                      name="personType"
                      checked={personType === "PJ"}
                      onChange={() => setPersonType("PJ")}
                    />
                    Pessoa jurídica
                  </label>
                </fieldset>

                <div className="form-grid">
                  <label>
                    {personType === "PF"
                      ? "Nome do cliente"
                      : "Razão social ou nome fantasia"}
                    <input
                      value={clientName}
                      onChange={(event) => setClientName(event.target.value)}
                      placeholder="Nome fictício para a demonstração"
                    />
                  </label>
                  <label>
                    {personType === "PF" ? "CPF" : "CNPJ"}
                    <input
                      value={document}
                      onChange={(event) => setDocument(event.target.value)}
                      placeholder={
                        personType === "PF"
                          ? "000.000.000-00"
                          : "00.000.000/0001-00"
                      }
                      inputMode="numeric"
                    />
                    <span className="hint">
                      Nesta demo, usado só para derivar o score simulado.
                      O Serasa não é consultado aqui.
                    </span>
                  </label>
                  <label>
                    Profissão ou perfil
                    <select
                      value={profession}
                      onChange={(event) => setProfession(event.target.value)}
                    >
                      {PROFESSIONS.map((option) => (
                        <option key={option}>{option}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {personType === "PF"
                      ? "Renda mensal declarada (R$)"
                      : "Faturamento mensal declarado (R$)"}
                    <input
                      inputMode="decimal"
                      value={incomeRaw}
                      onChange={(event) => setIncomeRaw(event.target.value)}
                      placeholder="Ex.: 25.000,00"
                    />
                  </label>
                </div>

                <label>
                  Observações
                  <textarea
                    value={observations}
                    onChange={(event) => setObservations(event.target.value)}
                    placeholder="Ex.: local do cliente, evento de origem, contato preferencial, orçamento..."
                    rows={3}
                  />
                </label>

                <div className="documents">
                  <h2>Documentos</h2>
                  <p className="hint">
                    Upload simulado: só o nome do arquivo é registrado,
                    nenhum arquivo sai do navegador.
                  </p>
                  <DocumentField
                    label="Comprovante de renda (últimos 90 dias)"
                    fileName={incomeProofName}
                    onPick={setIncomeProofName}
                  />
                  <DocumentField
                    label="Declaração de imposto de renda"
                    fileName={taxReturnName}
                    onPick={setTaxReturnName}
                  />
                </div>

                <div className="actions">
                  <button
                    className="ghost"
                    type="button"
                    onClick={() => goToStep(2)}
                  >
                    Voltar
                  </button>
                  <button
                    className="primary"
                    type="button"
                    disabled={busy}
                    onClick={submitAnalysis}
                  >
                    {busy ? "Analisando..." : "Enviar para análise de crédito"}
                  </button>
                </div>
              </section>
            )}

            {step === 4 && result && (
              <section className="panel">
                <div className={`stamp stamp-${result.credit.decision}`}>
                  <span>{decisionLabel[result.credit.decision]}</span>
                  <small>
                    Análise simulada nesta demo {result.code} · score
                    simulado{" "}
                    {result.credit.simulatedScore}
                  </small>
                </div>
                <p className="lede">
                  Resultado na tela para o vendedor. A gestora recebeu a
                  prévia detalhada na fila simulada e decide na gestão:{" "}
                  <strong>{managerLabel[result.managerStatus]}</strong>.
                </p>

                <Summary
                  totals={result.totals}
                  installments={result.terms.installments}
                  graceDays={result.terms.graceDays}
                  ratePct={moneyText(result.terms.monthlyRate * 100)}
                />

                <h2>Por que este resultado</h2>
                <ul className="reasons">
                  {result.credit.reasons.map((reason) => (
                    <li key={reason.text} className={`reason-${reason.severity}`}>
                      {reason.text}
                    </li>
                  ))}
                </ul>
                {result.credit.conditions.length > 0 && (
                  <>
                    <h2>Condições</h2>
                    <ul className="conditions">
                      {result.credit.conditions.map((condition) => (
                        <li key={condition}>{condition}</li>
                      ))}
                    </ul>
                  </>
                )}

                {resultEmail && (
                  <details className="email-preview">
                    <summary>
                      Prévia do e-mail detalhado para a gestora
                    </summary>
                    <p className="email-meta">
                      Para: {resultEmail.to}
                      <br />
                      Assunto: {resultEmail.subject}
                    </p>
                    <pre>{resultEmail.body}</pre>
                  </details>
                )}

                <div className="actions">
                  <button
                    className="ghost"
                    type="button"
                    onClick={() => openView("gestao")}
                  >
                    Abrir gestão simulada
                  </button>
                  <button className="primary" type="button" onClick={newSimulation}>
                    Nova simulação
                  </button>
                </div>
              </section>
            )}
          </>
        )}

        {view === "historico" && (
          <section className="panel">
            <h1>Meu histórico</h1>
            {!sellerEmail.trim() ? (
              <p className="empty">
                Informe o e-mail do vendedor na etapa de acesso para ver as
                simulações registradas nele.
              </p>
            ) : history.length === 0 ? (
              <p className="empty">
                Nenhuma simulação registrada para {sellerEmail} ainda.
              </p>
            ) : (
              <div className="card-list">
                {history.map((simulation) => (
                  <SimulationCard
                    key={simulation.id}
                    simulation={simulation}
                    expanded={expanded === simulation.id}
                    onToggle={() =>
                      setExpanded(
                        expanded === simulation.id ? null : simulation.id
                      )
                    }
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {view === "gestao" && (
          <section className="panel">
            <h1>Gestão simulada</h1>
            <p className="lede">
              Painel da gestora nesta demonstração, sem login real. Aprovar
              ou recusar aqui atualiza o status que o vendedor vê.
            </p>
            <div className="chips" role="group" aria-label="Filtrar por status">
              {(
                [
                  ["todas", "Todas"],
                  ["aguardando", "Aguardando"],
                  ["aprovada", "Aprovadas"],
                  ["recusada", "Recusadas"]
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={managerFilter === value ? "chip active" : "chip"}
                  onClick={() => setManagerFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            {filteredManager.length === 0 ? (
              <p className="empty">Nenhuma simulação neste filtro.</p>
            ) : (
              <div className="card-list">
                {filteredManager.map((simulation) => (
                  <SimulationCard
                    key={simulation.id}
                    simulation={simulation}
                    expanded={expanded === simulation.id}
                    onToggle={() =>
                      setExpanded(
                        expanded === simulation.id ? null : simulation.id
                      )
                    }
                  >
                    <label>
                      Nota da gestora
                      <input
                        value={managerNotes[simulation.id] ?? ""}
                        onChange={(event) =>
                          setManagerNotes((current) => ({
                            ...current,
                            [simulation.id]: event.target.value
                          }))
                        }
                        placeholder="Ex.: liberar após anexar o imposto de renda"
                      />
                    </label>
                    <div className="actions">
                      <button
                        className="ghost danger"
                        type="button"
                        disabled={busy}
                        onClick={() => decide(simulation, "recusada")}
                      >
                        Recusar operação
                      </button>
                      <button
                        className="primary"
                        type="button"
                        disabled={busy}
                        onClick={() => decide(simulation, "aprovada")}
                      >
                        Aprovar operação
                      </button>
                    </div>
                  </SimulationCard>
                ))}
              </div>
            )}
          </section>
        )}

        {view === "emails" && (
          <section className="panel">
            <h1>E-mails da gestora</h1>
            <p className="lede">
              Fila simulada: cada análise gera a prévia detalhada abaixo.
              Nenhum e-mail real é enviado nesta demonstração.
            </p>
            {emails.length === 0 ? (
              <p className="empty">Nenhum e-mail na fila simulada.</p>
            ) : (
              <div className="card-list">
                {emails.map((email) => (
                  <article key={email.id} className="record-card">
                    <button
                      type="button"
                      className="record-head"
                      aria-expanded={expanded === email.id}
                      onClick={() =>
                        setExpanded(expanded === email.id ? null : email.id)
                      }
                    >
                      <span>
                        <strong>{email.simulationCode}</strong>
                        <small>{email.subject}</small>
                      </span>
                      <span className="badge badge-aguardando">
                        Fila simulada
                      </span>
                    </button>
                    {expanded === email.id && (
                      <div className="record-body">
                        <p className="email-meta">Para: {email.to}</p>
                        <pre>{email.body}</pre>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      <nav className="bottomnav" aria-label="Navegação móvel">
        <NavButton active={view === "nova"} onClick={() => openView("nova")}>
          Simular
        </NavButton>
        <NavButton
          active={view === "historico"}
          onClick={() => openView("historico")}
        >
          Histórico
        </NavButton>
        <NavButton active={view === "gestao"} onClick={() => openView("gestao")}>
          Gestão
        </NavButton>
        <NavButton active={view === "emails"} onClick={() => openView("emails")}>
          E-mails
        </NavButton>
      </nav>
    </div>
  );
}

function NavButton({
  active,
  onClick,
  children
}: {
  active: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      className={active ? "nav-button active" : "nav-button"}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function Summary({
  totals,
  installments,
  graceDays,
  ratePct,
  compact = false
}: {
  totals: SimulationRecord["totals"];
  installments: number;
  graceDays: number;
  ratePct: string;
  compact?: boolean;
}) {
  return (
    <div className={compact ? "summary compact" : "summary"}>
      <div className="summary-main">
        <span>Parcela mensal total</span>
        <strong>{brl(totals.installmentValue)}</strong>
        <small>
          {installments}x · taxa {ratePct}% a.m. · carência de {graceDays}{" "}
          dias
        </small>
        <div className="ruler" aria-hidden="true">
          <span className="ruler-grace" title="Carência" />
          {Array.from({ length: installments }, (_, index) => (
            <span key={index} className="ruler-tick" />
          ))}
        </div>
        <small className="ruler-legend">
          Carência de {graceDays} dias e {installments} parcelas
        </small>
      </div>
      <dl className="summary-numbers">
        <div>
          <dt>Total da compra</dt>
          <dd>{brl(totals.purchaseValue)}</dd>
        </div>
        <div>
          <dt>Entrada</dt>
          <dd>
            {brl(totals.downPayment)} ({pct(totals.downPaymentRatio)})
          </dd>
        </div>
        <div>
          <dt>Valor parcelado</dt>
          <dd>{brl(totals.financedValue)}</dd>
        </div>
        <div>
          <dt>Total pago</dt>
          <dd>{brl(totals.totalPaid)}</dd>
        </div>
      </dl>
    </div>
  );
}

function DocumentField({
  label,
  fileName,
  onPick
}: {
  label: string;
  fileName: string | null;
  onPick: (name: string | null) => void;
}) {
  return (
    <div className="document-field">
      <span>{label}</span>
      {fileName ? (
        <span className="document-chosen">
          {fileName}
          <button type="button" onClick={() => onPick(null)}>
            Remover
          </button>
        </span>
      ) : (
        <label className="document-pick">
          Escolher arquivo
          <input
            type="file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              onPick(file ? file.name : null);
              event.target.value = "";
            }}
          />
        </label>
      )}
    </div>
  );
}

function SimulationCard({
  simulation,
  expanded,
  onToggle,
  children
}: {
  simulation: SimulationRecord;
  expanded: boolean;
  onToggle: () => void;
  children?: React.ReactNode;
}) {
  return (
    <article className="record-card">
      <button
        type="button"
        className="record-head"
        aria-expanded={expanded}
        onClick={onToggle}
      >
        <span>
          <strong>
            {simulation.code} · {simulation.client.name}
          </strong>
          <small>
            {simulation.items.map((item) => item.equipmentName).join(" + ")} ·{" "}
            {brl(simulation.totals.installmentValue)} em{" "}
            {simulation.terms.installments}x
          </small>
        </span>
        <span className={`badge badge-${simulation.credit.decision}`}>
          {decisionLabel[simulation.credit.decision]}
        </span>
      </button>
      {expanded && (
        <div className="record-body">
          <dl className="item-numbers">
            <div>
              <dt>Vendedor</dt>
              <dd>
                {simulation.sellerName} ({simulation.sellerEmail})
              </dd>
            </div>
            <div>
              <dt>Cliente</dt>
              <dd>
                {simulation.client.personType} · documento{" "}
                {simulation.client.documentMasked} ·{" "}
                {simulation.client.profession}
              </dd>
            </div>
            <div>
              <dt>Total da compra</dt>
              <dd>{brl(simulation.totals.purchaseValue)}</dd>
            </div>
            <div>
              <dt>Entrada</dt>
              <dd>
                {brl(simulation.totals.downPayment)} (
                {pct(simulation.totals.downPaymentRatio)})
              </dd>
            </div>
            <div>
              <dt>Parcela</dt>
              <dd>
                {brl(simulation.totals.installmentValue)} em{" "}
                {simulation.terms.installments}x
              </dd>
            </div>
            <div>
              <dt>Score simulado</dt>
              <dd>
                {simulation.credit.simulatedScore} · comprometimento de{" "}
                {pct(simulation.credit.commitmentRatio)} da renda
              </dd>
            </div>
            <div>
              <dt>Gestora</dt>
              <dd>
                {managerLabel[simulation.managerStatus]}
                {simulation.managerNote
                  ? ` · ${simulation.managerNote}`
                  : ""}
              </dd>
            </div>
            <div>
              <dt>Documentos</dt>
              <dd>
                Renda: {simulation.client.incomeProofName ?? "não anexado"} ·
                IR: {simulation.client.taxReturnName ?? "não anexado"}
              </dd>
            </div>
          </dl>
          <ul className="reasons">
            {simulation.credit.reasons.map((reason) => (
              <li key={reason.text} className={`reason-${reason.severity}`}>
                {reason.text}
              </li>
            ))}
          </ul>
          {simulation.credit.conditions.length > 0 && (
            <ul className="conditions">
              {simulation.credit.conditions.map((condition) => (
                <li key={condition}>{condition}</li>
              ))}
            </ul>
          )}
          {children}
        </div>
      )}
    </article>
  );
}
