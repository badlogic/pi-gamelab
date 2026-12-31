// The game lab on a real test server (only `/v1*` imports and the voice plugin's contract, as a third party tests), the
// Voice mode plugin's stand-in beside it (`fake-voice/`): a lab made by a parent comes with its Robot, its Robot rules,
// its own Robot tools (there also once the lab is closed) and its coding tools off; right after it has a Speech service
// of its own, whose room the child's voice is bridged to, and its robot session, where no AGENTS.md files or session defaults from
// Pi reach; the game route serves a game's page in its sandbox (its CSP: an opaque origin, loads from the allowed
// hosts, nothing sent, framed by the page's origin) to who may play it, a hidden one only to the parent.
import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, describe, it } from "node:test";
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
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { person, type TestServer, testServer } from "@earendil-works/pi-roam/v1/testing";
import {
	GAME_PATH,
	type GameId,
	Lab,
	type RobotId,
	LAB_ROBOT_TOOLS_OFF,
	LabToolsKind,
	RobotKind,
	RobotToolsKind,
} from "../contract.ts";
import { WebSocketServer } from "ws";
import { GAMEPAD_KEYS } from "../gamepad.ts";
import { gameFrameHeaders } from "../server.ts";
import { LabStore } from "../store.ts";
import { fakeVoice } from "./fake-voice.ts";
import { LAB, VOICE } from "./plugin-copy.ts";

/** The Voice mode plugin's Speech service kind. */
const SPEECH = "badlogic.voice.speech" as KindName;

let t: TestServer;
let parent: PiRoamPrincipal;
let child: PiRoamPrincipal;
let stranger: PiRoamPrincipal;
let lab: WorkspaceId;
let robot: RobotId;
let session: string;
let pi: WorkspaceId;

