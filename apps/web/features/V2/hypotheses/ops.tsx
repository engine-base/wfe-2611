"use client";
// 仮説と施策（K-2054）：右の面の頭に出す、選んだ行の操作。入力は props だけ（口を呼ばない）。
//   いつ出すか：本体で行を選んだ時。直せない仮説には押す物を出さず、訳を 1 行出す。
//   どの形で出すか：いちばん先にする事を 1 つだけ濃く（候補＝採る・試している＝効いたかを残す）。ほかは枠だけ。
//   押した後：採る・やめる・戻す はその場で変わる。直す・施策・判定・チケットは小窓を開く
import { Button, Row } from "@/components/k";
import type { TreeNode } from "@/features/V2/goals/tree";
import { Item, List, Note } from "@/features/V2/parts";
import type { HypBoard, HypItem, MeasureItem } from "./answer";
import { measureId } from "./hyp-shape";

/** 開く小窓 */
export type FormOf =
  | { kind: "hyp"; item?: HypItem; goalId?: string; need?: string }
  | { kind: "measure"; item: HypItem; measure?: MeasureItem }
  | { kind: "result"; item: HypItem }
  | { kind: "ticket"; item: HypItem; measure: MeasureItem };
export type StatusAction = "adopt" | "drop" | "reopen";

export interface OpsProps {
  board: HypBoard;
  node: TreeNode;
  busy: boolean;
  onOpen: (f: FormOf) => void;
  onStatus: (h: HypItem, action: StatusAction) => void;
}

const LOCKED = "見るだけです。直せるのは、この目標を直せる人か、この仮説の担当の人です。";

function HypOps({ h, busy, onOpen, onStatus }: { h: HypItem } & Omit<OpsProps, "board" | "node">) {
  if (!h.can_edit) return <Note>{LOCKED}</Note>;
  const edit = (
    <Button variant="outlined" size="sm" disabled={busy} onClick={() => onOpen({ kind: "hyp", item: h })}>
      直す
    </Button>
  );
  const measure = (
    <Button variant="outlined" size="sm" disabled={busy} onClick={() => onOpen({ kind: "measure", item: h })}>
      施策を足す
    </Button>
  );
  const status = (action: StatusAction, label: string, variant: "primary" | "outlined" | "ghost") => (
    <Button variant={variant} size="sm" disabled={busy} onClick={() => onStatus(h, action)}>
      {label}
    </Button>
  );
  const result = (label: string, variant: "primary" | "outlined") => (
    <Button variant={variant} size="sm" disabled={busy} onClick={() => onOpen({ kind: "result", item: h })}>
      {label}
    </Button>
  );
  if (h.status === "candidate")
    return (
      <Row>
        {status("adopt", "採る", "primary")}
        {edit}
        {measure}
        {status("drop", "やめる", "ghost")}
      </Row>
    );
  if (h.status === "running")
    return (
      <Row>
        {result("効いたかを残す", "primary")}
        {edit}
        {measure}
        {status("drop", "やめる", "ghost")}
      </Row>
    );
  if (h.status === "dropped")
    return (
      <Row>
        {status("reopen", "戻す", "outlined")}
        {edit}
      </Row>
    );
  return (
    <Row>
      {result("もう 1 回残す", "outlined")}
      {status("reopen", "試しているに戻す", "outlined")}
      {edit}
      {measure}
    </Row>
  );
}

function MeasureOps({ h, m, busy, onOpen }: { h: HypItem; m: MeasureItem } & Pick<OpsProps, "busy" | "onOpen">) {
  const canTicket = h.status !== "candidate" && h.status !== "dropped";
  return (
    <>
      {h.can_edit ? (
        <Row>
          {canTicket ? (
            <Button size="sm" disabled={busy} onClick={() => onOpen({ kind: "ticket", item: h, measure: m })}>
              チケットを足す
            </Button>
          ) : null}
          <Button
            variant="outlined"
            size="sm"
            disabled={busy}
            onClick={() => onOpen({ kind: "measure", item: h, measure: m })}
          >
            予算・期間・使ったお金を直す
          </Button>
        </Row>
      ) : (
        <Note>{LOCKED}</Note>
      )}
      {m.draft_steps.length > 0 ? (
        <List label="採るとチケットになる手順">
          {m.draft_steps.map((s, i) => (
            <Item key={`${i}-${s}`} title={s} note="採るとチケットになる" />
          ))}
        </List>
      ) : null}
    </>
  );
}

export function NodeOps({ board, node, ...rest }: OpsProps) {
  const own = board.items.find((h) => h.id === node.id);
  if (own) return <HypOps h={own} {...rest} />;
  if (node.kind === "measure") {
    const h = board.items.find((x) => x.measures.some((m) => measureId(m.id) === node.id));
    const m = h?.measures.find((x) => measureId(x.id) === node.id);
    return h && m ? <MeasureOps h={h} m={m} busy={rest.busy} onOpen={rest.onOpen} /> : null;
  }
  const goalId = node.kind === "need" ? node.parentId : node.kind === "goal" ? node.id : null;
  const goal = board.goals.find((g) => g.id === goalId);
  if (!goal || goal.ended_at !== null) return null;
  return (
    <Row>
      <Button
        variant="outlined"
        size="sm"
        disabled={rest.busy}
        onClick={() =>
          rest.onOpen({ kind: "hyp", goalId: goal.id, ...(node.kind === "need" ? { need: node.title } : {}) })
        }
      >
        {node.kind === "need" ? "この課題に仮説を足す" : "この目標に仮説を足す"}
      </Button>
    </Row>
  );
}
