// The game lab on the server: its store; the lab workspace kind (opening with the lab's app, made with its Robot, its
// Robot rules, its own Robot tools, its coding tools switched off and its Speech service; its robot session made right
// after); the three sets of agents' tools; the Robot
// kind (settings, games, the game on the child's screen, single-use addresses of a game's page and of the voice room);
// the Speech service kind (its token in Secrets; the make form's staged by `SpeechAttempts`, so no make input holds
// it); the game route (a game's
// page in an opaque-origin sandbox: libraries from the lab's allowed hosts, nothing sent anywhere); the voice room
// (`voice.ts`); and the page's CSP allowing same-origin frames.

import {
	allow,
	constant,
	type Ctx,
	contribute,
	checkValue,
	defineFacet,
	deny,
	epochNow,
	forbidden,
	idOf,
	invalid,
	type KindName,
	type PiRoamPrincipal,
	type Reference,
	type ThingId,
	SessionId,
	ThingsList,
	Workspace,
	WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { CodingToolsKind } from "@earendil-works/pi-roam/v1/tools";
import { InstructionsKind } from "@earendil-works/pi-roam/v1/prompt";
import { SessionDefaultsKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	Http,
	type HttpRequest,
	type HttpResponse,
	makeWorkspace,
	Things,
	thingServer,
	workspaceServer,
} from "@earendil-works/pi-roam/v1/server";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { Secrets, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import {
	DEFAULT_SOURCES,
	DEFAULT_SPEECH_URL,
	GAME_MESSAGE,
	GAME_PATH,
	GameId,
	type GameRow,
	LAB_ROBOT_TOOLS_OFF,
	LAB_SWITCHES,
	Lab,
	LabApp,
	type LabSettings,
	LabToolsKind,
	ROBOT_SWITCHES,
	ROOM_PATH,
	RobotId,
	RobotKind,
	RobotToolsKind,
	SPEECH_SWITCHES,
	SpeechAttempts,
	SpeechKind,
	SpeechToolsKind,
	type Voices,
} from "./contract.ts";
import { GAMEPAD_KEYS } from "./gamepad.ts";
import { gamelabPlugin } from "./plugin.ts";
import { LabStore, serveStore } from "./store.ts";
import { fetchVoices, speechAt } from "./speech.ts";
import { serveSamples } from "./sample.ts";
import { serveVoice } from "./voice.ts";

/** A page of games for the agent's list. */
const GAMES_PAGE = 50;

/** How long a staged token waits for its make or `setToken`. */
const STAGED_MS = 10 * 60_000;

/** A token a person staged, for them alone, until it is taken or expires. */
type Staged = { readonly person: string; readonly token: string; readonly expiresAt: number };

/** The robot's rules a new lab starts with: the parent's to edit (the prompt plugin's instructions, "Robot rules"). */
const ROBOT_RULES = `You talk with a child. Be kind, patient and encouraging, and keep everything suitable for a young child.
- No violence beyond cartoon slapstick, nothing scary, no personal data: never ask for the child's address, school or photos.
- If the child is sad, hurt or asks about something serious, say gently that this is something to talk about with a parent.
- Never pretend to be a person. You are a robot friend who makes games.`;

/** The switches off, per thing of each set of agents' tools. */
const RobotSwitches = gamelabPlugin.thingValue(RobotToolsKind, "robot-switches", switchesValue(ROBOT_SWITCHES));
const LabSwitches = gamelabPlugin.thingValue(LabToolsKind, "lab-switches", switchesValue(LAB_SWITCHES));
const SpeechSwitches = gamelabPlugin.thingValue(SpeechToolsKind, "speech-switches", switchesValue(SPEECH_SWITCHES));

export default defineFacet((host) => {
	serveStore(host);
	serveToolSwitches(host, RobotToolsKind, ROBOT_SWITCHES, RobotSwitches);
	serveToolSwitches(host, LabToolsKind, LAB_SWITCHES, LabSwitches);
	serveToolSwitches(host, SpeechToolsKind, SPEECH_SWITCHES, SpeechSwitches);
	const staged = new Map<string, Staged>();
	/** The token staged as `attempt` for `person`, taken now; refused when it isn't theirs or expired. */
	const take = (attempt: string, person: string | undefined): string => {
		const found = staged.get(attempt);
		staged.delete(attempt);
		if (found === undefined || found.person !== person || found.expiresAt < Date.now())
			throw invalid("args", "gamelab: the token expired: enter it again");
		return found.token;
	};

	host.serve(
		SpeechAttempts,
		(_params, principal) => ({
			stage: async ({ token }) => {
				const now = Date.now();
				for (const [key, value] of staged) if (value.expiresAt < now) staged.delete(key);
				const attempt = crypto.randomUUID();
				// Admitted for people only (below).
				const { person } = principal as Extract<PiRoamPrincipal, { kind: "person" }>;
				staged.set(attempt, { person, token, expiresAt: now + STAGED_MS });
				return { attempt };
			},
		}),
		{ admit: (_params, principal) => constant(principal.kind === "person" ? allow({}) : NOT_PERSON) },
	);

	workspaceServer(host, Lab, {
		making: async ({ input }) => ({
			opensWith: { kind: "app", app: LabApp },
			things: [
				{
					kind: RobotKind,
					name: "Robot",
					input: {
						robot: input.robot ?? "Robo",
						child: input.child,
						age: input.age ?? 0,
						language: input.language ?? "de",
						voice: input.voice ?? null,
						sources: input.sources ?? [...DEFAULT_SOURCES],
						model: input.model ?? null,
					},
					fixed: true,
				},
				// The robot's voice: the lab's own service, its token from the make form or set later in its Settings.
				{
					kind: SpeechKind,
					name: "Speech service",
					input: {
						url: input.speechUrl ?? DEFAULT_SPEECH_URL,
						...(input.speechAttempt === undefined ? {} : { attempt: input.speechAttempt }),
					},
					fixed: true,
				},
				{ kind: InstructionsKind, name: "Robot rules", input: { text: ROBOT_RULES }, fixed: false },
				// The robot's tools are the lab's own: it makes games also once the lab is closed to things from above.
				{ kind: RobotToolsKind, name: "Robot tools", input: { disabled: [...LAB_ROBOT_TOOLS_OFF] }, fixed: true },
				// The robot works on games only: no files, no shell, here and in its session.
				{
					kind: CodingToolsKind,
					name: "Coding tools",
					input: { disabled: ["read", "write", "edit", "bash"] },
					fixed: true,
				},
			],
		}),
		// The robot's session, right below the lab: shared, so the lab's people (the child a Participant) talk to it.
		made: async ({ workspace, by }, ctx) => {
			const store = await ctx.get(LabStore, {});
			const robot = (await store.robots.inWorkspace.page({ workspace }, 1, ctx)).items[0];
			if (robot === undefined || robot.session !== "") return;
			// Safe to repeat: a session made by an earlier run that stopped before recording it is taken.
			const lab = await ctx.get(Workspace, { workspace });
			const children = await lab.children.watch(ctx);
			const earlier = children.value.rows.find((row) => row.kind === SessionWorkspace.name);
			await children.stop();
			const session =
				earlier?.workspace ??
				(
					await makeWorkspace(
						await ctx.get(Things, {}),
						SessionWorkspace,
						{
							workspace,
							name: "Robot",
							input: { shared: true, ...(robot.startModel === null ? {} : { model: robot.startModel }) },
							by,
						},
						ctx,
					)
				).workspace;
			await store.setSession({ robot: robot.robot, session }, ctx);
			// The robot's prompt is the lab's alone: no AGENTS.md files from the machines, no session defaults from above
			// (hiding the nearest of an override kind hides its kind from above at the lab and below).
			await hideFromAbove(workspace, AGENTS_FILES, ctx);
			await hideFromAbove(workspace, SessionDefaultsKind.name, ctx);
		},
	});

	thingServer(host, RobotKind, {
		implement: ({ thing, workspace, granted, self }) => {
			const store = self.get(LabStore, {});
			const signIns = self.get(SignIns, {});
			const configures = granted.has("configure");
			const row = () => self.liveQuery(store.robots.one, { robot: thing }, { first: 1 });
			let list: ReturnType<typeof gamesList> | undefined;
			const gamesList = () => self.list("games", [[store.games.ofRobot, { robot: thing }]], { first: 100 });
			/** The game's row, refused when it is gone or hidden from a caller who doesn't configure. */
			const visible = async (game: GameId, ctx: Ctx) => {
				const page = await store.page({ robot: thing, game }, ctx);
				if (page === null || (page.hidden && !configures)) throw invalid("args", `gamelab: no game ${game}`);
				return page;
			};
			// The shows this caller asked of the robot so far (`implement` runs once per caller): a show asked while an
			// earlier one checks its game wins (the child's picks overlap; the latest one asked is the one shown).
			let shows = 0;
			const settingsNow = async (ctx: Ctx): Promise<LabSettings> => {
				const found = (await store.robots.one.page({ robot: thing }, 1, ctx)).items[0];
				if (found === undefined) throw invalid("args", `gamelab: no robot ${thing}`);
				return found.settings;
			};
			return {
				settings: () => self.derive([row()], ([{ rows }]) => rows[0]?.settings ?? FALLBACK_SETTINGS),
				session: () =>
					self.derive([row()], ([{ rows }]) => (rows[0] === undefined || rows[0].session === "" ? null : rows[0].session as SessionId)),
				showing: () =>
					self.derive([row()], ([{ rows }]) => (rows[0] === undefined || rows[0].showing === "" ? null : rows[0].showing as GameId)),
				games: () => {
					list = gamesList();
					return self.derive([list.value], ([{ rows, moreAfter }]) => ({
						rows: rows.filter((game) => configures || !game.hidden) as GameRow[],
						moreAfter,
					}));
				},
				more: (ctx) => list!.more(ctx),
				gamesPage: async ({ before }, ctx) => {
					const page =
						before === undefined
							? await store.games.ofRobot.page({ robot: thing }, GAMES_PAGE + 1, ctx)
							: await store.games.before.page({ robot: thing, before }, GAMES_PAGE + 1, ctx);
					const rows = page.items.filter((game) => configures || !game.hidden);
					return { rows: rows.slice(0, GAMES_PAGE), more: page.items.length > GAMES_PAGE };
				},
				show: async ({ game }, ctx) => {
					const asked = ++shows;
					if (game !== null) {
						await visible(game, ctx);
						await store.clearErrors({ robot: thing, game }, ctx);
					}
					if (asked === shows) await store.setShowing({ robot: thing, showing: game ?? "" }, ctx);
					return null;
				},
				gameUrl: async ({ game }, ctx) => {
					await visible(game, ctx);
					return { url: await signedUrl(signIns, ctx, `${GAME_PATH}/${workspace}/${thing}/${game}`) };
				},
				voiceUrl: async (_args, ctx) => ({
					url: await signedUrl(signIns, ctx, `${ROOM_PATH}/${workspace}/${thing}`),
				}),
				reportErrors: async ({ game, errors }, ctx) => {
					await store.addErrors({ robot: thing, game, errors }, ctx);
					return null;
				},
				saveGame: async ({ game, title, emoji, html }, ctx) => ({
					game: await store.saveGame({ robot: thing, game: game ?? null, title, emoji, html }, ctx),
				}),
				editGame: async ({ game, oldText, newText }, ctx) => ({
					size: await store.editGame({ robot: thing, game, oldText, newText }, ctx),
				}),
				readGame: async ({ game }, ctx) => {
					const { title, emoji, html } = await visible(game, ctx);
					return { title, emoji, html };
				},
				undoGame: async ({ game }, ctx) => {
					await store.undoGame({ robot: thing, game }, ctx);
					return null;
				},
				gameErrors: async ({ game }, ctx) => ({ errors: await store.errors({ robot: thing, game }, ctx) }),
				setSettings: async (changes, ctx) => {
					const settings = { ...(await settingsNow(ctx)), ...defined(changes) };
					await store.setSettings({ robot: thing, settings }, ctx);
					return null;
				},
				renameGame: async ({ game, title, emoji }, ctx) => {
					await store.renameGame({ robot: thing, game, title, emoji: emoji ?? null }, ctx);
					return null;
				},
				hideGame: async ({ game, hidden }, ctx) => {
					await store.hideGame({ robot: thing, game, hidden }, ctx);
					return null;
				},
				removeGame: async ({ game }, ctx) => {
					await store.removeGame({ robot: thing, game }, ctx);
					return null;
				},
				voices: async (_args, ctx) => {
					const speech = await speechAt(workspace, ctx);
					return speech === undefined ? null : await fetchVoices(speech, ctx);
				},
			};
		},
		making: async ({ thing, workspace, input }, ctx) => {
			const store = await ctx.get(LabStore, {});
			await store.putRobot(
				{
					robot: thing,
					workspace,
					settings: {
						robot: input.robot,
						child: input.child,
						age: input.age,
						language: input.language,
						voice: input.voice,
						sources: input.sources,
					},
					startModel: input.model,
				},
				ctx,
			);
		},
		deleted: async (thing, ctx) => {
			await (await ctx.get(LabStore, {})).clearRobot({ robot: thing }, ctx);
		},
	});

	thingServer(host, SpeechKind, {
		implement: ({ thing, self }) => {
			const store = self.get(LabStore, {});
			const secrets = self.get(Secrets, {});
			const row = () => self.liveQuery(store.speeches.one, { speech: thing }, { first: 1 });
			return {
				url: () => self.derive([row()], ([{ rows }]) => rows[0]?.url ?? ""),
				tokenSet: () => self.derive([row()], ([{ rows }]) => (rows[0]?.token ?? "") !== ""),
				setUrl: async ({ url }, ctx) => {
					await store.setSpeech({ speech: thing, url: url.replace(/\/+$/, ""), token: null }, ctx);
					return null;
				},
				setToken: async ({ token }, ctx) => {
					const value = new TextEncoder().encode(token);
					try {
						const found = (await store.speeches.one.page({ speech: thing }, 1, ctx)).items[0];
						if (found === undefined) throw invalid("args", `gamelab: no speech service ${thing}`);
						if (found.token !== "") await secrets.replace({ thing, token: found.token, value }, ctx);
						else await store.setSpeech({ speech: thing, url: null, token: await secrets.put({ thing, value }, ctx) }, ctx);
					} finally {
						value.fill(0);
					}
					return null;
				},
				listVoices: async (_args, ctx) => {
					const found = (await store.speeches.one.page({ speech: thing }, 1, ctx)).items[0];
					return found === undefined ? null : await fetchVoices(found, ctx);
				},
			};
		},
		making: async ({ thing, workspace, input, by }, ctx) => {
			const token =
				input.attempt === undefined
					? ""
					: await putStaged(thing, take(input.attempt, by.kind === "person" ? by.person : undefined), ctx);
			await (await ctx.get(LabStore, {})).putSpeech({ speech: thing, workspace, url: input.url.replace(/\/+$/, ""), token }, ctx);
		},
		deleted: async (thing, ctx) => {
			await (await ctx.get(LabStore, {})).clearSpeech({ speech: thing }, ctx);
		},
	});

	contribute(host, gamelabPlugin.id("routes"), (self) => {
		self.contribute(Http, {
			routes: {
				[`GET ${GAME_PATH}/:workspace/:robot/:game`]: { handler: (request, ctx) => gamePage(request, ctx) },
			},
			// The lab's app shows a game in a frame of the page's own origin (the game's own CSP sandboxes it).
			csp: { "frame-src": ["'self'"] },
		});
	});
	serveVoice(host);
	serveSamples(host);
});

/** The staging's refusal of anyone but a person. */
const NOT_PERSON = deny("gamelab: only a person stages a token");

/** `token` put in Secrets for speech service `thing`: its handle. */
async function putStaged(thing: ThingId, token: string, ctx: Ctx): Promise<string> {
	const value = new TextEncoder().encode(token);
	try {
		return await (await ctx.get(Secrets, {})).put({ thing, value }, ctx);
	} finally {
		value.fill(0);
	}
}

/** The prompt plugin's AGENTS.md files kind (an override kind; not among `/v1`'s names). */
const AGENTS_FILES = "pi.prompt.agents-files" as KindName;

/**
 * Hides at `workspace` the nearest thing of `kind` coming down from above, as the server: for an override kind that
 * hides every one of its kind from above there and below. Safe to repeat: a hidden one is not shown again.
 */
async function hideFromAbove(workspace: WorkspaceId, kind: KindName, ctx: Ctx): Promise<void> {
	const things = await ctx.get(ThingsList, { workspace, kind, from: "" });
	const listed = await things.list.watch(ctx);
	const nearest = listed.value.rows.findLast((row) => row.from !== null && !row.hidden);
	await listed.stop();
	if (nearest === undefined) return;
	const hide = withTicks(await ctx.get(Workspace, { workspace }), "hide");
	if (hide === undefined) throw invalid("args", `gamelab: the server may not hide at ${workspace}`);
	await hide.hideThing({ thing: nearest.thing, shown: false }, ctx);
}

/** The settings of a robot whose row isn't there (never in a live lab; a deleted one's last holders). */
const FALLBACK_SETTINGS: LabSettings = {
	robot: "Robo",
	child: "",
	age: 0,
	language: "de",
	voice: null,
	sources: [...DEFAULT_SOURCES],
};

/** The fields of `changes` given (an absent one keeps the setting). */
function defined<T extends object>(changes: T): Partial<T> {
	return Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined)) as Partial<T>;
}

