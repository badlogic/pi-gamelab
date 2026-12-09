// The lab's app (`demo.gamelab.app`, which a lab opens with): by the reader's role at the lab. A reader who configures
// the robot (Editor at the lab: the parent) gets the parent view, with pi's chrome around it: the robot's session as
// its own view (the transcript and composer: what the child said, what the robot did, its tool cards) beside the
// games (desktop) or under tabs (phone), each game with Play, Rename, Undo, Hidden and Delete; ⚙ opens the lab's
// Settings face; "View as child" shows the robot. Anyone else (the child, a Participant) gets the robot alone, the
// whole page, no chrome (`chrome: "app"`, `useChrome`).

import { Stack, Text } from "@earendil-works/elanor-react";
import { checkValue, SessionView, type WorkspaceId, withTicks } from "@earendil-works/p4/v1";
import {
	ActionRow,
	ArrowBackIcon,
	Settings,
	type Target,
	ThingTitle,
	useViewOrder,
	WorkspaceTitle,
	type AppProps,
	AppCannotShow,
	HostedView,
	RowList,
	RowNote,
	type RouteShape,
	SettingsIcon,
	SwitchRow,
	useAction,
	useChrome,
	useMessages,
	useNarrowViewport,
	useThing,
	useThings,
	useViewHost,
	useWatch,
	ValueRow,
} from "@earendil-works/p4/v1/web";
import { IconButton, Button } from "@earendil-works/elanor-react";
import { type ReactNode, useEffect, useState } from "react";
import { type Configure, GameId, type GameRow, LabApp, type RobotId, RobotKind } from "./contract.ts";
import { AutosaveRow } from "./autosave-row.tsx";
import { GameFrame } from "./game-frame.tsx";
import { KidView } from "./kid-view.tsx";
import styles from "./lab.module.css";
import { messages } from "./plugin.ts";

/**
 * The app's piece, each visible step one history entry: the parent view (`main`, its segments the hosted session
 * view's), the focus's Settings face (`~settings`, the app's Settings piece), "View as child" (`~child`), a game the
 * parent plays (`~game/<id>`). The phone's Transcript and Games tabs are no step (state).
 */
export type LabRoute =
	| { readonly kind: "main" }
	| { readonly kind: "settings" }
	| { readonly kind: "child" }
	| { readonly kind: "game"; readonly game: GameId };

/** The piece showing the focus's Settings face (`appView`'s `settings`). */
export const LAB_SETTINGS: LabRoute = { kind: "settings" };

/** The parent view. */
const MAIN: LabRoute = { kind: "main" };

export const labRoute: RouteShape<LabRoute> = {
	parse: (segments) => {
		const [first, id, ...rest] = segments;
		if (first === "~settings") return segments.length === 1 ? { value: LAB_SETTINGS, inner: [] } : undefined;
		if (first === "~child") return segments.length === 1 ? { value: { kind: "child" }, inner: [] } : undefined;
		if (first === "~game")
			return id === undefined || checkValue(GameId, id) !== undefined || rest.length > 0
				? undefined
				: { value: { kind: "game", game: id as GameId }, inner: [] };
		return { value: MAIN, inner: segments };
	},
	format: (value) => (value.kind === "main" ? [] : value.kind === "game" ? ["~game", value.game] : [`~${value.kind}`]),
};

/** The app's route, as its parts get it. */
type Route = AppProps<LabRoute>["route"];

/** Back one step: the browser's Back where the page has one, else to the parent view (a link opened cold). */
function stepBack(route: Route): void {
	const navigation = (globalThis as { navigation?: { canGoBack?: boolean } }).navigation;
	if (navigation?.canGoBack === true) history.back();
	else route.replace(MAIN);
}

/** The lab's app. */
export function LabAppView({ root, focus, route }: AppProps<LabRoute>) {
	if (root === null) return <NoLab focus={focus} />;
	return <Lab focus={focus} lab={root} route={route} />;
}

