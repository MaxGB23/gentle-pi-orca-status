#!/usr/bin/env node
// Real-bus session harness.
//
// Not part of the package and not part of `npm test` (CI has no credentials and
// no interactive mode). This is the missing link between `test/extension.test.mjs`
// — which fakes pi's `EventBus` — and the interactive TUI, which cannot run here.
//
// What is REAL here:
//   - pi's loader and its jiti TypeScript extension loading (src/index.ts runs as
//     shipped, unmodified),
//   - pi's `EventBus` (`createEventBus`, the same object the extension sees as
//     `pi.events`, wrapped by the loader's error-reporting adapter),
//   - pi's real binding path: `AgentSession.bindExtensions({uiContext, mode})`,
//     which sets the extension UI context and emits `session_start`,
//   - pi's own `ctx.mode` / `ctx.hasUI` / `ctx.ui` context construction.
//
// What is FAKE here, and only this:
//   - `uiContext.setWidget`: it records the registration and invokes the factory
//     with a fake `tui` (`{ terminal: { setProgramStatus } }`) that records every
//     call. In the TUI the same factory receives the live TUI and terminal.
//   - the `Theme` second argument of the widget factory (a stub; our extension
//     does not read it — see the report).
//
// Hermetic: HOME/USERPROFILE point at a fresh system temp directory so the real
// presence-fallback reader finds nothing, and no credential file is opened
// (`agentDir` is a scratch directory, so `auth.json`/`models.json` do not exist).
// No network: pi's model runtime is created with `allowModelNetwork` off (the
// default of `createAgentSession`).
//
// Usage:  node tools/session-harness.mjs
// Exit:   0 when the five assertions below hold, 1 otherwise.

import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
	DefaultResourceLoader,
	SessionManager,
	SettingsManager,
	createAgentSession,
	createEventBus,
} from "@earendil-works/pi-coding-agent";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const ENTRY = join(REPO, "src/index.ts").replaceAll("\\", "/");

const WIDGET_KEY = "gentle-pi-orca-status:seam";
const APP = "gentle-shell";
const HOST_DONE = { app: APP, state: "done", message: "host" };

const out = [];
const failures = [];

function line(text = "") {
	out.push(text);
}

function pass(id, text) {
	line(`[${id}] PASS  ${text}`);
}

function fail(id, text, detail) {
	line(`[${id}] FAIL  ${text}`);
	if (detail !== undefined) line(`          ${detail}`);
	failures.push(`${id} ${text}`);
}

/** Deep equality for the small JSON-shaped status objects compared here. */
function same(a, b) {
	return JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
}

function sortKeys(value) {
	if (Array.isArray(value)) return value.map(sortKeys);
	if (value && typeof value === "object") {
		return Object.fromEntries(
			Object.keys(value)
				.sort()
				.map((key) => [key, sortKeys(value[key])]),
		);
	}
	return value;
}

function show(value) {
	return JSON.stringify(value);
}

/** A terminal that only records. This is the surface Orca would parse. */
function makeTerminal() {
	const calls = [];
	const terminal = {
		setProgramStatus(status) {
			calls.push(status);
		},
	};
	return { calls, terminal };
}

/**
 * A minimal `ExtensionUIContext` whose `setWidget` is the only method that does
 * anything: it records the key and invokes the factory the way the TUI would.
 */
function makeUI(runWidget) {
	const registered = [];
	const notes = [];
	return {
		registered,
		notes,
		ui: {
			select: async () => undefined,
			confirm: async () => false,
			input: async () => undefined,
			notify: (message) => notes.push(message),
			onTerminalInput: () => () => {},
			setStatus: () => {},
			setWorkingMessage: () => {},
			setWorkingVisible: () => {},
			setWorkingIndicator: () => {},
			setHiddenThinkingLabel: () => {},
			setFooter: () => {},
			setHeader: () => {},
			setTitle: () => {},
			custom: async () => undefined,
			pasteToEditor: () => {},
			setEditorText: () => {},
			getEditorText: () => "",
			editor: async () => undefined,
			addAutocompleteProvider: () => {},
			setEditorComponent: () => {},
			getEditorComponent: () => undefined,
			get theme() {
				return FAKE_THEME;
			},
			getAllThemes: () => [],
			getTheme: () => undefined,
			setTheme: () => ({ success: false, error: "session-harness: no theme host" }),
			getToolsExpanded: () => false,
			setToolsExpanded: () => {},
			setWidget(key, content) {
				registered.push({ key, kind: typeof content });
				if (typeof content !== "function") return;
				runWidget(key, content);
			},
		},
	};
}

