import { createApp } from "./app.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { env } from "./config/env.js";
import { toSafeErrorLog } from "./shared/errors/error-utils.js";
import { logger } from "./shared/logger.js";

async function start(): Promise<void> {
  await connectDatabase(env.MONGODB_URI);
  const server = createApp().listen(env.PORT, () => {
    logger.info({ event: "server.started", port: env.PORT });
  });

  const shutdown = (signal: string) => {
    logger.info({ event: "server.stopping", signal });
    server.close(() => {
      void disconnectDatabase().finally(() => process.exit(0));
    });
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

start().catch((error: unknown) => {
  logger.fatal({ event: "server.start_failed", ...toSafeErrorLog(error) });
  console.error(error instanceof Error ? error.message : "Startup failed");
  process.exit(1);
});