/** No lab on the path (the app named at home, or picked elsewhere): the chrome, and where to go. */
function NoLab({ focus }: { readonly focus: AppProps<LabRoute>["focus"] }) {
	const { t } = useMessages(messages);
	// One component of the app says what the chrome does at a time: this one, the loading one, or the robot's.
	useChrome(true);
	return focus === null ? <Text>{t("notALab")}</Text> : <AppCannotShow app={LabApp} target={focus} />;
}

/** The lab `lab`: its robot, found among its things. */
function Lab({
	lab,
	focus,
	route,
}: {
	readonly lab: WorkspaceId;
	readonly focus: Target | null;
	readonly route: Route;
}) {
	const things = useThings(lab, { kind: RobotKind });
	const robot = things.kind === "ready" ? things.rows.find((row) => row.kind === RobotKind.name)?.thing : undefined;
	if (robot === undefined) return <Hidden />;
	return <Robot focus={focus} lab={lab} robot={robot as RobotId} route={route} />;
}

/** Nothing, the chrome hidden: while the robot loads. */
function Hidden() {
	useChrome(false);
	return null;
}

/** The robot's screen for the reader: the parent view for one who configures it, else the child's. */
function Robot({
	lab,
	robot,
	focus,
	route,
}: {
	readonly lab: WorkspaceId;
	readonly robot: RobotId;
	readonly focus: Target | null;
	readonly route: Route;
}) {
	const held = useThing(RobotKind, lab, robot, { follow: ["games"] });
	const ref = held.kind === "ready" ? held.ref : undefined;
	const play = ref === undefined ? undefined : withTicks(ref, "play");
	const configure = ref === undefined ? undefined : withTicks(ref, "configure");
	const session = useWatch(play?.session) ?? null;
	// "View as child" is a step of the parent's (`~child`); the child sees the robot whatever the piece says.
	const asChild = route.value.kind === "child";
	const parent = configure !== undefined && !asChild;
	useChrome(parent);
	if (play === undefined) return null;
	// The child sees the robot whatever the address names; the parent also what the lab's Settings opened.
	if (!parent) return <KidView onParent={configure === undefined ? undefined : () => stepBack(route)} play={play} />;
	if (route.value.kind === "settings")
		return <Focused lab={lab} route={route} settings target={focus ?? { kind: "workspace", workspace: lab }} />;
	const labScreen =
		focus === null || (focus.kind === "workspace" && (focus.workspace === lab || focus.workspace === session));
	if (!labScreen) return <Focused lab={lab} route={route} target={focus} />;
	return <ParentView configure={configure} lab={lab} onChild={() => route.go({ kind: "child" })} route={route} />;
}

/**
 * Another target the lab's app is addressed at (a thing the lab's Settings opened: Pi's Speech service, the Robot
 * rules): its own view by the view order, hosted, else its Settings face, under a header naming it with a way back.
 */