/** The factory's second argument in the TUI is a real `Theme`; this one is a stub. */
const FAKE_THEME = { name: "session-harness", colors: {} };

/** One pi session over the given resource loader, bound to the given UI. */
async function openSession({ loader, settingsManager, uiContext, mode, errors }) {
	const sessionManager = SessionManager.inMemory(REPO);
	const created = await createAgentSession({
		cwd: REPO,
		agentDir: SCRATCH.agentDir,
		settingsManager,
		resourceLoader: loader,
		sessionManager,
	});
	await created.session.bindExtensions({
		uiContext,
		mode,
		onError: (error) => errors.push(error),
	});
	return created;
}

let SCRATCH;

function requireScratch() {
	if (!SCRATCH) throw new Error("scratch not initialised");
	return SCRATCH;
}

async function main() {
	const started = Date.now();
	SCRATCH = await requireScratchInit();

	// The extension only acts in a gentle-shell session, and a child agent must not
	// act at all. Both are production env values supplied by gentle-shell itself.
	process.env.PI_PROGRAM_STATUS_APP = APP;
	delete process.env.GENTLE_PI_AGENTS_CHILD;
	// Keep the real presence reader hermetic: it reads <home>/.gentle-shell/... and
	// <home>/.pi/... and finds nothing under the scratch home.
	process.env.HOME = SCRATCH.home;
	process.env.USERPROFILE = SCRATCH.home;

	line("== gentle-pi-orca-status :: real-bus session harness ==");
	line(`node            ${process.version}`);
	line(`pi-coding-agent ${await piVersion()} (${piEntry()})`);
	line(`entry           ${ENTRY}`);
	line(`scratch         ${SCRATCH.root}`);
	line(`PI_PROGRAM_STATUS_APP=${process.env.PI_PROGRAM_STATUS_APP}  HOME=${process.env.HOME}`);
	line();

	await phaseShippedEntry();
	line();
	await phaseWiring();

	line();
	line(`elapsed ${Date.now() - started} ms`);
	console.log(out.join("\n"));
	line();
	console.log(
		failures.length === 0
			? "RESULT: PASS (6/6) on both routes"
			: `RESULT: FAIL (${failures.length} failing) — see the FAIL lines above`,
	);
	if (failures.length > 0) {
		console.log("  NOTE: assertions 1-6 in phase 2 are the wiring proof; S1 gates the shipped entry point,");
		console.log("  which is the route `pi -e ./src/index.ts` and `pi.extensions` take.");
		for (const f of failures) console.log(`  - ${f}`);
	}
	return failures.length === 0 ? 0 : 1;
}

/**
 * Phase 1 — the route `pi` itself uses for `pi.extensions` / `-e <path>`: the
 * file is discovered by pi's resource loader and its `export default` is called
 * as the extension factory.
 */
async function phaseShippedEntry() {
	line("-- phase 1: shipped entry via DefaultResourceLoader(additionalExtensionPaths) --");
	const bus = createEventBus();
	const settingsManager = SettingsManager.inMemory();
	const loader = new DefaultResourceLoader({
		cwd: REPO,
		agentDir: SCRATCH.agentDir,
		settingsManager,
		eventBus: bus,
		additionalExtensionPaths: [ENTRY],
	});
	await loader.reload();

	const result = loader.getExtensions();
	line(`extensions loaded: ${result.extensions.length}`);
	for (const extension of result.extensions) {
		// pi's own registration bookkeeping, read to show *what* registered, if anything.
		const handlers = [...(extension.handlers ?? new Map())].map(([event, list]) => `${event}x${list.length}`);
		line(`  path  ${extension.path}  handlers: ${handlers.length > 0 ? handlers.join(",") : "(none)"}`);
	}
	for (const error of result.errors) line(`  ERROR ${error.path}: ${error.error}`);

	const terminalState = makeTerminal();
	const ui = makeUI((key, factory) => {
		const component = factory({ terminal: terminalState.terminal }, FAKE_THEME);
		ui.components.push({ key, component });
	});
	ui.components = [];
	const errors = [];
	const created = await openSession({ loader, settingsManager, uiContext: ui.ui, mode: "tui", errors });

	line(`session_start delivered, setWidget keys: ${show(ui.registered)}`);
	if (errors.length > 0) line(`extension errors: ${show(errors)}`);
	if (ui.registered.length === 0) {
		fail(
			"S1",
			"shipped entry registered no widget in a real session (assertion 1 fails on the route pi itself uses)",
			"pi's loader calls `export default` as the factory and discards its return value; src/index.ts exports the " +
				"option-taking wrapper, which returns a factory instead of registering handlers",
		);
	} else {
		line("SHIPPED ENTRY: wired (default export registered the widget).");
		line(`SHIPPED ENTRY keys: ${show(ui.registered)}`);
	}
	await dispose(created.session);
}

