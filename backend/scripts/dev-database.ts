import { mkdirSync } from "node:fs";
import { MongoMemoryReplSet } from "mongodb-memory-server";

/**
 * Banco de DESENVOLVIMENTO opcional: sobe um MongoDB em replica set de 1 nó (necessário para
 * transações) sem exigir configurar o MongoDB instalado na máquina. Os dados ficam em backend/.data.
 * Na primeira execução o binário do MongoDB é baixado automaticamente.
 */
const PORT = 27018;
const DB_PATH = ".data/mongo";

mkdirSync(DB_PATH, { recursive: true });
const replSet = await MongoMemoryReplSet.create({
  replSet: { name: "rs0", count: 1, storageEngine: "wiredTiger" },
  instanceOpts: [{ port: PORT, dbPath: DB_PATH }],
});

console.log(`MongoDB (replica set rs0) pronto em mongodb://127.0.0.1:${PORT}/?replicaSet=rs0`);
console.log("Pressione Ctrl+C para encerrar.");

const stop = async () => {
  await replSet.stop({ doCleanup: false });
  process.exit(0);
};
process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());
