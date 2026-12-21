// The parent's games: what the child's screen shows now (the robot or a game, with Show the robot), the games as cards
// (the emoji as a tile, the title, when it changed, On screen and Hidden; a tap plays it for the parent, ⋯ opens its
// sheet), More while more follow, and an empty state saying how a game comes. A game's sheet holds every action for it:
// Play here, Show on the child's screen, Rename, Undo, Hidden, and Delete last behind the one confirm.

import { Button, Card, Chip, EmptyState, IconButton } from "@earendil-works/elanor-react";
import {
	ActionRow,
	ChevronRightIcon,
	ComputerIcon,
	ConfirmSheet,
	DeleteIcon,
	EditIcon,
	ErrorLine,
	HistoryIcon,
	MoreHorizIcon,
	RowList,
	RowSheet,
	SmartToyIcon,
	SwitchRow,
	useAction,
	useMessages,
	VisibilityOffIcon,
} from "@earendil-works/pi-roam/v1/web";
import { memo, useMemo, useState } from "react";
import type { GameId, GameRow } from "./contract.ts";
import styles from "./lab.module.css";
import { messages } from "./plugin.ts";
import type { Configure, RobotHeld } from "./robot-held.ts";

/** The games of the robot `held`, for its parent (`configure`). */
export function GamesPanel({
	held,
	configure,
	gameHref,
	onMore,
}: {
	readonly held: RobotHeld;
	readonly configure: Configure;
	/** The address that plays a game for the parent. */
	readonly gameHref: (game: GameId) => string;
	/** Opens a game's sheet. */
	readonly onMore: (game: GameId) => void;
}) {
	const { t, locale } = useMessages(messages);
	const { settings, games: list } = held.data;
	const showing = held.data.showing ?? null;
	// One action per control: Show the robot and More are acts of their own, neither busy by the other.
	const showingRobot = useAction(configure);
	const paging = useAction(configure);
	const when = useMemo(() => agoIn(locale), [locale]);
	const shown = showing === null ? undefined : list.rows.find((row) => row.game === showing);
	return (
		<div className={styles.games} data-games="">
			<div className={styles.screen} data-on-screen={showing ?? ""}>
				<span aria-hidden="true" className={styles.screenTile}>
					{shown === undefined ? <SmartToyIcon /> : shown.emoji}
				</span>
				<span className={styles.screenText}>
					<span className={styles.screenLabel}>{t("onScreen", settings.child)}</span>
					<span className={styles.screenName}>{shown?.title ?? settings.robot}</span>
				</span>
				{showing === null ? null : (
					<Button
						data-show-robot=""
						density="compact"
						hierarchy="tertiary"
						iconStart={<SmartToyIcon />}
						onClick={() => showingRobot.run((ctx) => configure.show({ game: null }, ctx))}
					>
						{t("showRobot")}
					</Button>
				)}
			</div>
			{list.rows.length === 0 ? (
				<EmptyState.Root data-games-none="">
					<EmptyState.Body>
						<EmptyState.Copy>
							<EmptyState.Title level={3}>{t("gamesNone")}</EmptyState.Title>
							<EmptyState.Description>{t("gamesNoneText", settings.child, settings.robot)}</EmptyState.Description>
						</EmptyState.Copy>
					</EmptyState.Body>
				</EmptyState.Root>
			) : (
				<div className={styles.grid}>
					{list.rows.map((game) => (
						<GameCard
							game={game}
							href={gameHref(game.game)}
							key={game.game}
							onMore={onMore}
							onScreen={game.game === showing}
							when={when(game.updatedAt)}
						/>
					))}
				</div>
			)}
			{list.moreAfter ? (
				<Button data-games-more="" hierarchy="tertiary" onClick={() => paging.run((ctx) => configure.more(ctx))}>
					{t("more")}
				</Button>
			) : null}
			<ErrorLine text={showingRobot.error} />
			<ErrorLine text={paging.error} />
		</div>
	);
}

/** One game's card: a link that plays it, its ⋯ beside the link (a control is never inside a link). */
const GameCard = memo(function GameCard({
	game,
	href,
	when,
	onScreen,
	onMore,
}: {
	readonly game: GameRow;
	readonly href: string;
	/** When it changed, in words ("2 minutes ago"). */
	readonly when: string;
	readonly onScreen: boolean;
	readonly onMore: (game: GameId) => void;
}) {
	const { t } = useMessages(messages);
	return (
		<Card className={styles.card} data-game-card={game.game} data-hidden={game.hidden ? "" : undefined} padded={false}>
			<a className={styles.cardLink} data-game-row={game.game} href={href}>
				<span aria-hidden="true" className={styles.tile}>
					{game.emoji}
				</span>
				<span className={styles.cardName}>{game.title}</span>
				<span className={styles.cardMeta}>
					<span>{when}</span>
					{onScreen ? (
						<Chip.Root density="compact" semantic="positive" variant="soft">
							<Chip.Label>{t("chipOnScreen")}</Chip.Label>
						</Chip.Root>
					) : null}
					{game.hidden ? (
						<Chip.Root density="compact" variant="soft">
							<Chip.Label>{t("chipHidden")}</Chip.Label>
						</Chip.Root>
					) : null}
				</span>
			</a>
			<IconButton
				aria-label={t("moreFor", game.title)}
				className={styles.cardMore}
				data-game-more={game.game}
				density="compact"
				hierarchy="tertiary"
				onClick={() => onMore(game.game)}
			>
				<MoreHorizIcon />
			</IconButton>
		</Card>
	);
});

