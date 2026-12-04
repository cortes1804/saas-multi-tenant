import mongoose from "mongoose";

export async function connectDatabase(uri: string): Promise<void> {
  mongoose.set("strictQuery", true);
  // Falha na inicialização se não houver replica set: o cadastro depende de transações.
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  const hello = await mongoose.connection.db?.admin().command({ hello: 1 });
  if (!hello?.setName) {
    await mongoose.disconnect();
    throw new Error("MongoDB must run as a replica set (transactions are required). See README.");
  }
  // createIndexes apenas cria índices ausentes; não remove índices existentes (ao contrário de syncIndexes).
  for (const model of Object.values(mongoose.connection.models)) {
    await model.createIndexes();
  }
}

export function disconnectDatabase(): Promise<void> {
  return mongoose.disconnect();
}
