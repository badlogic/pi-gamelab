// The game lab's store on the server (`LabStore`): one row per robot (its lab, its session, its settings, the game
// on the child's screen, the model its session starts with), one row per game (its page, the page before its last
// change, whether the child sees it, the errors it reported), and one row per speech service (its address and its
// token's handle in Secrets). Keyed by the things' ids (the things themselves are the things layer's). Server code of
// this plugin only: it checks no caller (the things layer admits them).

import {
	and,
	arr,
	bool,
	EpochMs,
	epochNow,
	epochPlus,
	eq,
	type FacetHost,
	int,
	invalid,
	json,
	lt,
	method,
	NO_TIME,
	nul,
	obj,
	type PiRoamPrincipal,
	queries,
	query,
	str,
	type Tx,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ModelChoiceOrNull } from "@earendil-works/pi-roam/v1/sessions";
import { ERRORS_MAX, ErrorLine, GameId, LabSettings, RobotId } from "./contract.ts";
import { gamelabPlugin } from "./plugin.ts";

/** A game's id as a column holds it (a column takes no bounds; `GameId` checks them where ids come in). */
const GameColumn = str<GameId>();

/** A robot as stored: `session` and `showing` are `""` for none (index and key columns are never optional). */
const StoredRobot = obj({
	robot: RobotId,
	workspace: WorkspaceId,
	session: str(),
	showing: str(),
	settings: LabSettings,
	startModel: ModelChoiceOrNull,
});

/** A game as lists read it: no page. */
const StoredGame = obj({
	game: GameId,
	title: str(),
	emoji: str(),
	hidden: bool(),
	size: int(),
	undo: bool(),
	updatedAt: EpochMs,
});

/** A game's newest error lines (at most `ERRORS_MAX`), as its `errors` column keeps them. */
const ErrorLines = obj({ lines: arr(ErrorLine) });

/** A speech service as stored: `token` is its secret's handle in Secrets, `""` while none is set. */
const StoredSpeech = obj({ speech: str(), workspace: WorkspaceId, url: str(), token: str() });

/** Why a write was refused, for the agent (English) and people (a message). */
function refused(text: string) {
	return invalid("args", `gamelab: ${text}`);
}

export const LabStore = gamelabPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		robots: queries(StoredRobot, { one: obj({ robot: RobotId }), inWorkspace: obj({ workspace: WorkspaceId }) }),
		games: queries(StoredGame, { ofRobot: obj({ robot: RobotId }), before: obj({ robot: RobotId, before: EpochMs }) }),
		speeches: queries(StoredSpeech, { one: obj({ speech: str() }), inWorkspace: obj({ workspace: WorkspaceId }) }),
		putRobot: method(
			obj({ robot: RobotId, workspace: WorkspaceId, settings: LabSettings, startModel: ModelChoiceOrNull }),
		),
		setSession: method(obj({ robot: RobotId, session: str() })),
		setShowing: method(obj({ robot: RobotId, showing: str() })),
		setSettings: method(obj({ robot: RobotId, settings: LabSettings })),
		clearRobot: method(obj({ robot: RobotId })),
		saveGame: method(
			obj({ robot: RobotId, game: union([GameId, nul()]), title: str(), emoji: str(), html: str() }),
			GameId,
		),
		editGame: method(obj({ robot: RobotId, game: GameId, oldText: str(), newText: str() }), int()),
		undoGame: method(obj({ robot: RobotId, game: GameId })),
		page: method(
			obj({ robot: RobotId, game: GameId }),
			union([obj({ title: str(), emoji: str(), html: str(), hidden: bool() }), nul()]),
		),
		renameGame: method(obj({ robot: RobotId, game: GameId, title: str(), emoji: union([str(), nul()]) })),
		hideGame: method(obj({ robot: RobotId, game: GameId, hidden: bool() })),
		removeGame: method(obj({ robot: RobotId, game: GameId })),
		addErrors: method(obj({ robot: RobotId, game: GameId, errors: arr(ErrorLine) })),
		errors: method(obj({ robot: RobotId, game: GameId }), arr(str())),
		clearErrors: method(obj({ robot: RobotId, game: GameId })),
		putSpeech: method(obj({ speech: str(), workspace: WorkspaceId, url: str(), token: str() })),
		setSpeech: method(obj({ speech: str(), url: union([str(), nul()]), token: union([str(), nul()]) })),
		clearSpeech: method(obj({ speech: str() })),
	},
});

/** One row per robot. Index `by_workspace`: a lab's robot (one per lab). */
const Robots = gamelabPlugin.table("robots", {
	version: 1,
	columns: {
		robot: RobotId,
		workspace: WorkspaceId,
		session: str(),
		showing: str(),
		settings: json(LabSettings, { version: 1 }),
		startModel: json(ModelChoiceOrNull, { version: 1 }),
	},
	key: ["robot"],
	indexes: { by_workspace: ["workspace"] },
});

