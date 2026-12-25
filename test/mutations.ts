// The game lab's mutation check (pi's testing.md rule 12, for a plugin outside pi's tree): each mutation undoes one
// rule in a copy of this plugin beside it (`.gamelab-mutant`, so it resolves the same packages), runs the test files
// that pin it, and must make one fail printing `fails`; the copy goes after each. Run it from a copy of the plugin
// that has pi's packages above it (`/tmp/rework/game-lab/tc/src`), through heavy.sh:
//   node --conditions=source test/mutations.ts [--rule=<rule>]...
// One line per mutation (`caught`, `SURVIVED`, `ELSEWHERE`); exit 0 when every one is caught.

import { spawn } from "node:child_process";
import { cp, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

type Mutation = {
	readonly rule: string;
	readonly file: string;
	readonly find: string;
	readonly replace: string;
	readonly tests: readonly string[];
	readonly fails: string;
};

const SERVER_TEST = "test/server.test.ts";

const MUTATIONS: readonly Mutation[] = [
	{
		rule: "a game sends nothing",
		file: "server.ts",
		find: `"connect-src 'none'",`,
		replace: `"connect-src *",`,
		tests: [SERVER_TEST],
		fails: "✖ serves a game to the child in its sandbox",
	},
	{
		rule: "a game's origin is opaque",
		file: "server.ts",
		find: `"sandbox allow-scripts allow-pointer-lock",`,
		replace: `"sandbox allow-scripts allow-same-origin allow-pointer-lock",`,
		tests: [SERVER_TEST],
		fails: "✖ serves a game to the child in its sandbox",
	},
	{
		rule: "a hidden game stays from the child",
		file: "server.ts",
		find: `if (page === null || (page.hidden && withTicks(ref, "configure") === undefined))`,
		replace: "if (page === null)",
		tests: [SERVER_TEST],
		fails: "✖ keeps a hidden game from the child",
	},
	{
		rule: "samples only for Configure",
		file: "sample.ts",
		find: `withTicks(ref, "configure") === undefined ? undefined`,
		replace: `withTicks(ref, "play") === undefined ? undefined`,
		tests: [SERVER_TEST],
		fails: "✖ refuses the child and a stranger",
	},
	{
		rule: "samples are kept",
		file: "sample.ts",
		find: "\t\tkept.set(key, audio);\n\t\tfor",
		replace: "\t\tfor",
		tests: [SERVER_TEST],
		fails: "✖ answers the parent through the robot",
	},
	{
		rule: "no AGENTS.md files reach the robot",
		file: "server.ts",
		find: "\t\t\tawait hideFromAbove(workspace, AGENTS_FILES, ctx);\n",
		replace: "",
		tests: [SERVER_TEST],
		fails: "✖ lets no AGENTS.md files or session defaults",
	},
	{
		rule: "a lab's robot has its own tools, also once the lab is closed",
		file: "server.ts",
		find: `				{ kind: RobotToolsKind, name: "Robot tools", input: { disabled: [...LAB_ROBOT_TOOLS_OFF] }, fixed: true },
`,
		replace: "",
		tests: [SERVER_TEST],
		fails: "✖ has robot tools of its own",
	},
	{
		rule: "a robot without the tools promises no games",
		file: "worker.ts",
		find: "if (!makes && !changes)",
		replace: "if (has.length < 0)",
		tests: ["test/worker.test.ts"],
		fails: "✖ makes games where only a lab's own robot tools are",
	},
	{
		rule: "the child doesn't make games",
		file: "contract.ts",
		find: "atLeast: { people: editor, agents: participant },",
		replace: "atLeast: { people: participant, agents: participant },",
		tests: [SERVER_TEST],
		fails: "✖ gives the child Play",
	},
	{
		rule: "an edit needs its text in the game",
		file: "store.ts",
		find: "if (at < 0) throw refused",
		replace: "if (at < -1) throw refused",
		tests: ["test/worker.test.ts"],
		fails: "✖ makes, opens, edits, reads, lists and closes a game",
	},
	{
		rule: "an open game follows its revision",
		file: "game-frame.tsx",
		find: "}, [player, game, revision]);",
		replace: "}, [player, game]);",
		tests: ["test/page.test.ts"],
		fails: "✖ loads an open game again when the robot changes it",
	},
	{
		rule: "a token the server refuses to stage is the make form's line, never a form waiting for good (ERNDL-1789)",
		file: "speech-parts.tsx",
		find: 'if (staging.kind === "failed") return { kind: "missing", line: staging.error };',
		replace: 'if (staging.kind === "failed") return { kind: "waiting" };',
		tests: ["test/lab-make.test.tsx"],
		fails: "the refusal is the form's line",
	},
	{
		rule: "a refused game address shows its words in the frame's place (ERNDL-1789)",
		file: "game-frame.tsx",
		find: 'if (page.kind === "failed") return <ErrorLine text={page.error} />;',
		replace: 'if (page.kind === "failed") return null;',
		tests: ["test/game-frame.test.tsx"],
		fails: "a refused game's words in the frame",
	},
	{
		rule: "a game picked while the last pick is out goes too (overlap, never busy) (ERNDL-1789)",
		file: "kid-view.tsx",
		find: "const { overlap } = useAction(play);\n\tconst show",
		replace: "const { run: overlap } = useAction(play);\n\tconst show",
		tests: ["test/kid-view.test.tsx"],
		fails: "the second pick went while the first was out",
	},
	{
		rule: "a staging's answer shows only for the request asked now, not an earlier one of the same token (ERNDL-1789)",
		file: "speech-parts.tsx",
		find: "return request !== undefined && staged?.request === request ? staged.staging : WAITING;",
		replace:
			"return request !== undefined && staged !== undefined && (staged.request as typeof request).token === request.token ? staged.staging : WAITING;",
		tests: ["test/lab-make.test.tsx"],
		fails: "the earlier answer for x never shows",
	},
	{
		rule: "the robot shows the latest pick asked, not the last one to finish checking its game (ERNDL-1789)",
		file: "server.ts",
		find: "if (asked === shows) await store.setShowing",
		replace: "await store.setShowing",
		tests: ["test/server.test.ts"],
		fails: "shows the latest pick",
	},
	{
		rule: "a game's frame keeps the robot held while its address or a report is out (ERNDL-1789)",
		file: "game-frame.tsx",
		find: "const action = useAction(player);",
		replace: "const action = useAction();",
		tests: ["test/game-frame.test.tsx"],
		fails: "the robot held while its address is out",
	},
	{
		rule: "the voice keeps the robot held while its room's address is out (ERNDL-1789)",
		file: "kid-view.tsx",
		find: "const { overlap: room } = useAction(play);",
		replace: "const { overlap: room } = useAction();",
		tests: ["test/kid-view.test.tsx"],
		fails: "the robot held while its room's address is out",
	},
];

const HERE = fileURLToPath(new URL("../", import.meta.url));
const COPY = join(dirname(HERE.replace(/\/$/, "")), ".gamelab-mutant");

/** Runs node's test runner on `tests` in `dir`: its exit code and output. */
function run(dir: string, tests: readonly string[]): Promise<{ code: number; output: string }> {
	return new Promise((resolve) => {
		const child = spawn(
			process.execPath,
			[
				"--conditions=source",
				"--disable-warning=ExperimentalWarning",
				// Page stand-in tests (`*.test.tsx`) load the stand-ins' register first.
				...(tests.some((test) => test.endsWith(".tsx")) ? ["--import", "@earendil-works/pi-roam/v1/testing/page"] : []),
				"--test",
				"--test-timeout=120000",
				"--test-force-exit",
				...tests,
			],
			{ cwd: dir, stdio: ["ignore", "pipe", "pipe"] },
		);
		let output = "";
		child.stdout.on("data", (chunk) => (output += chunk));
		child.stderr.on("data", (chunk) => (output += chunk));
		child.on("close", (code) => resolve({ code: code ?? 1, output }));
	});
}

const named = process.argv.filter((arg) => arg.startsWith("--rule=")).map((arg) => arg.slice("--rule=".length));
const chosen = named.length === 0 ? MUTATIONS : MUTATIONS.filter((mutation) => named.includes(mutation.rule));
let survived = 0;
for (const mutation of chosen) {
	await rm(COPY, { recursive: true, force: true });
	await cp(HERE, COPY, { recursive: true });
	const path = join(COPY, mutation.file);
	const text = await readFile(path, "utf8");
	const at = text.indexOf(mutation.find);
	if (at < 0 || text.indexOf(mutation.find, at + 1) >= 0) throw new Error(`${mutation.rule}: find must match once`);
	await writeFile(path, text.slice(0, at) + mutation.replace + text.slice(at + mutation.find.length));
	const { code, output } = await run(COPY, mutation.tests);
	const verdict = code === 0 ? "SURVIVED" : output.includes(mutation.fails) ? "caught" : "ELSEWHERE";
	if (verdict !== "caught") survived += 1;
	console.log(`${verdict}  ${mutation.rule}`);
}
await rm(COPY, { recursive: true, force: true });
console.log(`${chosen.length - survived} of ${chosen.length} mutations caught`);
process.exitCode = survived === 0 ? 0 : 1;