/** A single-use address of `path` for the calling sign-in. */
async function signedUrl(signIns: Reference<typeof SignIns>, ctx: Ctx, path: string): Promise<string> {
	const principal = ctx.principal as PiRoamPrincipal | undefined;
	if (principal?.kind !== "person" || principal.signIn === undefined)
		throw forbidden("gamelab: a game or the voice needs a person's sign-in");
	return (await signIns.urlToken({ signIn: principal.signIn, path }, ctx)).url;
}

/**
 * The game route's answer: the game's page for the person the request is signed in as (Play on the robot; a hidden
 * game only for one who configures), with its error relay and a controller's keys (`gamepad.ts`) first, under a CSP that sandboxes it to an opaque origin
 * (no cookies, storage or link of pi's), lets it load scripts, styles, fonts, images and sounds from the lab's allowed
 * hosts (and its own inline code, data: and blob:), and send nothing anywhere (`connect-src 'none'`, no forms, no
 * navigation of the page around it).
 */
async function gamePage(request: HttpRequest, ctx: Ctx): Promise<HttpResponse> {
	const { workspace, robot, game } = request.params;
	if (
		checkValue(WorkspaceId, workspace) !== undefined ||
		checkValue(RobotId, robot) !== undefined ||
		checkValue(GameId, game) !== undefined
	)
		return { kind: "html", status: 400, body: "" };
	let ref: Awaited<ReturnType<typeof holdRobot>>;
	try {
		ref = await holdRobot(ctx, workspace as WorkspaceId, robot as RobotId);
	} catch {
		return { kind: "html", status: 403, body: "" };
	}
	if (withTicks(ref, "play") === undefined) return { kind: "html", status: 403, body: "" };
	const store = await ctx.get(LabStore, {});
	const page = await store.page({ robot: robot as RobotId, game: game as GameId }, ctx);
	if (page === null || (page.hidden && withTicks(ref, "configure") === undefined))
		return { kind: "html", status: 404, body: "" };
	const settings = (await store.robots.one.page({ robot: robot as RobotId }, 1, ctx)).items[0]?.settings;
	return {
		kind: "html",
		body: withStart(page.html),
		headers: {
			...gameFrameHeaders(settings?.sources ?? [...DEFAULT_SOURCES], request.origin, request.framer),
			"Cache-Control": "no-store",
		},
	};
}

