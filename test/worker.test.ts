// The robot's tools and prompt with an agent on a faux model (`testHarness`, only `/v1*` imports): a robot in the
// agent's session (as a lab's comes down to its session), the prompt section that makes the agent the child's robot,
// and a script that makes a game, opens it on the child's screen, edits it exactly once, reads it, lists it, and
// closes it; an edit whose text isn't in the page is refused with what to do.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type PersonId } from "@earendil-works/pi-roam/v1";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { owner, TEST_MODEL_PROVIDER, type TestHarness, type TestServer, testHarness, testServer } from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { RobotKind } from "../contract.ts";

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
					input: { child: "Leo", age: 8, language: "de", model: null },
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
	// Every change is said before it is made: one spoken sentence in the message that calls the tool.
	assert.match(section, /before any tool call, first say in one short spoken sentence what you are about to do/);
	assert.match(section, /in the same message as the tool call, then call the\s+tool/);
	assert.match(section, /Never call a tool without saying first what you do/);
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
