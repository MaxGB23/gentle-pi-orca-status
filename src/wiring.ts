// T5 / S6 and S8: the two bus subscriptions.
//
// A bus handler runs on somebody else's turn path, so every handler here is
// wrapped: it may not throw into the emitter, it may not report a change it did
// not make, and removing it must leave nothing behind.
import { applyHerdrBusy, applyJobsSnapshot, type RollupState } from "./rollup.ts";

/** Subscribe to these, never to a channel name of our own invention. */
export const HERDR_BUSY_CHANNEL = "herdr:busy";
export const JOBS_CHANNEL = "gentle-ai:jobs-sidebar";

/** The part of pi's `EventBus` this module uses. */
export interface BusLike {
	on(channel: string, handler: (data: unknown) => void): () => void;
}

export interface BusySourcesOptions {
	/** pi's event bus. */
	events: BusLike;
	/** Read the rollup as it stands now. */
	rollup: () => RollupState;
	/** Called with the new state only when a payload actually changed it. */
	apply: (next: RollupState) => void;
}

/**
 * Subscribe both event sources, returning one detach for both.
 *
 * The change test is reference equality: the reducers return their input
 * untouched when a payload changes nothing, so a duplicate or malformed event
 * never wakes the reconciler.
 */
export function subscribeBusySources(options: BusySourcesOptions): () => void {
	const handlerFor = (reduce: (state: RollupState, payload: unknown) => RollupState) => {
		return (payload: unknown): void => {
			try {
				const before = options.rollup();
				const after = reduce(before, payload);
				if (after === before) return;
				options.apply(after);
			} catch {
				// S8: fail open. Our bug must never surface inside somebody else's emit.
			}
		};
	};

	const detach = [
		options.events.on(HERDR_BUSY_CHANNEL, handlerFor(applyHerdrBusy)),
		options.events.on(JOBS_CHANNEL, handlerFor(applyJobsSnapshot)),
	];

	let detached = false;
	return () => {
		if (detached) return;
		detached = true;
		for (const off of detach) {
			try {
				off();
			} catch {
				// S8: a failing unsubscribe is not worth an exception at shutdown.
			}
		}
	};
}
