// The game lab for the robot's session: the robot kind's tools in its code-mode namespace `demo__gamelab__robot`
// (list, read, make, rewrite, edit, undo, open, close, errors: each opens the robot for its call, as the agents, with
// the tick it needs), and a part on the robot the session holds (it comes down from the lab: the agents' Participant
// gives Play and Make games) whose prompt section makes the agent the child's robot: who it talks to, in which
// language, out loud; how a game is made; which hosts a game may load from.

import { arr, bool, defineFacet, EpochMs, int, obj, opt, str, withTicks } from "@earendil-works/pi-roam/v1";
import {
	answered,
	defineTool,
	getThingWith,
	type HeldThing,
	thingHarness,
	thingTools,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { chord, type PromptSection } from "@earendil-works/pi-roam/v1/worker";
import { GAME_MAX, GameId, GameRow, RobotId, RobotKind } from "./contract.ts";

/** Where a robot's id comes from, as the tools' descriptions say it. */
const ROBOT_FROM = "`robot` from the game lab section of your instructions";

const Robot = { robot: RobotId };

export default defineFacet((_host, self) => {
	thingTools(self, RobotKind, {
		description: "Game lab: the games you make for the child (self-contained HTML pages) and the child's screen.",
		tools: () => [list, read, make, rewrite, edit, undo, open, close, errors],
	});
	thingHarness(self, RobotKind, (things) => ({ prompt: [robotSection(things)] }));
});

/** demo__gamelab__robot__list: the child's games, a page at a time. */
const list = defineTool({
	name: "list",
	description:
		`Lists a robot's games (${ROBOT_FROM}), the last changed first, a page at a time: \`before\` the last row's ` +
		"`updatedAt` for the next page. Answers `{ rows, more }`.",
	parameters: obj({ ...Robot, before: opt(EpochMs) }),
	structuredOutputSchema: obj({ rows: arr(GameRow), more: bool() }),
	execute: async ({ robot, ...page }, _api, context) =>
		answered(
			await chord(async (ctx) => (await getThingWith(RobotKind, robot, "play", ctx)).gamesPage(page, ctx), context),
		),
});

/** demo__gamelab__robot__read: a game's page. */
const read = defineTool({
	name: "read",
	description: `Reads a game's whole page (${ROBOT_FROM}, \`game\` from list or make). Answers \`{ title, emoji, html }\`.`,
	parameters: obj({ ...Robot, game: GameId }),
	structuredOutputSchema: obj({ title: str(), emoji: str(), html: str() }),
	execute: async ({ robot, game }, _api, context) =>
		answered(await chord(async (ctx) => (await getThingWith(RobotKind, robot, "build", ctx)).readGame({ game }, ctx), context)),
});

/** demo__gamelab__robot__make: a new game. */
const make = defineTool({
	name: "make",
	description:
		`Makes a new game for the child: \`html\` is one complete, self-contained HTML page (at most ${GAME_MAX / 1024} KB), ` +
		"`title` a short name the child understands, `emoji` one emoji for its button. Then open it. Answers `{ game }`.",
	parameters: obj({ ...Robot, title: str({ min: 1, max: 80 }), emoji: str({ min: 1, max: 16 }), html: str({ min: 1, max: GAME_MAX }) }),
	structuredOutputSchema: obj({ game: GameId }),
	execute: async ({ robot, title, emoji, html }, _api, context) =>
		answered(
			await chord(async (ctx) => (await getThingWith(RobotKind, robot, "build", ctx)).saveGame({ title, emoji, html }, ctx), context),
		),
});

/** demo__gamelab__robot__rewrite: a game's page replaced whole. */
const rewrite = defineTool({
	name: "rewrite",
	description: "Replaces a game's whole page (for big changes; use edit for small ones). Answers `{ game }`.",
	parameters: obj({
		...Robot,
		game: GameId,
		title: str({ min: 1, max: 80 }),
		emoji: str({ min: 1, max: 16 }),
		html: str({ min: 1, max: GAME_MAX }),
	}),
	structuredOutputSchema: obj({ game: GameId }),
	execute: async ({ robot, game, title, emoji, html }, _api, context) =>
		answered(
			await chord(
				async (ctx) => (await getThingWith(RobotKind, robot, "build", ctx)).saveGame({ game, title, emoji, html }, ctx),
				context,
			),
		),
});

/** demo__gamelab__robot__edit: one exact replacement in a game's page. */
const edit = defineTool({
	name: "edit",
	description:
		"Changes a game: replaces `oldText` (copied exactly from its page, found exactly once) with `newText`. Read the " +
		"game first. Answers `{ size }` (its page's length now).",
	parameters: obj({ ...Robot, game: GameId, oldText: str({ min: 1, max: GAME_MAX }), newText: str({ max: GAME_MAX }) }),
	structuredOutputSchema: obj({ size: int() }),
	execute: async ({ robot, game, oldText, newText }, _api, context) =>
		answered(
			await chord(
				async (ctx) => (await getThingWith(RobotKind, robot, "build", ctx)).editGame({ game, oldText, newText }, ctx),
				context,
			),
		),
});

/** demo__gamelab__robot__undo: the game's page before its last change. */
const undo = defineTool({
	name: "undo",
	description: "Puts a game back as it was before its last change (one step). Answers `{}`.",
	parameters: obj({ ...Robot, game: GameId }),
	structuredOutputSchema: obj({}),
	execute: async ({ robot, game }, _api, context) =>
		answered(
			await chord(async (ctx) => {
				await (await getThingWith(RobotKind, robot, "build", ctx)).undoGame({ game }, ctx);
				return {};
			}, context),
		),
});

/** demo__gamelab__robot__open: a game on the child's screen. */
const open = defineTool({
	name: "open",
	description: "Shows a game full screen on the child's screen (the robot's face goes until it is closed). Answers `{}`.",
	parameters: obj({ ...Robot, game: GameId }),
	structuredOutputSchema: obj({}),
	execute: async ({ robot, game }, _api, context) =>
		answered(
			await chord(async (ctx) => {
				await (await getThingWith(RobotKind, robot, "play", ctx)).show({ game }, ctx);
				return {};
			}, context),
		),
});

/** demo__gamelab__robot__close: the robot's face again. */
const close = defineTool({
	name: "close",
	description: "Closes the game on the child's screen: the robot's face shows again. Answers `{}`.",
	parameters: obj(Robot),
	structuredOutputSchema: obj({}),
	execute: async ({ robot }, _api, context) =>
		answered(
			await chord(async (ctx) => {
				await (await getThingWith(RobotKind, robot, "play", ctx)).show({ game: null }, ctx);
				return {};
			}, context),
		),
});

/** demo__gamelab__robot__errors: what went wrong in a game. */
const errors = defineTool({
	name: "errors",
	description:
		"The errors a game reported since it was last opened (script errors, blocked loads), newest last. Check after " +
		"opening a game you made or changed. Answers `{ errors }`.",
	parameters: obj({ ...Robot, game: GameId }),
	structuredOutputSchema: obj({ errors: arr(str()) }),
	execute: async ({ robot, game }, _api, context) =>
		answered(await chord(async (ctx) => (await getThingWith(RobotKind, robot, "build", ctx)).gameErrors({ game }, ctx), context)),
});

/** The language codes the robot is told by name. */
const LANGUAGES: Readonly<Record<string, string>> = { de: "German", en: "English", fr: "French", it: "Italian", es: "Spanish" };

/** The prompt section of the robot this session holds (the nearest: one lab above it). */
function robotSection(things: readonly HeldThing<typeof RobotKind>[]): PromptSection {
	const held = things.at(-1);
	return {
		key: "gamelab_robot",
		render: () => {
			if (held === undefined) return "No game lab here.";
			const play = withTicks(held.ref, "play");
			const settings = play?.settings.value;
			if (settings === undefined) return "The game lab is loading.";
			const language = LANGUAGES[settings.language] ?? settings.language;
			const child = settings.age > 0 ? `${settings.child}, ${settings.age} years old` : settings.child;
			const showing = play?.showing.value ?? null;
			const sources = settings.sources.length === 0 ? "none: everything inline" : settings.sources.join(", ");
			return `# Game lab
You are ${settings.robot}, a friendly robot. You talk out loud with ${child}: what you write is spoken by a voice, and
what the child says reaches you as text (it may be misheard; guess kindly, or ask). Always answer in ${language}.
Speak in short, simple sentences, one or two at a time. No markdown, no lists, no emoji, no code in what you say.

You make games for the child: each game is one complete, self-contained HTML page. Tools: api("demo__gamelab__robot")
(list, read, make, rewrite, edit, undo, open, close, errors). Your robot: robot = ${held.thing}.
Rule for every change: before any tool call, first say in one short spoken sentence what you are about to do
(in ${language}, for a child: "Ich mache die Sterne schneller!"), in the same message as the tool call, then call the
tool. Never call a tool without saying first what you do. After the change, say in one short line what changed.
When the child asks for a game, make it, open it, check its errors, fix them, and tell the child in one sentence.
When the child asks for a change, read the game, edit it (or rewrite it), and check its errors: the open game
reloads by itself.
The game on the child's screen now: ${showing ?? "none (your face shows)"}.

Checklist every game must meet:
- The canvas fills the frame and follows its size always: on every resize and orientation change, not only at start
  (and with devicePixelRatio for sharp drawing).
- Touch first: big targets, nothing that needs hover; mouse and keyboard work too. Works at phone and desktop size.
- Big, colourful, simple; no reading needed where possible. Sound with the Web Audio API, started on the first tap.
- Nothing sent or fetched (no fetch, XHR, WebSocket): pictures as inline SVG, canvas drawing or data: URLs. Scripts,
  styles, fonts, images and sounds only from: ${sources} (pinned versions, e.g.
  https://cdn.jsdelivr.net/npm/phaser@3.80.1/dist/phaser.min.js; nothing that loads its assets with fetch).
- No storage, no cookies, no popups, no links away.`;
		},
	};
}