/** One row per game. Index `by_time`: a robot's games, the last changed first. */
const Games = gamelabPlugin.table("games", {
	version: 1,
	columns: {
		robot: RobotId,
		game: GameColumn,
		title: str(),
		emoji: str(),
		html: str(),
		/** The page before the last change; `""`: none. */
		previous: str(),
		hidden: bool(),
		size: int(),
		undo: bool(),
		updatedAt: EpochMs,
		errors: json(ErrorLines, { version: 1 }),
	},
	key: ["robot", "game"],
	indexes: { by_time: ["robot", "updatedAt"] },
});

/** One row per speech service. Index `by_workspace`: the one at a place. */
const Speeches = gamelabPlugin.table("speeches", {
	version: 1,
	columns: { speech: str(), workspace: WorkspaceId, url: str(), token: str() },
	key: ["speech"],
	indexes: { by_workspace: ["workspace"] },
});


/** Serves `LabStore` on `host`. */
export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(LabStore, (_params, self) => {
		const robots = self.table(Robots);
		const games = self.table(Games);
		const speeches = self.table(Speeches);
		/** When a game changed now is: now, or just after the robot's last change (`updatedAt` unique per robot). */
		const nextAt = async (tx: Tx, robot: RobotId): Promise<EpochMs> => {
			const last = query(Games)
				.where((row) => eq(row.robot, robot))
				.orderBy((row) => row.updatedAt, "desc");
			const [newest] = (await tx.page(games, last, 1)).items;
			const after = epochPlus(newest?.updatedAt ?? NO_TIME, 1);
			const now = epochNow();
			return now > after ? now : after;
		};
		const must = async (tx: Tx, robot: RobotId, game: GameId) => {
			const row = await tx.get(games, { robot, game });
			if (row === undefined) throw refused(`no game ${game}`);
			return row;
		};
		const robotRow = async (tx: Tx, robot: RobotId) => {
			const row = await tx.get(robots, { robot });
			if (row === undefined) throw refused(`no robot ${robot}`);
			return row;
		};
		return {
			robots: self.queries(
				robots,
				{
					map: ({ robot, workspace, session, showing, settings, startModel }) => ({
						robot,
						workspace,
						session,
						showing,
						settings,
						startModel,
					}),
					reads: ["robot", "workspace", "session", "showing", "settings", "startModel"],
				},
				{
					// The key.
					one: ({ robot }: { robot: RobotId }) => query(Robots).where((row) => eq(row.robot, robot)),
					// Index `by_workspace`.
					inWorkspace: ({ workspace }: { workspace: WorkspaceId }) =>
						query(Robots).where((row) => eq(row.workspace, workspace)),
				},
			),
			games: self.queries(
				games,
				{
					map: ({ game, title, emoji, hidden, size, undo, updatedAt }) => ({
						game,
						title,
						emoji,
						hidden,
						size,
						undo,
						updatedAt,
					}),
					reads: ["game", "title", "emoji", "hidden", "size", "undo", "updatedAt"],
				},
				{
					// Index `by_time`, the last changed first.
					ofRobot: ({ robot }: { robot: RobotId }) =>
						query(Games)
							.where((row) => eq(row.robot, robot))
							.orderBy((row) => row.updatedAt, "desc"),
					// Index `by_time`: those changed before `before`, the last changed first.
					before: ({ robot, before }: { robot: RobotId; before: EpochMs }) =>
						query(Games)
							.where((row) => and(eq(row.robot, robot), lt(row.updatedAt, before)))
							.orderBy((row) => row.updatedAt, "desc"),
				},
			),
			speeches: self.queries(
				speeches,
				{
					map: ({ speech, workspace, url, token }) => ({ speech, workspace, url, token }),
					reads: ["speech", "workspace", "url", "token"],
				},
				{
					// The key.
					one: ({ speech }: { speech: string }) => query(Speeches).where((row) => eq(row.speech, speech)),
					// Index `by_workspace`.
					inWorkspace: ({ workspace }: { workspace: WorkspaceId }) =>
						query(Speeches).where((row) => eq(row.workspace, workspace)),
				},
			),
			putRobot: ({ robot, workspace, settings, startModel }, ctx) =>
				self.tx(async (tx) => {
					tx.put(robots, { robot, workspace, session: "", showing: "", settings, startModel });
					return null;
				}, ctx),
			setSession: ({ robot, session }, ctx) =>
				self.tx(async (tx) => {
					await robotRow(tx, robot);
					tx.update(robots, { robot }, { session });
					return null;
				}, ctx),
			setShowing: ({ robot, showing }, ctx) =>
				self.tx(async (tx) => {
					await robotRow(tx, robot);
					tx.update(robots, { robot }, { showing });
					return null;
				}, ctx),
			setSettings: ({ robot, settings }, ctx) =>
				self.tx(async (tx) => {
					await robotRow(tx, robot);
					tx.update(robots, { robot }, { settings });
					return null;
				}, ctx),
			clearRobot: ({ robot }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(games, (row) => eq(row.robot, robot));
					tx.delete(robots, { robot });
					return null;
				}, ctx),
			saveGame: ({ robot, game, title, emoji, html }, ctx) =>
				self.tx(async (tx) => {
					await robotRow(tx, robot);
					const updatedAt = await nextAt(tx, robot);
					if (game === null) {
						const made = crypto.randomUUID().slice(0, 8) as GameId;
						tx.put(games, {
							robot,
							game: made,
							title,
							emoji,
							html,
							previous: "",
							hidden: false,
							size: html.length,
							undo: false,
							updatedAt,
							errors: { lines: [] },
						});
						return made;
					}
					const row = await must(tx, robot, game);
					tx.update(
						games,
						{ robot, game },
						{ title, emoji, html, previous: row.html, size: html.length, undo: true, updatedAt },
					);
					return game;
				}, ctx),
			editGame: ({ robot, game, oldText, newText }, ctx) =>
				self.tx(async (tx) => {
					const row = await must(tx, robot, game);
					const at = row.html.indexOf(oldText);
					if (at < 0) throw refused(`oldText isn't in game ${game}: read it again (readGame) and copy it exactly`);
					if (row.html.indexOf(oldText, at + 1) >= 0)
						throw refused(`oldText is in game ${game} more than once: give more of the text around it`);
					const html = row.html.slice(0, at) + newText + row.html.slice(at + oldText.length);
					tx.update(
						games,
						{ robot, game },
						{ html, previous: row.html, size: html.length, undo: true, updatedAt: await nextAt(tx, robot) },
					);
					return html.length;
				}, ctx),
			undoGame: ({ robot, game }, ctx) =>
				self.tx(async (tx) => {
					const row = await must(tx, robot, game);
					if (row.previous === "") throw refused(`game ${game} has no change to undo`);
					tx.update(
						games,
						{ robot, game },
						{
							html: row.previous,
							previous: "",
							size: row.previous.length,
							undo: false,
							updatedAt: await nextAt(tx, robot),
						},
					);
					return null;
				}, ctx),
			page: ({ robot, game }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(games, { robot, game });
					return row === undefined
						? null
						: { title: row.title, emoji: row.emoji, html: row.html, hidden: row.hidden };
				}, ctx),
			renameGame: ({ robot, game, title, emoji }, ctx) =>
				self.tx(async (tx) => {
					const row = await must(tx, robot, game);
					tx.update(games, { robot, game }, { title, emoji: emoji ?? row.emoji });
					return null;
				}, ctx),
			hideGame: ({ robot, game, hidden }, ctx) =>
				self.tx(async (tx) => {
					await must(tx, robot, game);
					tx.update(games, { robot, game }, { hidden });
					return null;
				}, ctx),
			removeGame: ({ robot, game }, ctx) =>
				self.tx(async (tx) => {
					await must(tx, robot, game);
					tx.delete(games, { robot, game });
					const owner = await tx.get(robots, { robot });
					if (owner?.showing === game) tx.update(robots, { robot }, { showing: "" });
					return null;
				}, ctx),
			addErrors: ({ robot, game, errors }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(games, { robot, game });
					if (row === undefined) return null;
					const lines = [...row.errors.lines, ...errors].slice(-ERRORS_MAX);
					tx.update(games, { robot, game }, { errors: { lines } });
					return null;
				}, ctx),
			errors: ({ robot, game }, ctx) =>
				self.tx(async (tx) => (await must(tx, robot, game)).errors.lines, ctx),
			clearErrors: ({ robot, game }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(games, { robot, game })) !== undefined)
						tx.update(games, { robot, game }, { errors: { lines: [] } });
					return null;
				}, ctx),
			putSpeech: ({ speech, workspace, url, token }, ctx) =>
				self.tx(async (tx) => {
					tx.put(speeches, { speech, workspace, url, token });
					return null;
				}, ctx),
			setSpeech: ({ speech, url, token }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(speeches, { speech });
					if (row === undefined) throw refused(`no speech service ${speech}`);
					tx.update(speeches, { speech }, { url: url ?? row.url, token: token ?? row.token });
					return null;
				}, ctx),
			clearSpeech: ({ speech }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(speeches, { speech });
					return null;
				}, ctx),
		};
	});
}

