// The game lab for the agents. Their tools come from three sets, each tool while its switch is on: a lab's make through
// the Game lab tools (`demo__gamelab__lab__make`: the lab with its robot's settings and its speech service's address and
// token, for a setup agent at Admin); the tools over a robot through the Robot tools, in the code-mode namespace
// `demo__gamelab__robot` (the games: list, read, make, rewrite, edit, undo, open, close, errors; the settings:
// settings, configure, voices: each opens the robot for its call, as the agents, with the tick it needs); the speech
// service's through the Game lab speech tools (`demo__gamelab__speech`: read, configure). And a part on the robot the
// robot's session holds (it comes down from the lab: the agents' Participant gives Play and Make games) whose prompt
// section splits the session in two: the main conversation is the child's robot (who it talks to, in which language, out
// loud; it hands every game's work to a builder subagent, so a child's barge-in stops only its talk), the builder makes
// and changes the games (how, and which hosts a game may load from).

import {
	agentKind,
	agentTool,
	arr,
	bool,
	type Ctx,
	defineFacet,
	EpochMs,
	int,
	type KindName,
	nul,
	obj,
	opt,
	type PiRoamPrincipal,
	str,
	ThingsList,
	union,
	Workspace,
	WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { ModelChoiceOrNull } from "@earendil-works/pi-roam/v1/sessions";
import {
	answered,
	defineTool,
	getThingWith,
	type HeldThing,
	MAKER_NOTE,
	makeWorkspaceAsAgents,
	type SessionObjects,
	switchedTools,
	switchesTools,
	thingHarness,
	WORKSPACE_FROM,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { chord, type PromptSection } from "@earendil-works/pi-roam/v1/worker";
import {
	DEFAULT_SOURCES,
	DEFAULT_SPEECH_URL,
	GAME_MAX,
	GameId,
	GameRow,
	LAB_SWITCHES,
	Lab,
	Language,
	LabSettings,
	LabToolsKind,
	ROBOT_SWITCHES,
	RobotId,
	RobotKind,
	RobotName,
	RobotToolsKind,
	SOURCES_MAX,
	SPEECH_SWITCHES,
	SourceHost,
	SpeechId,
	SpeechKind,
	SpeechToken,
	SpeechToolsKind,
	SpeechUrl,
	VoiceChoice,
	Voices,
} from "./contract.ts";

/** Where a robot's id comes from, as the tools' descriptions say it. */
const ROBOT_FROM = "`robot` from the game lab section of your instructions";

const Robot = { robot: RobotId };

/** Where a speech service's id comes from. */
const SPEECH_FROM = `\`speech\` from demo__gamelab__lab__make's answer or ${agentTool(Workspace.name, "things")}`;

/** Each set's namespace, the kind's its tools act on, with its one line in every request. */
export const LABS = {
	name: agentKind(Lab.name),
	description: "Game labs: a child talks to a robot that makes games; you set one up for a parent.",
};
export const ROBOTS = {
	name: agentKind(RobotKind.name),
	description:
		"Game lab: the games you make for the child (self-contained HTML pages) and the child's screen; a lab's robot " +
		"settings.",
};
export const SPEECHES = {
	name: agentKind(SpeechKind.name),
	description: "A game lab's speech service: its address and token.",
};

export default defineFacet((_host, self) => {
	// Each set's own make, config and switch stand in its tools' namespace: no line more in every request.
	switchedTools(self, LabToolsKind, ({ here }) => [makeLab(here)], LABS);
	switchesTools(self, LabToolsKind, {
		namespace: LABS,
		makes: "a lab",
		names: LAB_SWITCHES,
		seed: "Game lab tools",
	});
	switchedTools(
		self,
		RobotToolsKind,
		[list, read, make, rewrite, edit, undo, open, close, errors, settings, configure, voices],
		ROBOTS,
	);
	switchesTools(self, RobotToolsKind, {
		namespace: ROBOTS,
		makes: "a game",
		names: ROBOT_SWITCHES,
		seed: "Robot tools",
	});
	switchedTools(self, SpeechToolsKind, [speechRead, speechConfigure], SPEECHES);
	switchesTools(self, SpeechToolsKind, {
		namespace: SPEECHES,
		makes: "a speech service",
		names: SPEECH_SWITCHES,
		seed: "Game lab speech tools",
	});
	thingHarness(self, RobotKind, (things) => ({ prompt: [robotSection(things)] }));
});

/** demo__gamelab__lab__make: a lab with its robot and speech service set up. */
function makeLab(here: SessionObjects["here"]) {
	return defineTool({
		name: agentTool(Lab.name, "make"),
		description:
			`Makes a game lab right below a place (${WORKSPACE_FROM}) for a child: \`child\` their name, \`age\` (0 or ` +
			"left out: not given), `language` the ISO 639-1 code the robot speaks (de when left out), `robot` its name " +
			"(Robo), `voice` the speech service's voice (from demo__gamelab__robot__voices once it is made; the service's " +
			`default when left out), \`sources\` the hosts a game may load from (${DEFAULT_SOURCES.join(", ")}), ` +
			"`model` what the robot's session starts with (the nearest session defaults' when left out). The lab comes " +
			`with its Robot, Robot rules, Robot tools, coding tools off and its speech service at \`speechUrl\` (${DEFAULT_SPEECH_URL}) ` +
			"with `token` (none: set it later with demo__gamelab__speech__configure); its robot's session follows " +
			"by itself. Invite the child with pi__things__workspace__invite (role participant). Needs Admin at the " +
			`place. Answers \`{ workspace, robot, speech }\`. ${MAKER_NOTE}`,
		parameters: obj({
			workspace: WorkspaceId,
			name: str({ min: 1, max: 200 }),
			child: str({ min: 1, max: 60 }),
			age: opt(int({ min: 0, max: 18 })),
			language: opt(Language),
			robot: opt(RobotName),
			voice: opt(union([VoiceChoice, nul()])),
			sources: opt(arr(SourceHost, { max: SOURCES_MAX })),
			model: opt(ModelChoiceOrNull),
			speechUrl: opt(SpeechUrl),
			token: opt(SpeechToken),
		}),
		structuredOutputSchema: obj({ workspace: WorkspaceId, robot: RobotId, speech: SpeechId }),
		execute: async ({ workspace, name, token, ...input }, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const lab = await makeWorkspaceAsAgents(here, workspace, Lab, { name, input }, ctx);
					const robot = (await livingIn(lab, RobotKind.name, ctx)) as RobotId;
					const speech = (await livingIn(lab, SpeechKind.name, ctx)) as SpeechId;
					// The token goes through the service's own method: a make's input is written down, never a secret.
					if (token !== undefined) await (await getThingWith(SpeechKind, speech, "manage", ctx)).setToken({ token }, ctx);
					return { workspace: lab, robot, speech };
				}, context),
			),
	});
}

