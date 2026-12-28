// チケットの「今日やること」（/tickets?view=today）の今日の分（K-2017・K-2037・行為 A14・A50・A55・A56・A92）の契約の口 9 本。
//   振る舞いの本体は apps/api/src/features/F7/task-day/。前処理（input）は、知らない欄を欄の名前つきで断る。
//   必須の欄・値域・問い合わせの名前は入口が契約の形で確かめる（contractAtEntry）。
//   口ごとに { before, input } をその場に並べる（契約の形の検査 K144-SHAPE-017 が hooks のファイルの字から作った口を数える）
import type { Hook } from "../contract/deps.js";
import {
  createCloseTaskDay,
  createCommitTaskDay,
  createReadTaskDay,
  type TaskDayDeps,
} from "../features/F7/task-day/index.js";
import { createListTaskQueue, createSetTaskMark, createUpdateDigestItem } from "../features/F7/task-day/marks.js";
import { createReportTaskNote } from "../features/F7/task-day/note-result.js";
import { createReadTaskNotes, createRequestTaskNote } from "../features/F7/task-day/notes.js";
import { known } from "../features/F7/task-day/reply.js";
import { defineHooks } from "./registry.js";

const commitInput = known(["date", "ticket_ids", "capacity_minutes"]);
const closeInput = known(["date", "moves"]);
const askInput = known(["date", "kind"]);
const reportInput = known(["note", "failed"]);
const digestInput = known(["state", "title", "note", "raise_group_id"]);
const markInput = known(["next_move", "goal_state", "goal_id"]);

export function taskDayHooks(d: TaskDayDeps): Record<string, Hook> {
  return {
    getMyTaskDay: { contractAtEntry: true, before: createReadTaskDay(d) },
    commitMyTaskDay: { contractAtEntry: true, input: commitInput, before: createCommitTaskDay(d) },
    closeMyTaskDay: { contractAtEntry: true, input: closeInput, before: createCloseTaskDay(d) },
    getMyTaskNotes: { contractAtEntry: true, before: createReadTaskNotes(d) },
    requestMyTaskNote: { contractAtEntry: true, input: askInput, before: createRequestTaskNote(d) },
    reportTaskNote: { contractAtEntry: true, input: reportInput, before: createReportTaskNote(d) },
    updateTalkDigestItem: { contractAtEntry: true, input: digestInput, before: createUpdateDigestItem(d) },
    setTicketTaskMark: { contractAtEntry: true, input: markInput, before: createSetTaskMark(d) },
    listMyTaskQueue: { contractAtEntry: true, before: createListTaskQueue(d) },
  };
}

export const register = defineHooks({
  name: "taskDayHooks",
  make: (d) => taskDayHooks({ appPool: d.appPool }),
  fuzz: "same",
});
