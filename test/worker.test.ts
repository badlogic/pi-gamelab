// The game lab's tools and the robot's prompt with an agent on a faux model (`testHarness`, only `/v1*` imports): a
// setup agent (Admin at Pi) makes a lab with its robot's settings and its speech service's address and token, then
// reads and changes them, the token kept in Secrets; a robot in the agent's session (as a lab's comes down to its
// session), the prompt section that makes the main agent the child's robot handing the games' work to a builder
// subagent (and tells the builder how to make them), and a script that makes a game, opens it on the child's screen,
// edits it exactly once, reads it, lists it, and closes it; an edit whose text isn't in the page is refused with what
// to do.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type KindName, type PersonId, sessionOf } from "@earendil-works/pi-roam/v1";
import { makeThing, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { Secrets } from "@earendil-works/pi-roam/v1/server/secrets";
import {
	owner,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { DEFAULT_SOURCES, RobotKind } from "../contract.ts";
import { LabStore } from "../store.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let t: TestServer;
let h: TestHarness;
beforeEach(async () => {
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	h = await testHarness(t, { plugins: [ROOT] }, context);
});
afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
	}
});

/** A robot in the agent's session, made as the machine's owner; held by the agent once it is. */
async function robotHere(): Promise<string> {
	const me = await owner(t, context);
	const { thing } = await t.host.root(
		async (ctx) =>
			makeThing(
				await ctx.get(Things, {}),
				RobotKind,
				{
					workspace: h.workspace,
					name: "Robot",
					input: { robot: "Robo", child: "Leo", age: 8, language: "de", voice: null, sources: [...DEFAULT_SOURCES], model: null },
					by: { kind: "person", person: (me as { person: PersonId }).person },
				},
				ctx,
			),
		context,
	);
	await h.held(thing, () => true, context);
	return thing;
}

/** The JSON a code-mode script answered (its result's text after the tool's line). */
function answer(index: number): Record<string, unknown> {
	const text = h.results()[index]!.text;
	return JSON.parse(text.slice(text.indexOf("{")));
}

