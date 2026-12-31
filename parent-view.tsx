// The parent's view of a lab: one title row (the lab's name, renamed in its Settings face's head; the robot, the child
// and the language under it; View as child; the gear to the lab's Settings), the robot's chat (the session's own view,
// hosted) and two tabs, Games and Robot: beside the chat on a desktop, on a phone three tabs with the chat, each tab a
// history step. A game played (`~game/<id>`) fills the main area under a bar with Back, Show on the child's screen,
// Start again and its sheet. The view insets itself (Elanor's `Container`): an app draws the main area to its edges.

import { Button, Container, IconButton, Tabs } from "@earendil-works/elanor-react";
import { SessionView } from "@earendil-works/pi-roam/v1/transcript";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ArrowBackIcon,
	ComputerIcon,
	HostedView,
	MoreHorizIcon,
	RestartAltIcon,
	RowNote,
	SettingsIcon,
	SmartToyIcon,
	TitleRow,
	useAction,
	useLinks,
	useMessages,
	useNarrowViewport,
	useWorkspace,
	VisibilityIcon,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import type { GameId, GameRow, LabSettings, RobotId } from "./contract.ts";
import { GameFrame } from "./game-frame.tsx";
import { GameSheet, GamesPanel } from "./games-panel.tsx";
import { type LabAt, type LabTab, labRoute, MAIN, tabRoute } from "./lab-route.ts";
import styles from "./lab.module.css";
import { messages } from "./plugin.ts";
import type { Configure, RobotHeld } from "./robot-held.ts";
import { RobotPanel } from "./robot-panel.tsx";
import { LANGUAGES } from "./robot-settings.tsx";

/** The parent's view of the lab `at.lab`, its robot `robot` held (`held`) with Configure (`configure`). */
export function ParentView({
	at,
	held,
	configure,
	robot,
}: {
	readonly at: LabAt;
	readonly held: RobotHeld;
	readonly configure: Configure;
	readonly robot: RobotId;
}) {
	const { lab, route } = at;
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const { settings, games: list } = held.data;
	const session = held.data.session ?? null;
	const [sheet, setSheet] = useState<GameId | undefined>(undefined);
	// The game played (`~game/<id>`) as it is now: a change while it is open loads it again.
	const playingId = route.value.kind === "game" ? route.value.game : undefined;
	const playing = playingId === undefined ? undefined : list.rows.find((row) => row.game === playingId);
	// A game gone (deleted) while shown: back to the parent view, in place.
	const gone = playingId !== undefined && playing === undefined;
	useEffect(() => {
		if (gone) route.replace(MAIN);
	}, [gone, route]);
	const tab: LabTab = route.value.kind === "main" ? route.value.tab : "chat";
	// On a phone a tab is a screen of its own, a step; on a desktop Games and Robot sit beside the chat, a pick in place.
	const pick = (next: LabTab) => {
		if (next === tab) return;
		if (narrow) route.go(tabRoute(next));
		else route.replace(tabRoute(next), route.inner);
	};
	const links = useLinks();
	// A game played is the lab app's own piece: the link stays in the app.
	const gameHref = useCallback(
		(game: GameId) =>
			links.href({ kind: "workspace", workspace: lab }, { kind: "piece", piece: labRoute.format({ kind: "game", game }) }),
		[links, lab],
	);
	const onMore = useCallback((game: GameId) => setSheet(game), []);
	const chat =
		session === null ? (
			<RowNote>{t("noSession")}</RowNote>
		) : (
			<HostedView
				onPiece={(piece, how) => (how === "push" ? route.go(route.value, piece) : route.replace(route.value, piece))}
				piece={route.inner}
				target={{ kind: "workspace", workspace: session }}
				view={SessionView}
			/>
		);
	const games = <GamesPanel configure={configure} gameHref={gameHref} held={held} onMore={onMore} />;
	const robotPanel = <RobotPanel child={settings.child} lab={lab} play={configure} robot={robot} />;
	const sheetGame = sheet === undefined ? undefined : list.rows.find((row) => row.game === sheet);
	return (
		<Container className={styles.parent} data-parent="" width="full">
			<LabTitle lab={lab} narrow={narrow} onChild={() => route.go({ kind: "child" })} settings={settings} />
			{narrow ? (
				<Tabs.Root className={styles.phoneTabs} onValueChange={(value) => pick(value as LabTab)} value={tab}>
					<TabList narrow tabs={["chat", "games", "robot"]} />
					{/* One panel, its content the tab's: a panel per tab lingers a frame beside the next, which jumps. */}
					<Tabs.Panel className={tab === "chat" ? styles.chat : styles.panel} value={tab}>
						{tab === "chat" ? chat : tab === "games" ? games : robotPanel}
					</Tabs.Panel>
				</Tabs.Root>
			) : (
				<div className={styles.columns}>
					<div className={styles.chat}>{chat}</div>
					<Tabs.Root className={styles.side} onValueChange={(value) => pick(value as LabTab)} value={tab === "robot" ? "robot" : "games"}>
						<TabList narrow={false} tabs={["games", "robot"]} />
						<Tabs.Panel className={styles.panel} value={tab === "robot" ? "robot" : "games"}>
							{tab === "robot" ? robotPanel : games}
						</Tabs.Panel>
					</Tabs.Root>
				</div>
			)}
			{playing === undefined ? null : (
				<Player
					child={settings.child}
					configure={configure}
					game={playing}
					held={held}
					narrow={narrow}
					onBack={() => route.replace(narrow ? GAMES : MAIN)}
					onMore={onMore}
				/>
			)}
			{sheetGame === undefined ? null : (
				<GameSheet
					child={settings.child}
					configure={configure}
					game={sheetGame}
					onClose={() => setSheet(undefined)}
					onPlay={() => route.go({ kind: "game", game: sheetGame.game })}
				/>
			)}
		</Container>
	);
}

