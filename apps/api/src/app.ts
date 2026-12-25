import cors from "@fastify/cors";
import Fastify from "fastify";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  analyzeCredit,
  buildManagerEmail,
  calculateSimulation,
  maskDocument,
  validateItems,
  type SimulationRecord
} from "./domain.js";
import { MemoryStore, type Store } from "./store.js";

const termsSchema = z.object({
  monthlyRate: z.number().min(0).max(0.1),
  installments: z.number().int().min(1).max(60),
  graceDays: z.number().int().min(0).max(180)
});

const itemSchema = z.object({
  equipmentId: z.string().min(1),
  purchaseValue: z.number().positive(),
  downPayment: z.number().min(0)
});

const createSchema = z.object({
  sellerEmail: z.string().email(),
  sellerName: z.string().min(2),
  terms: termsSchema,
  items: z.array(itemSchema).min(1).max(3),
  client: z.object({
    personType: z.enum(["PF", "PJ"]),
    name: z.string().min(2),
    document: z.string().min(11),
    profession: z.string().min(2),
    monthlyIncome: z.number().positive(),
    observations: z.string().max(1000).default(""),
    // Upload simulado: só o nome do arquivo chega à API, nenhum
    // documento real é transmitido ou armazenado.
    incomeProofName: z.string().nullable(),
    taxReturnName: z.string().nullable()
  })
});

const decisionSchema = z.object({
  status: z.enum(["aprovada", "recusada"]),
  note: z.string().max(500).default("")
});

export function buildApp(store: Store = new MemoryStore()) {
  const app = Fastify({ logger: false });
  app.register(cors, { origin: true });

  app.get("/health", async () => ({ ok: true }));

  app.get("/equipments", async () => store.listEquipments());

  // Prévia de cálculo sem registrar: o front usa para conferir os
  // números do servidor antes de enviar a análise.
  app.post("/simulations/calculate", async (request, reply) => {
    const parsed = z
      .object({ terms: termsSchema, items: z.array(itemSchema).min(1).max(3) })
      .safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ errors: ["Dados de cálculo inválidos."] });
    }
    const catalog = await store.listEquipments();
    const errors = validateItems(parsed.data.items, catalog);
    if (errors.length > 0) return reply.code(400).send({ errors });
    return calculateSimulation(parsed.data.items, parsed.data.terms);
  });

  app.post("/simulations", async (request, reply) => {
    const parsed = createSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ errors: ["Dados da simulação inválidos."] });
    }
    const data = parsed.data;
    const catalog = await store.listEquipments();
    const errors = validateItems(data.items, catalog);
    if (errors.length > 0) return reply.code(400).send({ errors });

    const { items, totals } = calculateSimulation(data.items, data.terms);
    const credit = analyzeCredit(
      {
        personType: data.client.personType,
        document: data.client.document,
        monthlyIncome: data.client.monthlyIncome,
        profession: data.client.profession,
        hasIncomeProof: data.client.incomeProofName !== null,
        hasTaxReturn: data.client.taxReturnName !== null
      },
      totals,
      data.terms
    );

    const simulation: SimulationRecord = {
      id: randomUUID(),
      code: await store.nextCode(),
      sellerEmail: data.sellerEmail,
      sellerName: data.sellerName,
      terms: data.terms,
      items: items.map((item) => ({
        ...item,
        equipmentName:
          catalog.find((equipment) => equipment.id === item.equipmentId)
            ?.name ?? item.equipmentId
      })),
      totals,
      client: {
        personType: data.client.personType,
        name: data.client.name,
        documentMasked: maskDocument(data.client.document),
        profession: data.client.profession,
        monthlyIncome: data.client.monthlyIncome,
        observations: data.client.observations,
        incomeProofName: data.client.incomeProofName,
        taxReturnName: data.client.taxReturnName
      },
      credit,
      managerStatus: "aguardando",
      managerNote: "",
      createdAt: new Date().toISOString()
    };

    const email = {
      id: randomUUID(),
      ...buildManagerEmail(simulation),
      createdAt: simulation.createdAt
    };
    const saved = await store.createSimulation(simulation, email);
    return reply.code(201).send({ simulation: saved, emailPreview: email });
  });

  app.get("/simulations", async (request) => {
    const query = request.query as { sellerEmail?: string };
    return store.listSimulations(query.sellerEmail);
  });

  // Painel da gestora simulado: sem autenticação real nesta demonstração.
  // Em produção, estas rotas exigiriam login e perfil de gestão.
  app.get("/manager/simulations", async () => store.listSimulations());

  app.patch("/manager/simulations/:id/decision", async (request, reply) => {
    const parsed = decisionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ errors: ["Decisão inválida."] });
    }
    const { id } = request.params as { id: string };
    const updated = await store.decideSimulation(
      id,
      parsed.data.status,
      parsed.data.note
    );
    if (!updated) {
      return reply.code(404).send({ errors: ["Simulação não encontrada."] });
    }
    return updated;
  });

  app.get("/manager/email-queue", async () => store.listEmails());

  return app;
}
