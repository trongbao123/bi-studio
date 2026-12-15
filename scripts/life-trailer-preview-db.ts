import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "@/db/schema";

/** Every preview connection starts in PostgreSQL read-only mode, including router lookups. */
const previewClient = postgres(process.env.DATABASE_URL!, {
  prepare: false,
  max: 1,
  ssl: "require",
  connection: { default_transaction_read_only: true },
});

/** Drizzle reads retain production behavior; mutation builders fail before issuing SQL. */
const previewDatabase = new Proxy(drizzle(previewClient, { schema }), {
  get(target, property, receiver) {
    if (["insert", "update", "delete", "transaction"].includes(String(property))) {
      throw new Error(`Preview forbids database operation: ${String(property)}`);
    }

    return Reflect.get(target, property, receiver);
  },
});

/** Read-only replacement for the production database module during this isolated bundle. */
export function db() {
  return previewDatabase;
}

/** Release the only database connection before process termination. */
export async function closePreviewDatabase(): Promise<void> {
  await previewClient.end();
}
