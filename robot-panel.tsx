// The parent's Robot tab: the robot's own Settings part (its name, the child, age, language, voice, sources), the
// rules living in the lab (each instructions thing's Settings part, its text opening its editor), then the people: who
// has a role here (Share, in its sheet), an invite link for the child, and the lab's whole Settings face. Every part is
// the kind's own, embedded with `ThingPart`.

import { InstructionsKind } from "@earendil-works/p4/v1/prompt";
import { type ThingId, type WorkspaceId } from "@earendil-works/p4/v1";
import {
	ActionRow,
	GroupIcon,
	Invite,
	LinkIcon,
	ManageDialog,
	RowHeading,
	RowList,
	SettingsIcon,
	ThingPart,
	useMessages,
	useThings,
	useViewHost,
} from "@earendil-works/p4/v1/web";
import { useState } from "react";
import { type RobotId, RobotKind } from "./contract.ts";
import styles from "./lab.module.css";
import { messages } from "./plugin.ts";

/** The Robot tab of lab `lab`, its robot `robot`, its child named `child`. */
export function RobotPanel({ lab, robot, child }: { readonly lab: WorkspaceId; readonly robot: RobotId; readonly child: string }) {
	const { t } = useMessages(messages);
	const host = useViewHost();
	const rules = useThings(lab, { kind: InstructionsKind });
	const [open, setOpen] = useState<"share" | "invite" | undefined>(undefined);
	// The rules living in the lab, by name: those from above are Pi's, not the robot's.
	const here = rules.kind === "ready" ? rules.rows.filter((row) => row.from === null && row.letIn) : [];
	return (
		<div className={styles.robot} data-robot-panel="">
			<RowHeading>{t("robotTab")}</RowHeading>
			<ThingPart kind={RobotKind} part="Settings" thing={robot} workspace={lab} />
			{here.map((row) => (
				<Rules key={row.thing} name={row.name} thing={row.thing} workspace={lab} />
			))}
			<RowHeading>{t("people", child)}</RowHeading>
			<RowList data={{ "data-robot-people": "" }}>
				<ActionRow data={{ "data-robot-share": "" }} Icon={GroupIcon} label={t("peopleHere")} onChoose={() => setOpen("share")} plain />
				<ActionRow data={{ "data-robot-invite": "" }} Icon={LinkIcon} label={t("invite", child)} onChoose={() => setOpen("invite")} />
				<ActionRow
					data={{ "data-robot-all-settings": "" }}
					Icon={SettingsIcon}
					label={t("allSettings")}
					onChoose={() => host.openTarget({ kind: "workspace", workspace: lab }, { kind: "settings" })}
					plain
				/>
			</RowList>
			{open === "share" ? <ManageDialog onClose={() => setOpen(undefined)} workspace={lab} /> : null}
			{open === "invite" ? <Invite onClose={() => setOpen(undefined)} workspace={lab} /> : null}
		</div>
	);
}

/** One rules thing: its name as the heading, its Settings part (the text, opening its editor). */
function Rules({ workspace, thing, name }: { readonly workspace: WorkspaceId; readonly thing: ThingId; readonly name: string }) {
	return (
		<>
			<RowHeading>{name}</RowHeading>
			<ThingPart kind={InstructionsKind} part="Settings" thing={thing} workspace={workspace} />
		</>
	);
}