it("tells the agent it is the child's robot, in the lab's language, and which hosts a game may load from", async () => {
	const robot = await robotHere();
	h.respond([fauxAssistantMessage([fauxText("Hallo!")])]);
	await h.ask("Hallo", context);
	const section = h.sections().get("gamelab_robot") ?? "";
	assert.match(section, /You are Robo, a friendly robot/);
	assert.match(section, /Leo, 8 years old/);
	assert.match(section, /Always answer in German/);
	assert.match(section, new RegExp(`robot = ${robot}`));
	assert.match(section, /cdn\.jsdelivr\.net, unpkg\.com, cdnjs\.cloudflare\.com/);
	// The checklist every game meets: a canvas that follows the frame's size after the start too, touch first, sound on a tap.
	assert.match(section, /follows its size always: on every resize and orientation change, not only at start/);
	assert.match(section, /devicePixelRatio/);
	assert.match(section, /Touch first: big targets, nothing that needs hover/);
	assert.match(section, /started on the first tap/);
	// Two play together: the robot hands it on as such, and the builder gives each controller a player.
	assert.match(section, /When Leo wants to play with someone/);
	assert.match(section, /Each controller is one player, known by its pad\.index/);
	// The robot stays ready to talk: it says what will happen and hands the work to a builder subagent, never waiting;
	// a barge-in ends its turn, never the builder's work.
	assert.match(section, /You never make or change a game yourself: a builder does, while you keep talking/);
	assert.match(section, /Say in one short sentence what will happen/);
	assert.match(section, /pi__subagents__tools__spawn\(\{ name: "builder", context: "fresh",\s+tools: \["demo__gamelab__robot"\]/);
	assert.match(section, /Never wait\s+for a builder/);
	assert.match(section, /new words from Leo end your turn, never the builder's work/);
	// The child hears of no builder: the robot speaks of the work as its own.
	assert.match(section, /Leo never hears of the\s+builder: never mention builders, helpers, subagents or tools/);
	// The builder makes the games and reports to the robot, not the child.
	assert.match(section, /If your first message is a builder's task, you are\s+the builder/);
	assert.match(section, /Your answer goes to the robot, not the child/);
});

it("makes, opens, edits, reads, lists and closes a game from a script; an edit of text not there is refused", async () => {
	const robot = await robotHere();
	const page = "<!doctype html><html><head></head><body><h1>Ball</h1><script>let speed = 1;</script></body></html>";
	h.respond([
		fauxAssistantMessage(
			[
				fauxToolCall("codemode", {
					code:
						`const robot = ${JSON.stringify(robot)}; ` +
						`const { game } = await tools.demo__gamelab__robot__make({ robot, title: "Ball", emoji: "⚽", html: ${JSON.stringify(page)} }); ` +
						"await tools.demo__gamelab__robot__open({ robot, game }); " +
						'const { size } = await tools.demo__gamelab__robot__edit({ robot, game, oldText: "let speed = 1;", newText: "let speed = 2;" }); ' +
						"const { html } = await tools.demo__gamelab__robot__read({ robot, game }); " +
						"const { rows } = await tools.demo__gamelab__robot__list({ robot }); " +
						"const { errors } = await tools.demo__gamelab__robot__errors({ robot, game }); " +
						"await tools.demo__gamelab__robot__close({ robot }); " +
						"return { game, size, faster: html.includes('let speed = 2;'), titles: rows.map((r) => r.title), undo: rows[0].undo, errors };",
				}),
			],
			{ stopReason: "toolUse" },
		),
		fauxAssistantMessage([fauxText("Fertig!")]),
	]);
	assert.equal((await h.ask("Mach ein Ballspiel", context)).status, "done");
	const made = answer(0);
	assert.equal(made.faster, true);
	assert.deepEqual(made.titles, ["Ball"]);
	assert.equal(made.undo, true);
	assert.deepEqual(made.errors, []);
	assert.equal(made.size, page.length);
	h.respond([
		fauxAssistantMessage(
			[
				fauxToolCall("codemode", {
					code: `return await tools.demo__gamelab__robot__edit({ robot: ${JSON.stringify(robot)}, game: ${JSON.stringify(made.game)}, oldText: "nowhere", newText: "x" });`,
				}),
			],
			{ stopReason: "toolUse" },
		),
		fauxAssistantMessage([fauxText("Oh.")]),
	]);
	await h.ask("Noch einmal", context);
	assert.match(h.results().at(-1)!.text, /oldText isn't in game/);
});

it("sets a lab up as a setup agent: the robot's settings and the speech service's address and token", async () => {
	const pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	// Pi's file vault is seeded when its kind registers: the token waits for it.
	await eventually(
		() => t.host.root(async (ctx) => (await ctx.get(OneThing, { kind: "pi.secrets.file" as KindName })).thing.value, context),
		(vault) => vault !== "",
	);
	const me = { kind: "person", person: (await owner(t, context)).person } as const;
	const store = await thingsStore(t.host, context);
	await store.setRole({ workspace: pi, party: { kind: "agent", session: sessionOf(h.workspace) }, role: "admin", source: me, by: me }, context);
	h.respond([
		fauxAssistantMessage(
			[
				fauxToolCall("codemode", {
					code:
						"const made = await tools.demo__gamelab__lab__make({ workspace: " +
						JSON.stringify(pi) +
						', name: "Leo\'s lab", child: "Leo", age: 6, language: "en", robot: "Bolt", sources: ["unpkg.com"], ' +
						'speechUrl: "https://voice.example.test/", token: "sts-secret" }); ' +
						'await tools.demo__gamelab__robot__configure({ robot: made.robot, age: 7, voice: { engine: "kokoro", voice: "af", speed: 1.1 } }); ' +
						"const settings = await tools.demo__gamelab__robot__settings({ robot: made.robot }); " +
						"const before = await tools.demo__gamelab__speech__read({ speech: made.speech }); " +
						'await tools.demo__gamelab__speech__configure({ speech: made.speech, url: "https://voice2.example.test" }); ' +
						"const after = await tools.demo__gamelab__speech__read({ speech: made.speech }); " +
						"return { ...made, settings, before, after };",
				}),
			],
			{ stopReason: "toolUse" },
		),
		fauxAssistantMessage([fauxText("Done.")]),
	]);
	assert.equal((await h.ask("Set up a game lab for Leo", context)).status, "done");
	const made = answer(0) as {
		workspace: string;
		speech: string;
		settings: Record<string, unknown>;
		before: Record<string, unknown>;
		after: Record<string, unknown>;
	};
	assert.deepEqual(made.settings, {
		robot: "Bolt",
		child: "Leo",
		age: 7,
		language: "en",
		voice: { engine: "kokoro", voice: "af", speed: 1.1 },
		sources: ["unpkg.com"],
	});
	assert.deepEqual(made.before, { url: "https://voice.example.test", tokenSet: true });
	assert.deepEqual(made.after, { url: "https://voice2.example.test", tokenSet: true });
	// The token is in Secrets under the lab's speech service, never in its row.
	const token = await t.host.root(async (ctx) => {
		const row = (await (await ctx.get(LabStore, {})).speeches.one.page({ speech: made.speech }, 1, ctx)).items[0]!;
		assert.equal(row.workspace, made.workspace, "the speech service lives in the lab");
		const value = await (await ctx.get(Secrets, {})).get({ thing: made.speech as never, token: row.token }, ctx);
		return new TextDecoder().decode(value);
	}, context);
	assert.equal(token, "sts-secret");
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