/** The robot as the request's person holds it. */
function holdRobot(ctx: Ctx, workspace: WorkspaceId, robot: RobotId) {
	return ctx.get(RobotKind.contract, { workspace, thing: robot });
}

/**
 * What a game's answer says of its frame: its CSP, framed by the page of `origin` and by the request's framer (the
 * Radius shell around the Pi's page: `frame-ancestors` is checked against every ancestor). With a framer,
 * `frame-ancestors` alone speaks (`X-Frame-Options` names no origin); without one, `SAMEORIGIN` replaces Chord's
 * default `DENY`, as the HTML widgets' frames do.
 */
export function gameFrameHeaders(
	hosts: readonly string[],
	origin: string,
	framer: string | undefined,
): Readonly<Record<string, string>> {
	if (framer === undefined) {
		return { "Content-Security-Policy": gameCsp(hosts, origin), "X-Frame-Options": "SAMEORIGIN" };
	}
	return { "Content-Security-Policy": gameCsp(hosts, `${origin} ${framer}`) };
}

/**
 * The game's CSP: an opaque-origin sandbox; loads from `hosts` (https), inline code, data: and blob:; sends nothing;
 * framed only by the origins of `ancestors`, the page's own named among them (a sandboxed document's own origin is
 * opaque, so `'self'` would match no frame and the browser would refuse it).
 */
