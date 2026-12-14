import type { ExtensionAPI, ExtensionFactory } from "@earendil-works/pi-coding-agent";

/**
 * Extension entry point, declared in `package.json` under `pi.extensions`.
 *
 * T1 ships the skeleton only: this factory registers nothing, takes no input and
 * publishes no status. T2 adds the identity-preserving `setProgramStatus` wrapper
 * here (S5), which is the seam every later rule goes through.
 */
const extension: ExtensionFactory = (_pi: ExtensionAPI): void => {};

export default extension;
