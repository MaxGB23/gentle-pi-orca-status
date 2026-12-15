#!/usr/bin/env node
// T6 / S10: read-only snapshot of Orca's agent-status database.
//
// Orca writes one row per surfaced agent status into
// `%APPDATA%\orca\agent-hooks\last-status.db`. This script only ever opens it
// `readOnly`, which is the whole point: verification must never touch the state
// it observes.
//
//   node tools/status-db.mjs            # human-readable snapshot
//   node tools/status-db.mjs --json     # one JSON document, for a harness
//   ORCA_STATUS_DB=<path> ...           # or: --db <path>
//
// Exit codes: 0 read, 2 database missing, 3 database unreadable.
import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const json = args.includes("--json");
const decoded = args.includes("--decoded");
const dbFlag = args.indexOf("--db");
const dbPath =
	(dbFlag >= 0 ? args[dbFlag + 1] : undefined) ??
	process.env.ORCA_STATUS_DB ??
	(process.env.APPDATA ? join(process.env.APPDATA, "orca", "agent-hooks", "last-status.db") : undefined);

function fail(code, message) {
	process.stderr.write(`${message}\n`);
	process.exit(code);
}

if (!dbPath) fail(2, "no database path: set APPDATA, ORCA_STATUS_DB or --db <path>");
if (!existsSync(dbPath)) fail(2, `database not found: ${dbPath}`);

let db;
try {
	db = new DatabaseSync(dbPath, { readOnly: true });
} catch (error) {
	fail(3, `cannot open ${dbPath} read-only: ${error.message}`);
}

const snapshot = { path: dbPath, tables: {} };
try {
	const names = db
		.prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%' order by name")
		.all()
		.map((row) => row.name);
	for (const name of names) {
		const columns = db.prepare(`pragma table_info("${name}")`).all().map((column) => column.name);
		const rows = db.prepare(`select * from "${name}"`).all();
		snapshot.tables[name] = { columns, rows };
	}
	const version = db.prepare("pragma user_version").get();
	snapshot.userVersion = version?.user_version ?? null;
} catch (error) {
	fail(3, `cannot read ${dbPath}: ${error.message}`);
} finally {
	db.close();
}

if (decoded) {
	// One line per stored entry, the fields Orca actually surfaces. `prompt` is
	// deliberately absent: in every row observed on this machine it is empty, so
	// the database proves the state and the identity, not the message we publish.
	for (const row of snapshot.tables.rows?.rows ?? []) {
		let entry;
		try {
			entry = JSON.parse(row.value);
		} catch {
			process.stdout.write(`unparseable\t${row.key}\n`);
			continue;
		}
		const payload = entry.payload ?? {};
		process.stdout.write(
			[
				payload.agentType ?? "",
				payload.state ?? "",
				payload.sessionBoundary === true ? "boundary" : "",
				entry.worktreeId ?? "",
				String(entry.receivedAt ?? ""),
			].join("\t") + "\n",
		);
	}
	process.exit(0);
}

if (json) {
	process.stdout.write(`${JSON.stringify(snapshot, null, 2)}\n`);
	process.exit(0);
}

const tables = Object.keys(snapshot.tables);
process.stdout.write(`${dbPath}  (${tables.length} table${tables.length === 1 ? "" : "s"}, user_version ${snapshot.userVersion})\n`);
for (const name of tables) {
	const { columns, rows } = snapshot.tables[name];
	process.stdout.write(`\n[${name}] ${rows.length} row${rows.length === 1 ? "" : "s"} — ${columns.join(", ")}\n`);
	for (const row of rows) {
		process.stdout.write(`  ${JSON.stringify(row)}\n`);
	}
}