function gameCsp(hosts: readonly string[], ancestors: string): string {
	const from = hosts.map((host) => `https://${host}`).join(" ");
	const loads = (extra: string) => `'self' ${extra} ${from}`.replace(/\s+/g, " ").trim();
	return [
		"sandbox allow-scripts allow-pointer-lock",
		"default-src 'none'",
		`script-src ${loads("'unsafe-inline' 'unsafe-eval' blob:")}`,
		`style-src ${loads("'unsafe-inline'")}`,
		`font-src ${loads("data:")}`,
		`img-src ${loads("data: blob:")}`,
		`media-src ${loads("data: blob:")}`,
		"connect-src 'none'",
		"worker-src blob:",
		"form-action 'none'",
		"base-uri 'none'",
		`frame-ancestors ${ancestors}`,
	].join("; ");
}

/** The script a game's page starts with: its errors posted to the lab's app (batched), nothing else. */
const RELAY = `<script>(() => {
	const lines = [];
	let timer;
	const send = (line) => {
		lines.push(String(line).slice(0, 2000));
		clearTimeout(timer);
		timer = setTimeout(() => parent.postMessage({ ${GAME_MESSAGE}: "errors", errors: lines.splice(0, 20) }, "*"), 300);
	};
	addEventListener("error", (event) => send(event.error?.stack ?? \`\${event.message} (\${event.filename}:\${event.lineno})\`));
	addEventListener("unhandledrejection", (event) => send(event.reason?.stack ?? String(event.reason)));
	addEventListener("securitypolicyviolation", (event) => send(\`Blocked by the lab's rules: \${event.violatedDirective} \${event.blockedURI}\`));
	const error = console.error.bind(console);
	console.error = (...args) => { send(args.map(String).join(" ")); error(...args); };
})();</script>`;

/** What each game's page starts with: the relay, then a controller's keys. */
const START = RELAY + GAMEPAD_KEYS;

/** `html` with `START` first: after `<head>` (or `<html>`), else before everything. */
function withStart(html: string): string {
	const head = /<head[^>]*>/i.exec(html) ?? /<html[^>]*>/i.exec(html);
	if (head === null) return START + html;
	const at = head.index + head[0].length;
	return html.slice(0, at) + START + html.slice(at);
}