/**
 * Phase 2 — the wiring proof. Same real bus, same real binding, same shipped
 * factory code, but constructed here so the default-export question of phase 1
 * cannot mask the behaviour under test.
 */
async function phaseWiring() {
	line("-- phase 2: wiring proof via extensionFactories (inline factory) --");
	const mod = await import(pathToFileURL(ENTRY).href);
	const build = mod.createOrcaStatusExtension ?? (typeof mod.default === "function" ? mod.default : undefined);
	if (!build) {
		fail("2", "src/index.ts exports no factory builder", "cannot construct the factory");
		return;
	}
	// `createOrcaStatusExtension()` with no options is exactly production: env from
	// process.env, log to stderr, the real presence reader. This is the only
	// difference from phase 1 — the factory is constructed instead of exported raw.
	const factory = build();
	if (typeof factory !== "function") {
		fail("2", "createOrcaStatusExtension() did not return a factory", show(typeof factory));
		return;
	}
	line(`factory route: createOrcaStatusExtension() -> ExtensionFactory (arity ${factory.length})`);

	const bus = createEventBus();
	const settingsManager = SettingsManager.inMemory();
	const loader = new DefaultResourceLoader({
		cwd: REPO,
		agentDir: SCRATCH.agentDir,
		settingsManager,
		eventBus: bus,
		extensionFactories: [factory],
	});
	await loader.reload();
	const loaded = loader.getExtensions();
	for (const error of loaded.errors) line(`  ERROR ${error.path}: ${error.error}`);
	line(`extensions loaded: ${loaded.extensions.map((e) => e.path).join(", ") || "(none)"}`);

	const { calls, terminal } = makeTerminal();
	const ui = makeUI((key, widgetFactory) => {
		ui.components ??= [];
		ui.components.push({ key, component: widgetFactory({ terminal }, FAKE_THEME) });
	});
	const extensionErrors = [];
	const created = await openSession({ loader, settingsManager, uiContext: ui.ui, mode: "tui", errors: extensionErrors });

	// ---- [1] session_start + setWidget(key, factory) ----
	const keys = ui.registered.map((entry) => entry.key);
	if (keys.length === 1 && keys[0] === WIDGET_KEY && ui.registered[0].kind === "function") {
		pass("1", `session_start fired: setWidget("${WIDGET_KEY}", factory) through the real binding`);
	} else {
		fail("1", "session_start did not register the widget", `setWidget calls: ${show(ui.registered)}`);
	}
	if (extensionErrors.length > 0) line(`  extension error reports: ${show(extensionErrors)}`);

	/** The host's publish path: gentle-pi calls this, and so does any terminal writer. */
	function publish(status) {
		const before = calls.length;
		terminal.setProgramStatus({ ...status });
		return calls.slice(before);
	}

	// ---- [2] nothing pending: pass-through ----
	const idle = publish(HOST_DONE);
	if (idle.length === 1 && same(idle[0], HOST_DONE)) {
		pass("2", `terminal publish arrives unchanged: ${show(idle[0])}`);
	} else {
		fail("2", "idle publish was changed", `expected ${show(HOST_DONE)}, got ${show(idle)}`);
	}

	// ---- [3] real bus says busy: done -> working ----
	let emitError;
	try {
		bus.emit("herdr:busy", { active: true, label: "2 subagents running" });
	} catch (error) {
		emitError = error;
	}
	const busyExpected = { state: "working", message: "2 subagents", app: APP };
	const busy = publish(HOST_DONE);
	if (emitError) {
		fail("3", "the real bus threw on a valid payload", String(emitError));
	} else if (busy.length === 1 && same(busy[0], busyExpected)) {
		pass("3", `busy publish corrected through the real bus: ${show(busy[0])}`);
	} else {
		fail("3", "busy publish was not corrected", `expected ${show(busyExpected)}, got ${show(busy)}`);
	}

	// ---- [4] real bus drains: revert with nothing pending ----
	const revertExpected = { state: "done", message: "host", app: APP };	let revertError;
	try {
		bus.emit("herdr:busy", { active: false });
	} catch (error) {
		revertError = error;
	}
	// The revert is debounced by one macrotask (J2): gentle-pi relabels with a
	// false/true pair in one synchronous step, so the rule waits a tick before it
	// believes a drain. Let that tick pass.
	await new Promise((resolve) => setTimeout(resolve, 20));
	// The revert is published by the rule itself, so it must already be recorded.
	if (revertError) {
		fail("4", "the real bus threw while draining", String(revertError));
	} else if (calls.length >= 3 && same(calls[calls.length - 1], revertExpected)) {
		pass("4", `drained publish reverted by the extension: ${show(calls[calls.length - 1])}`);
	} else {
		fail("4", "no revert reached the terminal", `expected last call ${show(revertExpected)}, got ${show(calls.at(-1))}`);
	}

	// ---- [5] malformed payload on the real bus: no-op, no throw ----
	const beforeMalformed = calls.length;
	let malformedThrew;
	let malformedError;
	try {
		bus.emit("herdr:busy", { active: "true" });
	} catch (error) {
		malformedThrew = true;
		malformedError = error;
	}
	const afterMalformed = calls.slice();
	const stillIdle = publish(HOST_DONE);
	if (malformedThrew) {
		fail("5", "a malformed payload threw out of the real bus", String(malformedError));
	} else if (afterMalformed.length !== beforeMalformed) {
		fail("5", "a malformed payload published", `terminal calls: ${show(afterMalformed.slice(beforeMalformed))}`);
	} else if (extensionErrors.length > 0) {
		fail("5", "a malformed payload was reported as an extension error", show(extensionErrors));
	} else if (stillIdle.length === 1 && same(stillIdle[0], HOST_DONE)) {
		pass(
			"5",
			`{active:"true"} changed nothing and threw nothing; next publish unchanged: ${show(stillIdle[0])}`,
		);
	} else {
		fail("5", "state changed after a malformed payload", `got ${show(stillIdle)}`);
	}

	// ---- [6] a relabel must not turn the row terminal ----
	// gentle-pi emits {active:false} then {active:true,label} in one synchronous step
	// whenever the count changes. Reverting on the first half would publish `done`
	// into a pane that still has subagents running — the defect this package exists
	// to fix, and the one the first harness missed because it only drained once.
	bus.emit("herdr:busy", { active: true, label: "2 subagents running" });
	const relabelBaseline = publish(HOST_DONE);
	const beforeRelabel = calls.length;
	bus.emit("herdr:busy", { active: false });
	bus.emit("herdr:busy", { active: true, label: "3 subagents running" });
	await new Promise((resolve) => setTimeout(resolve, 20));
	const afterRelabel = calls.slice(beforeRelabel);
	if (relabelBaseline.length === 1 && relabelBaseline[0].state === "working" && afterRelabel.length === 0) {
		pass("6", `a relabel published nothing; the row stays non-terminal: ${show(calls.at(-1))}`);
	} else {
		fail("6", "a relabel changed the row", `during the relabel: ${show(afterRelabel)}; last ${show(calls.at(-1))}`);
	}

	await dispose(created.session);
}

