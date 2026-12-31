import "dotenv/config";
import app from "./auth";
import { assertAuthSecrets } from "./server/auth-tokens";
import { db } from "./lib/db";

async function start() {
  assertAuthSecrets();
  await db.$connect();

  const port = Number(process.env.AUTH_API_PORT ?? 4000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("AUTH_API_PORT must be a valid TCP port");
  }

  const server = app.listen(port, () => {
    console.log(`Authentication API listening on port ${port}`);
  });

  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    server.close(() => {
      void db.$disconnect().catch((error: unknown) => {
        console.error("Failed to disconnect from MongoDB", error);
        process.exitCode = 1;
      });
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch((error: unknown) => {
  console.error("Failed to start authentication API", error);
  process.exitCode = 1;
});