/**
 * Where a game played goes up to: the screen it was played from, the Games tab on a phone, the parent view (Games beside
 * the chat) on a desktop; the entry below it where that is the screen it came from.
 */
const GAMES = tabRoute("games");

/** The tabs' list: each tab's name, Games with how many there are. */
function TabList({ tabs, narrow }: { readonly tabs: readonly LabTab[]; readonly narrow: boolean }) {
	const { t } = useMessages(messages);
	const label: Record<LabTab, string> = { chat: t("chat"), games: t("games"), robot: t("robotTab") };
	return (
		<Tabs.List className={narrow ? styles.tabsFill : undefined}>
			{tabs.map((tab) => (
				<Tabs.Tab data-games-tab={tab === "games" ? "" : undefined} data-lab-tab={tab} key={tab} value={tab}>
					{label[tab]}
				</Tabs.Tab>
			))}
			<Tabs.Indicator />
		</Tabs.List>
	);
}

/** The lab's title row: its name, the robot, the child and the language, View as child, the gear (where it is renamed). */
function LabTitle({
	lab,
	settings,
	narrow,
	onChild,
}: {
	readonly lab: WorkspaceId;
	readonly settings: LabSettings;
	readonly narrow: boolean;
	readonly onChild: () => void;
}) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const hold = useWorkspace(lab, INFO);
	const name = hold.kind === "ready" ? hold.held.data.info.name : "";
	const language = LANGUAGES.find((each) => each.value === settings.language)?.label ?? settings.language;
	return (
		<TitleRow
			actions={
				<>
					{narrow ? (
						<IconButton aria-label={t("viewAsChild")} data-view-as-child="" hierarchy="tertiary" onClick={onChild}>
							<VisibilityIcon />
						</IconButton>
					) : (
						<Button data-view-as-child="" hierarchy="secondary" iconStart={<VisibilityIcon />} onClick={onChild}>
							{t("viewAsChild")}
						</Button>
					)}
					<IconButton
						aria-label={t("settings")}
						data-lab-settings=""
						hierarchy="tertiary"
						onClick={() => links.open({ kind: "workspace", workspace: lab }, { kind: "settings" })}
					>
						<SettingsIcon />
					</IconButton>
				</>
			}
			data={{ "data-lab-title": "" }}
			level={2}
			line={<span className={styles.line}>{t("robotLine", settings.robot, settings.child, settings.age, language)}</span>}
			mark={
				<span aria-hidden="true" className={styles.mark}>
					<SmartToyIcon />
				</span>
			}
			name={name}
		/>
	);
}

/** What the title reads of the lab: its info (its name). */
const INFO = ["info"] as const;

/** A game the parent plays: its bar (Back, the title, Show on the child's screen, Start again, its sheet) and the game. */
function Player({
	held,
	configure,
	game,
	child,
	narrow,
	onBack,
	onMore,
}: {
	readonly held: RobotHeld;
	readonly configure: Configure;
	readonly game: GameRow;
	readonly child: string;
	readonly narrow: boolean;
	readonly onBack: () => void;
	readonly onMore: (game: GameId) => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	// Start again: a new frame, the game's page loaded afresh.
	const [start, setStart] = useState(0);
	const show = () => action.run((ctx) => configure.show({ game: game.game }, ctx));
	let showButton: ReactNode;
	if (narrow)
		showButton = (
			<IconButton aria-label={t("showOnScreen", child)} data-player-show="" hierarchy="tertiary" onClick={show}>
				<ComputerIcon />
			</IconButton>
		);
	else
		showButton = (
			<Button data-player-show="" density="compact" hierarchy="secondary" iconStart={<ComputerIcon />} onClick={show}>
				{t("showOnScreen", child)}
			</Button>
		);
	return (
		<div className={styles.parentPlayer} data-parent-player={game.game}>
			<div className={styles.playerBar}>
				<IconButton aria-label={t("backToLab")} data-close-player="" hierarchy="tertiary" onClick={onBack}>
					<ArrowBackIcon />
				</IconButton>
				<span className={styles.playerTitle}>{`${game.emoji} ${game.title}`}</span>
				{showButton}
				<IconButton aria-label={t("startAgain")} data-player-restart="" hierarchy="tertiary" onClick={() => setStart((n) => n + 1)}>
					<RestartAltIcon />
				</IconButton>
				<IconButton aria-label={t("moreFor", game.title)} data-player-more="" hierarchy="tertiary" onClick={() => onMore(game.game)}>
					<MoreHorizIcon />
				</IconButton>
			</div>
			<div className={styles.playerGame}>
				<GameFrame game={game.game} key={start} player={configure} revision={game.updatedAt} title={game.title} />
			</div>
		</div>
	);
}