before(async () => {
	t = await testServer({ plugins: [LAB, VOICE] }, context);
	pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	// Pi's file vault is seeded when its kind registers: secrets wait for it.
	await eventually(
		() => t.host.root(async (ctx) => (await ctx.get(OneThing, { kind: "pi.secrets.file" as KindName })).thing.value, context),
		(vault) => vault !== "",
	);
	parent = await person(t, { name: "Mario", in: [pi], role: "editor" }, context);
	lab = await t.host.root(
		async (ctx) =>
			(
				await makeWorkspace(await ctx.get(Things, {}), Lab, {
					workspace: pi,
					name: "Leo's lab",
					input: { child: "Leo", age: 8, language: "de" },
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

/** Runs `fn` with the robot as `who` holds it from a browser signed in for real: a socket's address needs its sign-in. */
async function signedInRobot<T>(who: PiRoamPrincipal, fn: (ref: Reference<typeof RobotKind.contract>, ctx: Ctx) => Promise<T>) {
	const { person: id, name } = who as { person: PersonId; name: string };
	const { signIn } = await t.host.root(
		async (ctx) =>
			(await ctx.get(SignIns, {})).issue({ person: id, name, provider: "test", subject: id, label: "test", kind: "browser" }, ctx),
		context,
	);
	return t.host.root(
		async (ctx) => fn(await ctx.get(RobotKind.contract, { workspace: lab, thing: robot }), ctx),
		context,
		{ principal: { kind: "person", person: id, name, signIn } as PiRoamPrincipal },
	);
}

/** A person as the one who makes something. */
function by(who: PiRoamPrincipal) {
	return { kind: "person", person: (who as { person: PersonId }).person } as const;
}

describe("a lab", () => {
	it("is made with its robot, its rules and its coding tools off, and has its session after", async () => {
		assert.deepEqual(
			(await listed(lab, RobotKind.name)).map(({ name, above }) => ({ name, above })),
			[{ name: "Robot", above: false }],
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

describe("a lab's speech", () => {
	/** The Speech services living in `workspace` itself. */
	const own = async (workspace: WorkspaceId) => (await listed(workspace, SPEECH)).filter((row) => !row.above);
	const state = async (who: PiRoamPrincipal) => (await asHolder(who, (ref, ctx) => ref.voiceState!({}, ctx))).state;
	/** The child's voice room: its socket, and how it closes. */
	const room = async () => {
		const { url } = await signedInRobot(child, (ref, ctx) => ref.voiceUrl!({}, ctx));
		const socket = new WebSocket(`ws://127.0.0.1:${t.port}${url}`);
		const closed = new Promise<CloseEvent>((resolve) => socket.addEventListener("close", resolve, { once: true }));
		return { socket, closed };
	};

	it("is a Speech service of the lab's own, given as it is made, for the child's language, by who made it", async () => {
		await eventually(() => own(lab), (rows) => rows.length === 1);
		assert.deepEqual(
			fakeVoice.given.filter(({ workspace }) => workspace === lab),
			[{ workspace: lab, language: "de", by: "person" }],
		);
	});

	it("stands without one where giving it fails, its robot's session made all the same", async () => {
		fakeVoice.refuses = true;
		try {
			const made = await t.host.root(
				async (ctx) =>
					(await makeWorkspace(await ctx.get(Things, {}), Lab, { workspace: pi, name: "Refused", input: { child: "Mia" }, by: by(parent) }, ctx))
						.workspace,
				context,
			);
			await eventually(async () => fakeVoice.given.some(({ workspace }) => workspace === made), (asked) => asked);
			const robotOf = () =>
				t.host.root(async (ctx) => (await (await ctx.get(LabStore, {})).robots.inWorkspace.page({ workspace: made }, 1, ctx)).items[0], context);
			assert.notEqual((await robotOf())?.session, "");
			assert.deepEqual(await own(made), []);
		} finally {
			fakeVoice.refuses = false;
		}
	});

	it("bridges the child's room to the lab's own service, in the lab's language, and lets no voice be named", async () => {
		const heard: string[] = [];
		const server = new WebSocketServer({ port: 0, host: "127.0.0.1" });
		server.on("connection", (socket) => {
			socket.send(JSON.stringify({ type: "welcome" }));
			socket.on("message", (data, binary) => heard.push(binary ? `sound ${(data as Buffer).length}` : data.toString()));
		});
		await once(server, "listening");
		fakeVoice.url = `ws://127.0.0.1:${(server.address() as { port: number }).port}`;
		try {
			const mine = await t.host.root(async (ctx) => {
				const watch = await (await ctx.get(ThingsList, { workspace: lab, kind: SPEECH, from: "" })).list.watch(ctx);
				await watch.stop();
				return watch.value.rows.find((row) => row.from === null)!.thing;
			}, context);
			const { socket, closed } = await room();
			await new Promise((resolve) => socket.addEventListener("message", resolve, { once: true }));
			socket.send(JSON.stringify({ type: "config", voice: "another" }));
			socket.send(new Uint8Array(640));
			socket.send(JSON.stringify({ type: "reset" }));
			await eventually(async () => heard.length, (count) => count >= 2);
			assert.deepEqual(heard, ["sound 640", '{"type":"reset"}']);
			const { person: id } = child as { person: PersonId };
			assert.deepEqual(fakeVoice.rooms.at(-1), {
				speech: mine,
				room: `p2-gamelab-${robot}`,
				person: { id, name: "Leo", language: "de" },
			});
			socket.close();
			await closed;
		} finally {
			server.close();
		}
	});

	it("tells the child's screen whether the robot has a voice, and closes the room while it has none", async () => {
		assert.equal(await state(child), "ready");
		for (const [speech, voice] of [
			["downloading", "going"],
			["starting", "going"],
			["unasked", "unset"],
			["failed", "unset"],
		] as const) {
			fakeVoice.state = speech;
			assert.equal(await state(child), voice, speech);
		}
		const { closed } = await room();
		assert.equal((await closed).code, 1013);
		fakeVoice.state = "ready";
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

