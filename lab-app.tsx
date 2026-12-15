// The lab's app (`demo.gamelab.app`, which a lab opens with): by the reader's role at the lab. A reader who configures
// the robot (Editor at the lab: the parent) gets the parent view (`parent-view.tsx`) with pi's chrome around it; anyone
// else (the child, a Participant) the robot alone, the whole page, no chrome (`frame: "app"`, `useChrome`). Without a
// lab (the app named at home) it lists the labs in Pi (`lab-list.tsx`). A target the lab's Settings open (the Robot
// rules, Pi's Speech service) shows in the app under a title row with a way back; a Settings face is titled by its
// Settings path.

import { idOf, type PathRow, type WorkspaceId } from "@earendil-works/p4/v1";
import {
	AppCannotShow,
	type AppProps,
	ArrowBackIcon,
	HostedView,
	Settings,
	SettingsPath,
	type Target,
	ThingTitle,
	TitleRow,
	useLinks,
	useMessages,
	useThing,
	useThings,
	WorkspaceTitle,
} from "@earendil-works/p4/v1/web";
import { useChrome } from "@earendil-works/p4/v1/web/chrome";
import { SettingsNavigation, ThingTitleScope, useThingTitleScope } from "@earendil-works/p4/v1/web/things";
import { IconButton } from "@earendil-works/elanor-react";
import type { ReactNode } from "react";
import { LabApp, type RobotId, RobotKind } from "./contract.ts";
import { KidView } from "./kid-view.tsx";
import { LabList } from "./lab-list.tsx";
import { type LabAt, type LabRoute, MAIN, type Route } from "./lab-route.ts";
import styles from "./lab.module.css";
import { ParentView } from "./parent-view.tsx";
import { messages } from "./plugin.ts";
import { ROBOT_READ } from "./robot-held.ts";

/** The lab's app. */
export function LabAppView({ root, path, focus, route }: AppProps<LabRoute>) {
	if (root === null) return <NoLab focus={focus} />;
	return <Lab focus={focus} lab={root} path={path} route={route} />;
}

/** No lab on the path: the labs in Pi at home, else what the app can't show. */
function NoLab({ focus }: { readonly focus: Target | null }) {
	// One component of the app says what the chrome does at a time: this one, the loading one, or the robot's.
	useChrome(true);
	return focus === null ? <LabList /> : <AppCannotShow app={LabApp} target={focus} />;
}

/** The lab `lab`: its robot, found among its things; `path` the page's, Pi down to the address's workspace. */
function Lab({ focus, path, ...at }: LabAt & { readonly focus: Target | null; readonly path: readonly PathRow[] }) {
	const things = useThings(at.lab, { kind: RobotKind });
	const robot = things.kind === "ready" ? things.rows.map((row) => idOf(RobotKind, row)).find((id) => id !== undefined) : undefined;
	if (robot === undefined) return <Hidden />;
	return <Robot at={at} focus={focus} path={path} robot={robot} />;
}

/** Nothing, the chrome hidden: while the robot loads. */
function Hidden() {
	useChrome(false);
	return null;
}

/** The robot's screen for the reader: the parent view for one who configures it, else the child's. */
function Robot({
	at,
	robot,
	focus,
	path,
}: {
	readonly at: LabAt;
	readonly robot: RobotId;
	readonly focus: Target | null;
	readonly path: readonly PathRow[];
}) {
	const { lab, route } = at;
	const hold = useThing(RobotKind, lab, robot, ROBOT_READ);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const play = held?.can.play;
	const configure = held?.can.configure;
	// "View as child" is a step of the parent's (`~child`); the child sees the robot whatever the piece says.
	const asChild = route.value.kind === "child";
	const parent = configure !== undefined && !asChild;
	useChrome(parent);
	if (held === undefined || play === undefined) return null;
	const session = held.data.session ?? null;
	// The child sees the robot whatever the address names; the parent also what the lab's Settings opened.
	if (!parent)
		return (
			<KidView held={held} onParent={configure === undefined ? undefined : () => route.replace(MAIN)} play={play} />
		);
	if (route.value.kind === "settings")
		return (
			<Focused
				lab={lab}
				path={path}
				route={route}
				settings
				target={focus ?? { kind: "workspace", workspace: lab }}
			/>
		);
	const labScreen =
		focus === null || (focus.kind === "workspace" && (focus.workspace === lab || focus.workspace === session));
	if (!labScreen) return <Focused lab={lab} path={path} route={route} target={focus} />;
	return <ParentView at={at} configure={configure} held={held} robot={robot} />;
}

/**
 * Another target the lab's app is addressed at (a thing the lab's Settings opened: Pi's Speech service, the Robot
 * rules): its own view by the view order, hosted, else its Settings face, under a title row naming it with a way back.
 */
function Focused({
	lab,
	path,
	target: asked,
	route,
	settings = false,
}: {
	readonly lab: WorkspaceId;
	/** The page's path, Pi down to the address's workspace. */
	readonly path: readonly PathRow[];
	readonly target: Target;
	/** Its Settings face (the `~settings` piece), whatever its views. */
	readonly settings?: boolean;
	readonly route: Route;
}) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const target = usePlaced(asked, lab);
	// Where the title's name and the face's Rename row starting its edit meet.
	const titleScope = useThingTitleScope();
	// Up to the lab, its parent, in place (no history step of its own): where the lab is the entry below (it opened
	// this screen), the page goes back to it, so the browser's Back never returns here.
	const back = () => links.replace({ kind: "workspace", workspace: lab });
	// Its Settings piece shows the face titled by this screen's row (its Settings path, so the face draws no way up of
	// its own); else the view the order picks, or its Settings face where the order ends there.
	const body: ReactNode =
		settings && (target.kind === "workspace" || target.kind === "thing") ? (
			<SettingsNavigation.Provider value="path">
				<Settings target={target} titled="host" />
			</SettingsNavigation.Provider>
		) : (
			<HostedView
				onPiece={(piece, how) => (how === "push" ? route.go(MAIN, piece) : route.replace(MAIN, piece))}
				piece={route.inner}
				target={target}
			/>
		);
	return (
		<ThingTitleScope.Provider value={titleScope}>
			<div className={styles.parent} data-focused={target.kind === "thing" ? target.thing : target.kind}>
				<TitleRow
					data={{ "data-focused-title": "" }}
					level={2}
					mark={
						<IconButton aria-label={t("backToLab")} data-focused-back="" hierarchy="tertiary" onClick={back}>
							<ArrowBackIcon />
						</IconButton>
					}
					name=""
					title={
						target.kind === "thing" || target.kind === "workspace" ? (
							settings ? (
								<SettingsPath path={upTo(path, target.workspace)} target={target} />
							) : target.kind === "thing" ? (
								<ThingTitle thing={target.thing} workspace={target.workspace} />
							) : (
								<WorkspaceTitle workspace={target.workspace} />
							)
						) : undefined
					}
				/>
				<div className={styles.focusedBody}>{body}</div>
			</div>
		</ThingTitleScope.Provider>
	);
}

/**
 * `path`'s rows from Pi down to `workspace`, a place on it (where a placed target lives: the lab or a place above it),
 * as `SettingsPath` takes them.
 */
function upTo(path: readonly PathRow[], workspace: WorkspaceId): readonly PathRow[] {
	return path.slice(0, path.findIndex((row) => row.workspace === workspace) + 1);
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