/** A game's sheet: every action for it, Delete last behind the one confirm. */
export function GameSheet({
	configure,
	game,
	child,
	onPlay,
	onClose,
}: {
	readonly configure: Configure;
	readonly game: GameRow;
	readonly child: string;
	/** Plays it for the parent: a step, taking the sheet's entry. */
	readonly onPlay: () => void;
	readonly onClose: () => void;
}) {
	const { t, locale } = useMessages(messages);
	// One action per control: Show, Undo and the hide switch are acts of their own, none busy by another.
	const showing = useAction(configure);
	const undoing = useAction(configure);
	const hiding = useAction(configure);
	const [asking, setAsking] = useState(false);
	const Icon = useMemo(() => emojiIcon(game.emoji), [game.emoji]);
	const id = game.game;
	return (
		<>
			<RowSheet
				data={{ "data-game-sheet": id }}
				Icon={Icon}
				line={t("changed", agoIn(locale)(game.updatedAt))}
				note={t("deleteNote")}
				onClose={onClose}
				onRename={(title, ctx) => configure.renameGame({ game: id, title }, ctx)}
				title={game.title}
			>
				{({ close, rename }) => (
					<>
						<RowList>
							<ActionRow data={{ "data-game-play": id }} Icon={ChevronRightIcon} label={t("playHere")} onChoose={onPlay} plain />
							<ActionRow
								data={{ "data-game-show": id }}
								Icon={ComputerIcon}
								label={t("showOnScreen", child)}
								onChoose={() =>
									showing.run(async (ctx) => {
										await configure.show({ game: id }, ctx);
										close();
									})
								}
								plain
							/>
							<ActionRow data={{ "data-game-rename": id }} Icon={EditIcon} label={t("rename")} onChoose={rename} plain />
							{game.undo ? (
								<ActionRow
									data={{ "data-game-undo": id }}
									Icon={HistoryIcon}
									label={t("undo")}
									onChoose={() =>
										undoing.run(async (ctx) => {
											await configure.undoGame({ game: id }, ctx);
											close();
										})
									}
									plain
								/>
							) : null}
							<SwitchRow
								checked={game.hidden}
								data={{ "data-game-hide": id }}
								Icon={VisibilityOffIcon}
								label={t("hiddenFrom", child)}
								onChange={(hidden) => hiding.overlap((ctx) => configure.hideGame({ game: id, hidden }, ctx))}
							/>
							<ActionRow danger data={{ "data-game-delete": id }} Icon={DeleteIcon} label={t("delete")} onChoose={() => setAsking(true)} />
						</RowList>
						<ErrorLine text={showing.error} />
						<ErrorLine text={undoing.error} />
						<ErrorLine text={hiding.error} />
					</>
				)}
			</RowSheet>
			{asking ? (
				<ConfirmSheet
					act={t("delete")}
					data={{ "data-game-confirm": id }}
					onClose={() => setAsking(false)}
					onConfirm={(ctx) => configure.removeGame({ game: id }, ctx)}
					text={t("deleteText", child)}
					title={t("deleteAsk", game.title)}
				/>
			) : null}
		</>
	);
}

/** The sheet's icon for a game: its emoji where a kind's icon sits. */
function emojiIcon(emoji: string) {
	return function GameIcon() {
		return (
			<span aria-hidden="true" className={styles.sheetEmoji}>
				{emoji}
			</span>
		);
	};
}

/** How long ago a time was, in `locale`'s words ("2 minutes ago", "yesterday"), from now. */
function agoIn(locale: string | undefined): (at: number) => string {
	const words = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "short" });
	return (at) => {
		const seconds = Math.round((at - Date.now()) / 1000);
		if (Math.abs(seconds) < 60) return words.format(0, "minute");
		const minutes = Math.round(seconds / 60);
		if (Math.abs(minutes) < 60) return words.format(minutes, "minute");
		const hours = Math.round(minutes / 60);
		if (Math.abs(hours) < 24) return words.format(hours, "hour");
		return words.format(Math.round(hours / 24), "day");
	};
}
