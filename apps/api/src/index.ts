import { buildApp } from "./app.js";
import { PrismaStore } from "./prismaStore.js";
import { MemoryStore } from "./store.js";

// Com DATABASE_URL usa PostgreSQL via Prisma; sem, roda em memória
// com o seed fictício, suficiente para desenvolver e demonstrar.
const store = process.env.DATABASE_URL
  ? new PrismaStore()
  : new MemoryStore();

const app = buildApp(store);
const port = Number(process.env.PORT ?? 3333);
app
  .listen({ port, host: "0.0.0.0" })
  .then(() => console.log(`API do simulador em http://localhost:${port}`))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