async function dispose(session) {
	try {
		session.dispose?.();
	} catch {
		// a harness must not fail on teardown
	}
}

async function requireScratchInit() {
	const root = await mkdtemp(join(tmpdir(), "orca-session-harness-"));
	const agentDir = join(root, "agent-dir");
	const home = join(root, "home");
	await mkdir(agentDir, { recursive: true });
	await mkdir(home, { recursive: true });
	// Guard: only ever delete the directory this process created.
	const expectedPrefix = join(tmpdir(), "orca-session-harness-");
	if (!root.startsWith(expectedPrefix)) throw new Error(`refusing scratch root ${root}`);
	return { root, agentDir, home };
}

function piEntry() {
	try {
		return fileURLToPath(import.meta.resolve("@earendil-works/pi-coding-agent")).replaceAll("\\", "/");
	} catch {
		return "(unresolved)";
	}
}

async function piVersion() {
	const entry = piEntry();
	let dir = dirname(entry);
	// Walk up to the package root that owns dist/index.js.
	for (let depth = 0; depth < 6; depth += 1) {
		try {
			const parsed = JSON.parse(await readFile(join(dir, "package.json"), "utf8"));
			if (parsed.name === "@earendil-works/pi-coding-agent") return parsed.version;
		} catch {
			// keep walking
		}
		dir = dirname(dir);
	}
	return "(unknown)";
}

let exitCode = 1;
try {
	exitCode = await main();
} catch (error) {
	// A setup failure is a real result: report it, never pretend the assertions ran.
	console.log(out.join("\n"));
	console.error(`HARNESS ERROR: ${error?.stack ?? error}`);
	exitCode = 1;
} finally {
	if (SCRATCH?.root) {
		await rm(SCRATCH.root, { recursive: true, force: true }).catch(() => {});
	}
}
process.exit(exitCode);
