import { readFile } from "node:fs/promises";
import postgres from "postgres";

/** Apply the same journal and statement boundaries as the production schema fixture. */
async function applyFixtureMigrations(fixture: postgres.ReservedSql) {
  const encoding = "utf8";
  const journal = JSON.parse(await readFile("drizzle/meta/_journal.json", encoding));
  for (const entry of journal.entries) {
    const migration = await readFile(`drizzle/${entry.tag}.sql`, encoding);
    for (const statement of migration.split("--> statement-breakpoint")) {
      if (statement.trim()) await fixture.unsafe(statement);
    }
  }
}

/** Hold the disposable database for a full suite, including migration and teardown. */
export async function openLifeElderTestDatabase(url: string) {
  const address = new URL(url);
  if (!["localhost", "127.0.0.1"].includes(address.hostname) || address.pathname !== "/life_elder_rewrite_test") {
    throw new Error("Expected the dedicated local elder rewrite test database.");
  }

  const client = postgres(url, { max: 10, prepare: false });
  const fixture = await client.reserve();
  try {
    await fixture`select pg_advisory_lock(hashtext('life_elder_test_fixture'))`;
    await fixture.unsafe("drop schema public cascade; create schema public");
    await applyFixtureMigrations(fixture);
  } catch (error) {
    fixture.release();
    await client.end();
    throw error;
  }

  return {
    client,
    async close() {
      await fixture`select pg_advisory_unlock(hashtext('life_elder_test_fixture'))`;
      fixture.release();
      await client.end();
    },
  };
}
