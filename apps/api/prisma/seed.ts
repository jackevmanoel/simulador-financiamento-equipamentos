import { PrismaClient } from "@prisma/client";
import { buildSeedEmails, buildSeedSimulations, EQUIPMENTS } from "../src/seedData.js";

const prisma = new PrismaClient();

async function main() {
  for (const equipment of EQUIPMENTS) {
    await prisma.equipment.upsert({
      where: { id: equipment.id },
      update: equipment,
      create: equipment
    });
  }
  const simulations = buildSeedSimulations();
  const emails = buildSeedEmails(simulations);
  for (const [index, simulation] of simulations.entries()) {
    const email = emails[index];
    await prisma.simulation.upsert({
      where: { code: simulation.code },
      update: {},
      create: {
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
        createdAt: new Date(simulation.createdAt),
        emails: {
          create: {
            simulationCode: email.simulationCode,
            to: email.to,
            subject: email.subject,
            body: email.body,
            status: email.status,
            createdAt: new Date(email.createdAt)
          }
        }
      }
    });
  }
  console.log(`Seed fictício aplicado: ${EQUIPMENTS.length} equipamentos, ${simulations.length} simulações.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