function Focused({
	lab,
	target: asked,
	route,
	settings = false,
}: {
	readonly lab: WorkspaceId;
	readonly target: Target;
	/** Its Settings face (the `~settings` piece), whatever its views. */
	readonly settings?: boolean;
	readonly route: Route;
}) {
	const { t } = useMessages(messages);
	const host = useViewHost();
	const target = usePlaced(asked, lab);
	const pick = useViewOrder(target, { where: "tab" });
	const back = () => {
		// Back as the browser's: where the reader came from (the lab, its Settings); a link opened cold goes to the lab.
		const navigation = (globalThis as { navigation?: { canGoBack?: boolean } }).navigation;
		if (navigation?.canGoBack === true) history.back();
		else host.openTarget({ kind: "workspace", workspace: lab });
	};
	let body: ReactNode = null;
	if (settings && (target.kind === "workspace" || target.kind === "thing"))
		body = <Settings target={target} titled="host" />;
	else if (pick.kind === "view")
		body = (
			<HostedView
				onPiece={(piece, how) => (how === "push" ? route.go(MAIN, piece) : route.replace(MAIN, piece))}
				piece={route.inner}
				target={target}
				view={pick.shown.entry.view}
			/>
		);
	else if (pick.kind === "settings" && (target.kind === "workspace" || target.kind === "thing"))
		body = <Settings target={target} titled="host" />;
	else if (pick.kind !== "loading") body = <RowNote>{t("notAvailable")}</RowNote>;
	return (
		<div className={styles.parent} data-focused={target.kind === "thing" ? target.thing : target.kind}>
			<div className={styles.head}>
				<IconButton aria-label={t("back")} data-focused-back="" hierarchy="tertiary" onClick={back}>
					<ArrowBackIcon />
				</IconButton>
				<h2>
					{target.kind === "thing" ? (
						<ThingTitle thing={target.thing} workspace={target.workspace} />
					) : target.kind === "workspace" ? (
						<WorkspaceTitle workspace={target.workspace} />
					) : null}
				</h2>
			</div>
			<div className={styles.focusedBody}>{body}</div>
		</div>
	);
}



/**
 * `target` where it lives: a thing coming down to the lab (Pi's Speech service) is shown as seen from its own place,
 * so its Settings are editable there for a reader who may (from the lab they are read only); anything else as asked.
 */
function usePlaced(target: Target, lab: WorkspaceId): Target {
	// One list either way (hooks run unconditionally): the lab's, which the parent's view holds already.
	const things = useThings(target.kind === "thing" ? target.workspace : lab);
	if (target.kind !== "thing" || things.kind !== "ready") return target;
	const from = things.rows.find((row) => row.thing === target.thing)?.from ?? null;
	return from === null ? target : { ...target, workspace: from };
}

/** The parent's view: the session beside the games, ⚙ and "View as child". */
function ParentView({
	lab,
	configure,
	onChild,
	route,
}: {
	readonly lab: WorkspaceId;
	readonly configure: Configure;
	readonly onChild: () => void;
	readonly route: Route;
}) {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const host = useViewHost();
	const session = useWatch(configure.session) ?? null;
	const [tab, setTab] = useState<"transcript" | "games">("transcript");
	// The game played (`~game/<id>`) as it is now: a change while it is open loads it again.
	const list = useWatch(configure.games);
	const playingId = route.value.kind === "game" ? route.value.game : undefined;
	const playing = playingId === undefined ? undefined : list?.rows.find((row) => row.game === playingId);
	// A game gone (deleted) while shown: back to the parent view, in place.
	const gone = playingId !== undefined && list !== undefined && playing === undefined;
	useEffect(() => {
		if (gone) route.replace(MAIN);
	}, [gone, route]);
	const transcript =
		session === null ? (
			<RowNote>{t("noSession")}</RowNote>
		) : (
			<HostedView
				onPiece={(piece, how) => (how === "push" ? route.go(MAIN, piece) : route.replace(MAIN, piece))}
				piece={route.inner}
				target={{ kind: "workspace", workspace: session }}
				view={SessionView}
			/>
		);
	const games = <Games configure={configure} onPlay={(game) => route.go({ kind: "game", game: game.game })} />;
	return (
		<div className={styles.parent} data-parent="">
			<div className={styles.head}>
				<h2>{t("lab")}</h2>
				<Button data-view-as-child="" hierarchy="secondary" onClick={onChild}>
					{t("viewAsChild")}
				</Button>
				<IconButton
					aria-label={t("settings")}
					data-lab-settings=""
					hierarchy="tertiary"
					onClick={() => host.openTarget({ kind: "workspace", workspace: lab }, { kind: "settings" })}
				>
					<SettingsIcon />
				</IconButton>
			</div>
			{narrow ? (
				<>
					<div className={styles.tabs} role="tablist">
						<button aria-selected={tab === "transcript"} onClick={() => setTab("transcript")} role="tab" type="button">
							{t("transcript")}
						</button>
						<button aria-selected={tab === "games"} data-games-tab="" onClick={() => setTab("games")} role="tab" type="button">
							{t("games")}
						</button>
					</div>
					<div className={tab === "transcript" ? styles.transcript : styles.games}>{tab === "transcript" ? transcript : games}</div>
				</>
			) : (
				<div className={styles.columns}>
					<div className={styles.transcript}>{transcript}</div>
					<div className={styles.games}>{games}</div>
				</div>
			)}
			{playing === undefined ? null : (
				<div className={styles.parentPlayer} data-parent-player={playing.game}>
					<button className={styles.back} data-close-player="" onClick={() => stepBack(route)} type="button">
						✕
					</button>
					<GameFrame game={playing.game} player={configure} revision={playing.updatedAt} title={playing.title} />
				</div>
			)}
		</div>
	);
}