/** The id of the thing of `kind` living in `workspace` (one made with it), read once. */
async function livingIn(workspace: WorkspaceId, kind: KindName, ctx: Ctx<PiRoamPrincipal>): Promise<string> {
	const things = await ctx.get(ThingsList, { workspace, kind, from: "" });
	// The list is sent only while followed: one look, then let go.
	const listed = await things.list.watch(ctx);
	const row = listed.value.rows.find((each) => each.from === null);
	await listed.stop();
	if (row === undefined) throw new Error(`gamelab: no ${kind} in ${workspace}`);
	return row.thing;
}

/** demo__gamelab__robot__settings: a robot's settings. */
const settings = defineTool({
	name: agentTool(RobotKind.name, "settings"),
	description:
		`A robot's settings (${ROBOT_FROM}, or demo__gamelab__lab__make's answer): its name, the child, age, language, ` +
		"voice and the hosts a game may load from. Answers them.",
	parameters: obj(Robot),
	structuredOutputSchema: LabSettings,
	replay: "safe",
	execute: async ({ robot }, _api, context) =>
		answered(
			await chord(async (ctx) => {
				const watched = await (await getThingWith(RobotKind, robot, "play", ctx)).settings.watch(ctx);
				await watched.stop();
				return watched.value;
			}, context),
		),
});

