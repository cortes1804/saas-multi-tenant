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
  await mongoose.connection.syncIndexes();
}

export function disconnectDatabase(): Promise<void> {
  return mongoose.disconnect();
}