/** The games as rows; the one opened shows its actions under it. */
function Games({ configure, onPlay }: { readonly configure: Configure; readonly onPlay: (game: GameRow) => void }) {
	const { t } = useMessages(messages);
	const list = useWatch(configure.games);
	const [open, setOpen] = useState<GameId | undefined>(undefined);
	const action = useAction();
	if (list === undefined) return null;
	return (
		<Stack gap="small">
			<RowList data={{ "data-games": "" }}>
				{list.rows.length === 0 ? <RowNote>{t("gamesNone")}</RowNote> : null}
				{list.rows.map((game) => (
					<ValueRow
						data={{ "data-game-row": game.game }}
						key={game.game}
						label={`${game.emoji}  ${game.title}`}
						onChoose={() => setOpen(open === game.game ? undefined : game.game)}
						value={game.hidden ? t("hide") : t("size", Math.max(1, Math.round(game.size / 1024)))}
					/>
				))}
				{list.moreAfter ? <ActionRow label={t("more")} onChoose={() => action.run((ctx) => configure.more(ctx))} /> : null}
			</RowList>
			{open === undefined ? null : (
				<GameActions
					configure={configure}
					game={list.rows.find((row) => row.game === open)}
					onDone={() => setOpen(undefined)}
					onPlay={onPlay}
				/>
			)}
			{action.error === undefined ? null : <Text role="alert">{action.error}</Text>}
		</Stack>
	);
}

/** One game's actions: Play, its title, Undo, Hidden from the child, Delete. */
function GameActions({
	configure,
	game,
	onPlay,
	onDone,
}: {
	readonly configure: Configure;
	readonly game: GameRow | undefined;
	readonly onPlay: (game: GameRow) => void;
	readonly onDone: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction();
	const [asking, setAsking] = useState(false);
	if (game === undefined) return null;
	return (
		<RowList data={{ "data-game-actions": game.game }}>
			<ActionRow label={`${t("play")}  ${game.emoji}`} onChoose={() => onPlay(game)} />
			<AutosaveRow
				label={t("title")}
				save={(title, ctx) => configure.renameGame({ game: game.game, title }, ctx)}
				value={game.title}
			/>
			{game.undo ? (
				<ActionRow label={t("undo")} onChoose={() => action.run((ctx) => configure.undoGame({ game: game.game }, ctx))} />
			) : null}
			<SwitchRow
				checked={game.hidden}
				label={t("hide")}
				onChange={(hidden) => action.run((ctx) => configure.hideGame({ game: game.game, hidden }, ctx))}
			/>
			{asking ? (
				<ActionRow
					danger
					label={t("deleteAsk", game.title)}
					onChoose={() =>
						action.run(async (ctx) => {
							await configure.removeGame({ game: game.game }, ctx);
							onDone();
						})
					}
				/>
			) : (
				<ActionRow danger label={t("delete")} onChoose={() => setAsking(true)} />
			)}
			{action.error === undefined ? null : <RowNote>{action.error}</RowNote>}
		</RowList>
	);
}