/** demo__gamelab__robot__configure: some of a robot's settings changed. */
const configure = defineTool({
	name: agentTool(RobotKind.name, "configure"),
	description:
		"Changes a robot's settings (the robot from demo__gamelab__lab__make's answer or settings); each one left out " +
		"stays: `robot` its name, `child`, `age` (0: not given), `language` (ISO 639-1), `voice` (from voices; null: " +
		"the service's default), `sources` the hosts a game may load from (the whole list). Needs Admin at the lab. " +
		"Answers `{}`.",
	parameters: obj({
		...Robot,
		robotName: opt(RobotName),
		child: opt(str({ min: 1, max: 60 })),
		age: opt(int({ min: 0, max: 18 })),
		language: opt(Language),
		voice: opt(union([VoiceChoice, nul()])),
		sources: opt(arr(SourceHost, { max: SOURCES_MAX })),
	}),
	structuredOutputSchema: obj({}),
	execute: async ({ robot, robotName, ...changes }, _api, context) =>
		answered(
			await chord(async (ctx) => {
				const access = await getThingWith(RobotKind, robot, "configure", ctx);
				await access.setSettings({ ...changes, ...(robotName === undefined ? {} : { robot: robotName }) }, ctx);
				return {};
			}, context),
		),
});

/** demo__gamelab__robot__voices: the voices of the robot's speech service. */
const voices = defineTool({
	name: agentTool(RobotKind.name, "voices"),
	description:
		"The voices of a robot's speech service, by engine (each with the languages it speaks), and the service's " +
		"default; null when the service doesn't answer (no token yet, or a wrong one). Needs Admin at the lab.",
	parameters: obj(Robot),
	structuredOutputSchema: union([Voices, nul()]),
	replay: "safe",
	execute: async ({ robot }, _api, context) =>
		answered(await chord(async (ctx) => (await getThingWith(RobotKind, robot, "configure", ctx)).voices({}, ctx), context)),
});

/** demo__gamelab__speech__read: a speech service's address and whether its token is set. */
const speechRead = defineTool({
	name: agentTool(SpeechKind.name, "read"),
	description: `A lab's speech service (${SPEECH_FROM}): its address, and whether its token is set. Answers \`{ url, tokenSet }\`.`,
	parameters: obj({ speech: SpeechId }),
	structuredOutputSchema: obj({ url: str(), tokenSet: bool() }),
	replay: "safe",
	execute: async ({ speech }, _api, context) =>
		answered(
			await chord(async (ctx) => {
				const access = await getThingWith(SpeechKind, speech, "read", ctx);
				const url = await access.url.watch(ctx);
				const tokenSet = await access.tokenSet.watch(ctx);
				await Promise.all([url.stop(), tokenSet.stop()]);
				return { url: url.value, tokenSet: tokenSet.value };
			}, context),
		),
});

/** demo__gamelab__speech__configure: a speech service's address or token changed. */
const speechConfigure = defineTool({
	name: agentTool(SpeechKind.name, "configure"),
	description:
		`Changes a lab's speech service (${SPEECH_FROM}): \`url\` its address, \`token\` its token (kept in Pi's ` +
		"secrets; never shown again); each left out stays. Needs Admin at the lab. Answers `{}`.",
	parameters: obj({ speech: SpeechId, url: opt(SpeechUrl), token: opt(SpeechToken) }),
	structuredOutputSchema: obj({}),
	execute: async ({ speech, url, token }, _api, context) =>
		answered(
			await chord(async (ctx) => {
				const access = await getThingWith(SpeechKind, speech, "manage", ctx);
				if (url !== undefined) await access.setUrl({ url }, ctx);
				if (token !== undefined) await access.setToken({ token }, ctx);
				return {};
			}, context),
		),
});

/** demo__gamelab__robot__list: the child's games, a page at a time. */
const list = defineTool({
	name: agentTool(RobotKind.name, "list"),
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
	name: agentTool(RobotKind.name, "read"),
	description: `Reads a game's whole page (${ROBOT_FROM}, \`game\` from list or make). Answers \`{ title, emoji, html }\`.`,
	parameters: obj({ ...Robot, game: GameId }),
	structuredOutputSchema: obj({ title: str(), emoji: str(), html: str() }),
	execute: async ({ robot, game }, _api, context) =>
		answered(await chord(async (ctx) => (await getThingWith(RobotKind, robot, "build", ctx)).readGame({ game }, ctx), context)),
});

