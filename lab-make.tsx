// A new lab's make form: the child's name and age, the language, the robot's name. The robot speaks
// through the Speech service that applies there: nothing to give.

import { InputRow, type MakeProps, PickRow, RowList, useMakeState, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { messages } from "./plugin.ts";
import { LANGUAGES } from "./robot-settings.tsx";

/** A new lab's make input, as the form gives it. */
export type LabInput = {
	child: string;
	age?: number;
	language?: string;
	robot?: string;
};

/**
 * A new lab's make form: the child's name, their age (optional), the language the robot speaks, the robot's
 * name.
 */
export function LabMake({ onState }: MakeProps<LabInput>) {
	const { t } = useMessages(messages);
	const [child, setChild] = useState("");
	const [age, setAge] = useState("");
	const [language, setLanguage] = useState<(typeof LANGUAGES)[number]["value"]>("de");
	const [robot, setRobot] = useState("Robo");
	const ageOk = age === "" || (/^\d{1,2}$/.test(age) && Number(age) <= 18);
	useMakeState(
		onState,
		() =>
			child.trim() === ""
				? { kind: "missing", line: t("child") }
				: !ageOk
					? { kind: "missing", line: t("age") }
					: robot.trim() === ""
						? { kind: "missing", line: t("robot") }
						: {
								kind: "ready",
								input: {
									child: child.trim(),
									...(age === "" ? {} : { age: Number(age) }),
									language,
									robot: robot.trim(),
								},
							},
		[child, age, ageOk, language, robot, t],
	);
	return (
			<RowList data={{ "data-lab-make": "" }}>
				<InputRow label={t("child")} onChange={setChild} value={child} />
				<InputRow label={t("age")} onChange={setAge} value={age} />
				<PickRow label={t("language")} onPick={setLanguage} options={LANGUAGES} value={language} />
				<InputRow label={t("robot")} onChange={setRobot} value={robot} />
			</RowList>
	);
}
