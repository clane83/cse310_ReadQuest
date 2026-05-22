/*
 * Future Neon/Postgres adapter.
 *
 * The app currently calls a small store interface:
 *   - readDb()
 *   - writeDb(db)
 *
 * That keeps today's JSON persistence isolated while leaving a clear place to
 * replace table reads/writes with Neon queries later. When Neon is ready, this
 * file should expose createNeonStore({ connectionString }) with the same
 * interface or, preferably, route-level repository methods.
 */

function createNeonStore() {
  throw new Error("Neon store is not configured yet. Use server/db/jsonStore.js until DATABASE_URL is ready.");
}

module.exports = { createNeonStore };