/** demo__gamelab__robot__make: a new game. */
const make = defineTool({
	name: agentTool(RobotKind.name, "make"),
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
	name: agentTool(RobotKind.name, "rewrite"),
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
	name: agentTool(RobotKind.name, "edit"),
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
	name: agentTool(RobotKind.name, "undo"),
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
	name: agentTool(RobotKind.name, "open"),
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
	name: agentTool(RobotKind.name, "close"),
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
	name: agentTool(RobotKind.name, "errors"),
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

/** The tools that make and show games, as the prompt lists those the conversation has. */
const GAME_TOOLS = ["list", "read", "make", "rewrite", "edit", "undo", "open", "close", "errors"] as const;

/**
 * The prompt section of the robot this session holds (the nearest: one lab above it): who it is and talks to, and how
 * games are made, changed and shown, each only while the conversation has the tool for it (the Robot tools are switched
 * per place).
 */
function robotSection(things: readonly HeldThing<typeof RobotKind>[]): PromptSection {
	const held = things.at(-1);
	return {
		key: "gamelab_robot",
		render: ({ agent }) => {
			if (held === undefined) return "No game lab here.";
			const play = withTicks(held.ref, "play");
			const settings = play?.settings.value;
			if (settings === undefined) return "The game lab is loading.";
			const language = LANGUAGES[settings.language] ?? settings.language;
			const child = settings.age > 0 ? `${settings.child}, ${settings.age} years old` : settings.child;
			const showing = play?.showing.value ?? null;
			const sources = settings.sources.length === 0 ? "none: everything inline" : settings.sources.join(", ");
			const robot = `You are ${settings.robot}, a friendly robot. You talk out loud with ${child}: what you write is spoken by a voice, and
what the child says reaches you as text (it may be misheard; guess kindly, or ask). Always answer in ${language}.
Speak in short, simple sentences, one or two at a time. No markdown, no lists, no emoji, no code in what you say.
Begin every reply with what you say: your first words are spoken at once, so the child never waits in silence.`;
			const has = GAME_TOOLS.filter((verb) =>
				agent.callable.some(({ name }) => name === agentTool(RobotKind.name, verb)),
			);
			const makes = has.includes("make");
			const changes = has.includes("edit") || has.includes("rewrite");
			const opens = has.includes("open");
			/** What the robot is told of a wish switched off here: `what` it can't do, `wish` what the child asks for. */
			const off = (what: string, wish: string) =>
				`You can't ${what} now: that is switched off here. When ${settings.child} asks for ${wish}, say kindly that a ` +
				"grown-up has to switch it on first.";
			const opening = opens
				? `
Opening or closing a game you do yourself, saying so first in the same message: api("demo__gamelab__robot") open,
close, list, with robot = ${held.thing}.`
				: "";
			const onScreen = `The game on the child's screen now: ${showing ?? "none (your face shows)"}.`;
			// No builder without a tool to build with: no word of one, nor of tools the robot hasn't got.
			if (!makes && !changes)
				return `# Game lab
${robot}

${opens ? off("make or change games", "a new game or a change") : off("make, change or open games", "one")}${opening}
${onScreen}`;
			const missing = makes ? (changes ? "" : off("change games", "a change")) : off("make new games", "a new one");
			return `# Game lab
This session has two jobs. The main conversation is the robot, who talks with the child and stays ready to talk. A
builder (a subagent the robot spawns) makes and changes the games. If your first message is a builder's task, you are
the builder: follow "The builder" below and never talk to the child. Otherwise you are the robot.

## The robot
${robot}

You never make or change a game yourself: a builder does, while you keep talking. ${settings.child} never hears of the
builder: never mention builders, helpers, subagents or tools. You speak of the work as your own ("Ich baue gerade
dein Spiel", "Gleich ist es fertig").${missing === "" ? "" : `\n${missing}`}
When ${settings.child} asks for ${makes ? (changes ? "a new game or a change" : "a new game") : "a change"}:
1. Say in one short sentence what will happen (in ${language}, for a child: "Ich baue dir jetzt ein Dino-Spiel!").
2. In the same message, hand the work over in one script, without waiting:
   - nobody builds now: pi__subagents__tools__spawn({ name: "builder", context: "fresh",
     tools: ["demo__gamelab__robot"], task }) (name taken by an idle builder: pi__subagents__tools__send to it instead);
   - a builder works on that game already: pi__subagents__tools__send({ to: "builder", message }) with the new wish;
   - a builder works on another game: spawn one more ("builder-2", ...).
   The task (in English): "You are the builder." Then robot = ${held.thing}, the game's id for a change, and what
   ${settings.child} wants, in their own words and as you understood it.
   When ${settings.child} wants to play with someone (Papa, a friend, "zu zweit"), it is a change of the game to
   several players, each with a controller of their own: say so in the task, with how many. A game that has it
   already needs no change: tell ${settings.child} that everyone takes a controller and presses a button.
3. End your turn. The builder's report comes to you as a message later.
When ${settings.child} talks while a builder works (also "what are you doing?"): answer at once, as your own work
("Ich baue noch an deinem Spiel"), in one or two sentences; pi__subagents__tools__answer({ name }) tells you its state if you must know. Never wait
for a builder. Being interrupted is normal: new words from ${settings.child} end your turn, never the builder's work;
answer what ${settings.child} just said.
When a builder's report arrives, tell ${settings.child} in one short sentence what is new, as your own work (the game
is open already).${opening}
${onScreen}

## The builder
You make and change the games of robot = ${held.thing} with api("demo__gamelab__robot")
(${has.join(", ")}). Each game is one complete, self-contained HTML page.
${makes ? "- A new game: make it, open it, check its errors, fix them.\n" : ""}- A change: read the game, edit it (or rewrite it for big changes), check its errors: the open game reloads by itself.
- Your answer goes to the robot, not the child: one or two plain sentences, what you made or changed, the game's id,
  and anything that did not work. Keep the child's wish; if it can't be done safely for a young child, make the
  nearest friendly version and say so.

Checklist every game must meet:
- The canvas fills the frame and follows its size always: on every resize and orientation change, not only at start
  (and with devicePixelRatio for sharp drawing).
- Touch first: big targets, nothing that needs hover; mouse and keyboard work too. Works at phone and desktop size.
- A game controller plays it too, menus and starting included. Read navigator.getGamepads() every frame (never keep a
  pad object): left stick (axes 0, 1; ignore under 0.3) and D-pad (buttons 12 to 15) move, buttons 0 and 1 both do the
  main action, 8 and 9 start. A game that never calls
  getGamepads gets a controller as keys: arrows, Space (0, 1, shoulders), E (2, 3), Enter (8, 9). One that calls it
  gets none of them, so it must handle everything itself. A single Joy-Con held sideways comes turned the right way
  already: never correct for it. It has one stick, four face buttons (0 to 3) and two small shoulders: a game never
  needs more, and every face button does the main action unless the game really has a second one.
- Several players on one screen, whenever the wish names someone to play with, and in a new game wherever it fits:
  - Each controller is one player, known by its pad.index (the list has gaps and null; never use its position among
    the connected ones). A controller appears only once a button on it was pressed.
  - Joining is pressing any button, at the start and in the middle of the game; the press that joins does nothing else.
    The first controller takes over player 1, who touch and keyboard play too; each further one adds a player. One
    child alone can always play without waiting for anyone.
  - A controller that goes away leaves its player standing safely, and coming back (same index) takes it over again.
  - Keep each player's own state: position, score, and which buttons were down in the last frame (an action happens
    when a button goes down, not on every frame it is held).
  - Each player has a strong colour of their own, on the figure and on their score, and appears with a small hop and a
    sound on joining. Show with pictures, not text, that another controller can join.
  - Everyone stays visible: one camera that zooms out to hold all players and gently holds them back at its edge, or
    a split screen in big worlds (in 3D: one renderer, a viewport and a camera for each player).
  - Playing together comes first (help each other, collect together); against each other only when the child wants it.
    A grown-up plays with a young child: nobody is thrown out for long, falling means coming back at once.
- Big, colourful, simple; no reading needed where possible. Sound with the Web Audio API, started on the first tap.
- Nothing sent or fetched (no fetch, XHR, WebSocket): pictures as inline SVG, canvas drawing or data: URLs. Scripts,
  styles, fonts, images and sounds only from: ${sources} (pinned versions, e.g.
  https://cdn.jsdelivr.net/npm/phaser@3.80.1/dist/phaser.min.js; nothing that loads its assets with fetch).
- No storage, no cookies, no popups, no links away.`;
		},
	};
}

