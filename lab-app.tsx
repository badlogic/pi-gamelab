// The lab's app (`demo.gamelab.app`, which a lab opens with): by the reader's role at the lab. A reader who configures
// the robot (Editor at the lab: the parent) gets the parent view (`parent-view.tsx`) with pi's chrome around it; anyone
// else (the child, a Participant) the robot alone, the whole page, no chrome (`frame: "app"`, `useChrome`). Without a
// lab (the app named at home) it lists the labs in Pi (`lab-list.tsx`). A target the lab's Settings open (the Robot
// rules, Pi's Speech service) shows in the app under a title row with a way back.

import { idOf, type WorkspaceId, withTicks } from "@earendil-works/p4/v1";
import {
	AppCannotShow,
	type AppProps,
	ArrowBackIcon,
	HostedView,
	RowNote,
	Settings,
	type Target,
	ThingTitle,
	TitleRow,
	useMessages,
	useThing,
	useThings,
	useViewHost,
	useViewOrder,
	useWatch,
	WorkspaceTitle,
} from "@earendil-works/p4/v1/web";
import { useChrome } from "@earendil-works/p4/v1/web/chrome";
import { IconButton } from "@earendil-works/elanor-react";
import type { ReactNode } from "react";
import { LabApp, type RobotId, RobotKind } from "./contract.ts";
import { KidView } from "./kid-view.tsx";
import { LabList } from "./lab-list.tsx";
import { type LabAt, type LabRoute, MAIN, type Route, stepBack } from "./lab-route.ts";
import styles from "./lab.module.css";
import { ParentView } from "./parent-view.tsx";
import { messages } from "./plugin.ts";

/** The lab's app. */
export function LabAppView({ root, focus, route, path, choice }: AppProps<LabRoute>) {
	if (root === null) return <NoLab choice={choice} focus={focus} />;
	return <Lab focus={focus} lab={root} path={path.map((row) => row.workspace)} route={route} choice={choice} />;
}

/** No lab on the path: the labs in Pi at home, else what the app can't show. */
function NoLab({ focus, choice }: { readonly focus: Target | null; readonly choice: AppProps<LabRoute>["choice"] }) {
	// One component of the app says what the chrome does at a time: this one, the loading one, or the robot's.
	useChrome(true);
	return focus === null ? <LabList choice={choice} /> : <AppCannotShow app={LabApp} target={focus} />;
}

/** The lab `lab`: its robot, found among its things. */
function Lab({ focus, ...at }: LabAt & { readonly focus: Target | null }) {
	const things = useThings(at.lab, { kind: RobotKind });
	const robot = things.kind === "ready" ? things.rows.map((row) => idOf(RobotKind, row)).find((id) => id !== undefined) : undefined;
	if (robot === undefined) return <Hidden />;
	return <Robot at={at} focus={focus} robot={robot} />;
}

/** Nothing, the chrome hidden: while the robot loads. */
function Hidden() {
	useChrome(false);
	return null;
}

/** The robot's screen for the reader: the parent view for one who configures it, else the child's. */
function Robot({ at, robot, focus }: { readonly at: LabAt; readonly robot: RobotId; readonly focus: Target | null }) {
	const { lab, route } = at;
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
	return <ParentView at={at} configure={configure} robot={robot} />;
}

/**
 * Another target the lab's app is addressed at (a thing the lab's Settings opened: Pi's Speech service, the Robot
 * rules): its own view by the view order, hosted, else its Settings face, under a title row naming it with a way back.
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
	const face = settings || pick.kind === "settings";
	let body: ReactNode = null;
	if (face && (target.kind === "workspace" || target.kind === "thing")) body = <Settings target={target} titled="host" />;
	else if (pick.kind === "view")
		body = (
			<HostedView
				onPiece={(piece, how) => (how === "push" ? route.go(MAIN, piece) : route.replace(MAIN, piece))}
				piece={route.inner}
				target={target}
				view={pick.shown.entry.view}
			/>
		);
	else if (pick.kind !== "loading") body = <RowNote>{t("notAvailable")}</RowNote>;
	return (
		<div className={styles.parent} data-focused={target.kind === "thing" ? target.thing : target.kind}>
			<TitleRow
				data={{ "data-focused-title": "" }}
				lead={
					<IconButton aria-label={t("backToLab")} data-focused-back="" hierarchy="tertiary" onClick={back}>
						<ArrowBackIcon />
					</IconButton>
				}
				level={2}
				name=""
				title={
					target.kind === "thing" ? (
						<ThingTitle thing={target.thing} workspace={target.workspace} />
					) : target.kind === "workspace" ? (
						<WorkspaceTitle workspace={target.workspace} />
					) : undefined
				}
				gear={face ? { label: t("settings"), shown: true, only: true, onToggle: back } : undefined}
			/>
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
