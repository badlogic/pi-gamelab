// The lab and the Voice mode plugin's stand-in (`fake-voice/`) as a Pi has them: each in a folder of its own, without the Pi Roam their development
// installs (a build takes no file of a plugin's own `node_modules` that its package.json doesn't name). The copies are
// made once per process, in the user's cache, and removed as it ends.
import { cpSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { FAKE_VOICE } from "./fake-voice.ts";

const HERE = fileURLToPath(new URL("../", import.meta.url));

const parent = join(homedir(), ".cache", "gamelab-test");
mkdirSync(parent, { recursive: true });
const at = mkdtempSync(join(parent, "plugins-"));
process.on("exit", () => rmSync(at, { recursive: true, force: true }));

/** Copies plugin folder `from` as `name`, but its `node_modules`, tests and repository. */
function copy(from: string, name: string): string {
	const to = join(at, name);
	cpSync(from, to, {
		recursive: true,
		filter: (path) => !["node_modules", ".git", "test"].includes(basename(path)) || relative(from, path) === "",
	});
	return to;
}

/** The Voice mode plugin's stand-in. */
export const VOICE = copy(FAKE_VOICE, "voice");

/** The lab. */
export const LAB = copy(HERE, "gamelab");
