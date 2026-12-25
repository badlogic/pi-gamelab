// The game lab on a real test server (only `/v1*` imports, as a third party tests): a lab made by a parent comes with
// its Robot, its Robot rules, its own Robot tools (there also once the lab is closed), its coding tools off and its Speech service (the token the make form staged, in Secrets;
// one made without a token has none until it is set), and right after with its robot session, where no AGENTS.md
// files or session defaults from Pi reach; the game route serves a game's page in its sandbox (its CSP: an opaque
// origin, loads from the allowed hosts, nothing sent, framed by the page's origin) to who may play it, a hidden one
// only to the parent; the sample route answers the parent and the owner (synthesized once, then kept) and refuses the
// child. The speech service is a fake sts-server on loopback.
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	type Context,
	type Ctx,
	type KindName,
	type PiRoamPrincipal,
	type PersonId,
	type Reference,
	ThingsList,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingToolsKind } from "@earendil-works/pi-roam/v1/tools";
import { SessionDefaultsKind } from "@earendil-works/pi-roam/v1/sessions";
import { makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { owner, person, type TestServer, testServer } from "@earendil-works/pi-roam/v1/testing";
import {
	DEFAULT_SPEECH_URL,
	GAME_PATH,
	type GameId,
	Lab,
	type RobotId,
	LAB_ROBOT_TOOLS_OFF,
	LabToolsKind,
	RobotKind,
	RobotToolsKind,
	SAMPLE_PATH,
	SpeechAttempts,
	SpeechKind,
	SpeechToolsKind,
} from "../contract.ts";
import { GAMEPAD_KEYS } from "../gamepad.ts";
import { gameFrameHeaders } from "../server.ts";
import { LabStore } from "../store.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** The fake speech service: its voices, and each `/speak` counted. */
let speech: Server;
let speeches = 0;
let t: TestServer;
let parent: PiRoamPrincipal;
let child: PiRoamPrincipal;
let stranger: PiRoamPrincipal;
let lab: WorkspaceId;
let robot: RobotId;
let session: string;

before(async () => {
	speech = createServer((request, response) => {
		if (request.url === "/voices") {
			response.setHeader("Content-Type", "application/json");
			response.end(
				JSON.stringify({
					engines: [{ id: "supertonic", name: "Supertonic 3", voices: [{ id: "supertonic-F1", name: "Female 1" }], languages: [{ id: "de", name: "Deutsch" }] }],
					default: { engine: "supertonic", voice: "supertonic-F1" },
				}),
			);
			return;
		}
		if (request.url === "/speak" && request.headers.authorization === "Bearer sts-test-token") {
			speeches += 1;
			response.setHeader("Content-Type", "audio/wav");
			response.end(Buffer.from("RIFF-fake-wav"));
			return;
		}
		response.statusCode = 401;
		response.end();
	});
	await new Promise<void>((resolve) => speech.listen(0, "127.0.0.1", resolve));
	t = await testServer({ plugins: [ROOT] }, context);
	const pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	// Pi's file vault is seeded when its kind registers: secrets wait for it.
	await eventually(
		() => t.host.root(async (ctx) => (await ctx.get(OneThing, { kind: "pi.secrets.file" as KindName })).thing.value, context),
		(vault) => vault !== "",
	);
	parent = await person(t, { name: "Mario", in: [pi], role: "editor" }, context);
	// The make form's token: staged as the parent, the make's input holding only its handle.
	const { attempt } = await (await t.client(parent, context)).root(
		async (ctx) => (await ctx.get(SpeechAttempts, {})).stage({ token: "sts-test-token" }, ctx),
		context,
	);
	const port = (speech.address() as { port: number }).port;
	lab = await t.host.root(
		async (ctx) =>
			(
				await makeWorkspace(await ctx.get(Things, {}), Lab, {
					workspace: pi,
					name: "Leo's lab",
					input: { child: "Leo", age: 8, language: "de", speechUrl: `http://127.0.0.1:${port}`, speechAttempt: attempt },
					by: by(parent),
				}, ctx)
			).workspace,
		context,
	);
	child = await person(t, { name: "Leo", in: [lab], role: "participant" }, context);
	stranger = await person(t, { name: "Kim" }, context);
	const made = await eventually(() =>
		t.host.root(async (ctx) => (await (await ctx.get(LabStore, {})).robots.inWorkspace.page({ workspace: lab }, 1, ctx)).items[0], context),
		(row) => row !== undefined && row.session !== "",
	);
	robot = made!.robot;
	session = made!.session;
});

after(async () => {
	await t?.close(context);
	speech?.close();
});

/** Polls `read` until `done` holds (10 s at most). */
async function eventually<T>(read: () => Promise<T>, done: (value: T) => boolean): Promise<T> {
	const deadline = Date.now() + 10_000;
	for (;;) {
		const value = await read();
		if (done(value)) return value;
		if (Date.now() > deadline) throw new Error("eventually: never");
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
}

/** The things of `kind` at `workspace` as the server lists them: name, whether hidden, whether from above. */
function listed(workspace: string, kind: KindName) {
	return t.host.root(async (ctx) => {
		const things = await ctx.get(ThingsList, { workspace: workspace as WorkspaceId, kind, from: "" });
		const watch = await things.list.watch(ctx);
		const rows = watch.value.rows.map((row) => ({ name: row.name, hidden: row.hidden, above: row.from !== null }));
		await watch.stop();
		return rows;
	}, context);
}

/** A GET of `path` on the test server as `who` (none: no sign-in): its status, headers and body. */
async function get(path: string, who: PiRoamPrincipal | undefined) {
	const reply = await fetch(`http://127.0.0.1:${t.port}${path}`, {
		headers: who === undefined ? {} : { authorization: `Bearer ${t.token(who)}` },
	});
	return { status: reply.status, headers: reply.headers, body: await reply.text() };
}

/** Runs `fn` with the robot as `who` holds it. */
async function asHolder<T>(who: PiRoamPrincipal, fn: (ref: Reference<typeof RobotKind.contract>, ctx: Ctx) => Promise<T>) {
	const client = await t.client(who, context);
	return client.root(async (ctx) => fn(await ctx.get(RobotKind.contract, { workspace: lab, thing: robot }), ctx), context);
}

/** A person as the one who makes something. */
function by(who: PiRoamPrincipal) {
	return { kind: "person", person: (who as { person: PersonId }).person } as const;
}

describe("a lab", () => {
	it("is made with its robot, its rules, its coding tools off and its speech service, and its session after", async () => {
		assert.deepEqual(
			(await listed(lab, RobotKind.name)).map(({ name, above }) => ({ name, above })),
			[{ name: "Robot", above: false }],
		);
		assert.deepEqual(
			(await listed(lab, SpeechKind.name)).map(({ name, above }) => ({ name, above })),
			[{ name: "Speech service", above: false }],
		);
		const tools = (await listed(lab, CodingToolsKind.name)).filter(({ hidden }) => !hidden);
		assert.equal(tools.at(-1)?.above, false, "the lab's own coding tools apply there");
		assert.match(session, /./);
	});

	it("lets no AGENTS.md files or session defaults from above reach its session", async () => {
		for (const kind of ["pi.prompt.agents-files" as KindName, SessionDefaultsKind.name]) {
			const atLab = await listed(lab, kind);
			assert.ok(atLab.some(({ above, hidden }) => above && hidden), `${kind}: Pi's is hidden at the lab`);
			assert.deepEqual(
				atLab.filter(({ hidden }) => !hidden),
				[],
				`${kind}: none applies at the lab`,
			);
			assert.deepEqual(
				(await listed(session, kind)).filter(({ hidden }) => !hidden),
				[],
				`${kind}: none reaches the robot's session`,
			);
		}
	});

	it("has robot tools of its own, for the games alone: its session has them also while the lab is closed", async () => {
		const own = await t.host.root(async (ctx) => {
			const things = await ctx.get(ThingsList, { workspace: lab, kind: RobotToolsKind.name, from: "here" });
			const watch = await things.list.watch(ctx);
			await watch.stop();
			return watch.value.rows[0]!;
		}, context);
		assert.equal(own.fixed, true);
		const off = await t.host.root(async (ctx) => {
			const set = await ctx.get(RobotToolsKind.contract, { workspace: lab, thing: own.thing as never });
			const watch = await set.disabled!.watch(ctx);
			await watch.stop();
			return watch.value;
		}, context);
		assert.deepEqual([...off].sort(), [...LAB_ROBOT_TOOLS_OFF].sort());
		const close = (shown: boolean) =>
			t.host.root(async (ctx) => {
				await (await ctx.get(Workspace, { workspace: lab })).setShowsThings!({ shown }, ctx);
			}, context);
		const shownIn = async (kind: KindName) => (await listed(session, kind)).filter(({ hidden }) => !hidden).length;
		await close(false);
		try {
			assert.equal(await shownIn(RobotToolsKind.name), 1, "the lab's own");
			assert.equal(await shownIn(LabToolsKind.name), 0);
			assert.equal(await shownIn(SpeechToolsKind.name), 0);
		} finally {
			await close(true);
		}
	});

	it("gives the child Play, not Make games or Configure; the parent Configure", async () => {
		const childTicks = await asHolder(child, async (ref) => [...ref.granted].filter((name) => ["play", "build", "configure"].includes(name)));
		assert.deepEqual(childTicks.sort(), ["play"]);
		const parentTicks = await asHolder(parent, async (ref) => [...ref.granted].filter((name) => ["play", "build", "configure"].includes(name)));
		assert.deepEqual(parentTicks.sort(), ["build", "configure", "play"]);
	});
});

describe("a lab's speech service", () => {
	/** The lab's speech service as `who` holds it. */
	const held = async (at: WorkspaceId, who: PiRoamPrincipal) => {
		const thing = await t.host.root(
			async (ctx) => (await (await ctx.get(LabStore, {})).speeches.inWorkspace.page({ workspace: at }, 1, ctx)).items[0]!.speech,
			context,
		);
		return { client: await t.client(who, context), thing };
	};

	it("holds the token the make form staged, in Secrets, never in its row", async () => {
		const { client, thing } = await held(lab, parent);
		const tokenSet = await client.root(async (ctx) => {
			const ref = await ctx.get(SpeechKind.contract, { workspace: lab, thing: thing as never });
			const watched = await ref.tokenSet!.watch(ctx);
			await watched.stop();
			return watched.value;
		}, context);
		assert.equal(tokenSet, true);
		const row = await t.host.root(
			async (ctx) => (await (await ctx.get(LabStore, {})).speeches.one.page({ speech: thing }, 1, ctx)).items[0]!,
			context,
		);
		assert.notEqual(row.token, "sts-test-token", "the row holds the secret's handle");
	});

	it("is made without a token when none is given; its maker sets one, the child may not", async () => {
		const other = await t.host.root(
			async (ctx) =>
				(
					await makeWorkspace(await ctx.get(Things, {}), Lab, {
						workspace: (await (await ctx.get(Things, {})).pi({}, ctx)) as WorkspaceId,
						name: "Mia's lab",
						input: { child: "Mia" },
						by: by(parent),
					}, ctx)
				).workspace,
			context,
		);
		const { client, thing } = await held(other, parent);
		const state = () =>
			client.root(async (ctx) => {
				const ref = await ctx.get(SpeechKind.contract, { workspace: other, thing: thing as never });
				const url = await ref.url!.watch(ctx);
				const tokenSet = await ref.tokenSet!.watch(ctx);
				await Promise.all([url.stop(), tokenSet.stop()]);
				return { url: url.value, tokenSet: tokenSet.value };
			}, context);
		assert.deepEqual(await state(), { url: DEFAULT_SPEECH_URL, tokenSet: false });
		await client.root(async (ctx) => {
			const ref = await ctx.get(SpeechKind.contract, { workspace: other, thing: thing as never });
			await ref.setToken!({ token: "later" }, ctx);
		}, context);
		assert.deepEqual(await state(), { url: DEFAULT_SPEECH_URL, tokenSet: true });
		const kid = await person(t, { name: "Mia", in: [other], role: "participant" }, context);
		const kidTicks = await (await t.client(kid, context)).root(
			async (ctx) => [...(await ctx.get(SpeechKind.contract, { workspace: other, thing: thing as never })).granted],
			context,
		);
		assert.ok(!kidTicks.includes("manage"), "the child doesn't manage it");
	});
});

describe("the game route", () => {
	let shown: GameId;
	let hidden: GameId;
	before(async () => {
		[shown, hidden] = await asHolder(parent, async (ref, ctx) => {
			const page = "<!doctype html><html><head><title>t</title></head><body><script>1</script></body></html>";
			const one = (await ref.saveGame!({ title: "Ball", emoji: "⚽", html: page }, ctx)).game;
			const two = (await ref.saveGame!({ title: "Secret", emoji: "🔒", html: page }, ctx)).game;
			await ref.hideGame!({ game: two, hidden: true }, ctx);
			return [one, two];
		});
	});

	it("serves a game to the child in its sandbox: loads from the allowed hosts, sends nothing, framed by the page", async () => {
		const answer = await get(`${GAME_PATH}/${lab}/${robot}/${shown}`, child);
		assert.equal(answer.status, 200);
		const csp = answer.headers.get("content-security-policy") ?? "";
		assert.match(csp, /^sandbox allow-scripts allow-pointer-lock;/);
		assert.doesNotMatch(csp, /allow-same-origin/);
		assert.match(csp, /connect-src 'none'/);
		assert.match(csp, /script-src [^;]*https:\/\/cdn\.jsdelivr\.net/);
		assert.match(csp, new RegExp(`frame-ancestors http://127\\.0\\.0\\.1:${t.port}`));
		assert.match(csp, /form-action 'none'/);
		// The relay comes first in the head: the game's errors reach the app.
		assert.match(answer.body, /<head><script>\(\(\) => \{/);
		assert.ok(answer.body.includes(GAMEPAD_KEYS), "a controller's keys reach the game");
	});

	it("lets the shell around the page frame a game too, and only the page where there is none", () => {
		const framed = gameFrameHeaders([], "https://pi.example", "https://shell.example");
		assert.match(framed["Content-Security-Policy"] ?? "", /frame-ancestors https:\/\/pi\.example https:\/\/shell\.example$/);
		assert.equal(framed["X-Frame-Options"], undefined, "it names no origin, so it would refuse the shell");
		const alone = gameFrameHeaders([], "https://pi.example", undefined);
		assert.match(alone["Content-Security-Policy"] ?? "", /frame-ancestors https:\/\/pi\.example$/);
		assert.equal(alone["X-Frame-Options"], "SAMEORIGIN");
	});

	it("shows the latest pick: one made while an earlier pick still checks its game wins", async () => {
		// The game's pick checks the game and clears its errors before it shows; the robot's (null) shows at once, so
		// without the order kept the game's pick, asked first, would show last.
		await asHolder(child, async (ref, ctx) => {
			await Promise.all([ref.show!({ game: shown }, ctx), ref.show!({ game: null }, ctx)]);
		});
		const row = await t.host.root(
			async (ctx) => (await (await ctx.get(LabStore, {})).robots.one.page({ robot }, 1, ctx)).items[0],
			context,
		);
		assert.equal(row?.showing, "");
	});

	it("keeps a hidden game from the child, not from the parent, and every game from a stranger", async () => {
		assert.equal((await get(`${GAME_PATH}/${lab}/${robot}/${hidden}`, child)).status, 404);
		assert.equal((await get(`${GAME_PATH}/${lab}/${robot}/${hidden}`, parent)).status, 200);
		assert.equal((await get(`${GAME_PATH}/${lab}/${robot}/${shown}`, stranger)).status, 403);
		assert.equal((await get(`${GAME_PATH}/${lab}/${robot}/${shown}`, undefined)).status, 401);
	});
});

describe("the sample route", () => {
	const query = "?engine=supertonic&voice=supertonic-F1&speed=1&language=de";

	it("answers the parent through the robot, synthesizing a sample once and keeping it", async () => {
		const before = speeches;
		const first = await get(`${SAMPLE_PATH}/${lab}/robot/${robot}${query}`, parent);
		assert.equal(first.status, 200);
		assert.equal(first.headers.get("content-type"), "audio/wav");
		assert.equal(first.body, "RIFF-fake-wav");
		assert.equal((await get(`${SAMPLE_PATH}/${lab}/robot/${robot}${query}`, parent)).status, 200);
		assert.equal(speeches - before, 1, "the second is the kept one");
	});

	it("refuses the child and a stranger, and a bad voice", async () => {
		assert.equal((await get(`${SAMPLE_PATH}/${lab}/robot/${robot}${query}`, child)).status, 403);
		assert.equal((await get(`${SAMPLE_PATH}/${lab}/robot/${robot}${query}`, stranger)).status, 403);
		assert.equal((await get(`${SAMPLE_PATH}/${lab}/robot/${robot}?engine=x y&voice=v&speed=1`, parent)).status, 400);
	});
});
