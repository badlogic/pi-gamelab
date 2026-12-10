// The lab's app with no lab on the path (named at home): the labs right below Pi as cards, each a link that opens it
// (its name, and the robot and the child where the reader is present there), and New game lab (the add sheet on the
// lab's make form) for a reader who may make one; an empty state while there are none.

import { Button, Card, EmptyState } from "@earendil-works/elanor-react";
import { idOf, mayMake, PI_WORKSPACE, type WorkspaceId, withTicks } from "@earendil-works/p4/v1";
import {
	AddIcon,
	AddThing,
	type AppProps,
	SmartToyIcon,
	TitleRow,
	targetPath,
	useLinkHref,
	useMessages,
	useThing,
	useThings,
	useWatch,
	useWorkspace,
} from "@earendil-works/p4/v1/web";
import { useState } from "react";
import { Lab, type RobotId, RobotKind } from "./contract.ts";
import styles from "./lab.module.css";
import type { LabRoute } from "./lab-route.ts";
import { messages } from "./plugin.ts";

/** The labs right below Pi, and New game lab. */
export function LabList({ choice }: { readonly choice: AppProps<LabRoute>["choice"] }) {
	const { t } = useMessages(messages);
	const held = useWorkspace(PI_WORKSPACE, { follow: ["children"] });
	const ref = held.kind === "ready" ? held.ref : undefined;
	const info = useWatch(ref?.info);
	const children = useWatch(ref?.children);
	const makes = useWatch(ref?.makes);
	const [adding, setAdding] = useState(false);
	const href = useLinkHref();
	if (info === undefined || children === undefined) return null;
	const pi = info.workspace;
	const labs = children.rows.filter((row) => row.kind === Lab.name);
	return (
		<div className={styles.home} data-lab-list="">
			<TitleRow
				actions={
					makes !== undefined && mayMake(makes, Lab) ? (
						<Button data-new-lab="" hierarchy="primary" iconStart={<AddIcon />} onClick={() => setAdding(true)}>
							{t("newLab")}
						</Button>
					) : null
				}
				level={2}
				name={t("labs")}
			/>
			{labs.length === 0 ? (
				<EmptyState.Root>
					<EmptyState.Body>
						<EmptyState.Copy>
							<EmptyState.Title level={3}>{t("labsNone")}</EmptyState.Title>
							<EmptyState.Description>{t("labsNoneText")}</EmptyState.Description>
						</EmptyState.Copy>
					</EmptyState.Body>
				</EmptyState.Root>
			) : (
				<div className={styles.labs}>
					{labs.map((row) => (
						<Card
							className={styles.labCard}
							data-lab-card={row.workspace}
							key={row.workspace}
							render={<a href={href(targetPath([pi, row.workspace], { kind: "workspace", workspace: row.workspace }, choice))} />}
						>
							<span aria-hidden="true" className={styles.labMark}>
								<SmartToyIcon />
							</span>
							<span className={styles.labText}>
								<span className={styles.labName}>{row.name}</span>
								{row.presence.kind === "present" ? <LabLine lab={row.workspace} /> : null}
							</span>
						</Card>
					))}
				</div>
			)}
			{adding ? (
				<AddThing
					onAdded={() => setAdding(false)}
					onClose={() => setAdding(false)}
					opens
					start={{ kind: Lab.name }}
					workspace={pi}
				/>
			) : null}
		</div>
	);
}

/** A lab's robot and child, under its name ("Robo · for Leo"): nothing while they load. */
function LabLine({ lab }: { readonly lab: WorkspaceId }) {
	const things = useThings(lab, { kind: RobotKind });
	const robot = things.kind === "ready" ? things.rows.map((row) => idOf(RobotKind, row)).find((id) => id !== undefined) : undefined;
	return robot === undefined ? null : <RobotLine lab={lab} robot={robot} />;
}

/** The line of lab `lab`'s robot `robot`. */
function RobotLine({ lab, robot }: { readonly lab: WorkspaceId; readonly robot: RobotId }) {
	const { t } = useMessages(messages);
	const held = useThing(RobotKind, lab, robot);
	const settings = useWatch(held.kind === "ready" ? withTicks(held.ref, "play")?.settings : undefined);
	return settings === undefined ? null : <span className={styles.labLine}>{t("labLine", settings.robot, settings.child)}</span>;
}
