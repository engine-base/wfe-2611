"use client";
// 目標の配分 /goals/:id/allocation（K-2003・K-2053）。見た目だけ（入力は props・口を呼ばない）。
//   区画：配る・未配分・見せる範囲・単位の変換・配り方（タブ）。小窓：層を足す・単位を作る
//   押した後：「変える」「足す」「作る」は小窓（edit.tsx）が開き、値を on に渡す。on の答えが true なら小窓を閉じる。右上の主ボタンは確かめの小窓 → 配った後の帯。
//   表はチケットの一覧と同じ表（ListTable）。配る先は状態で絞り込み・名前で検索。見せる範囲・配り方は層の数だけの設定の表なので検索なし
import { ArrowRightLeft, Layers, Plus, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Badge, Band, Button, Callout, Confirm, Empty } from "@/components/k";
import { AppLink } from "@/components/k/app-link";
import { PageBody, PageHeader, Row, Tabs } from "@/components/k";
import { TextField, type BadgeTone } from "@/components/k";
import { ListTable, type ListColumn } from "@/features/V2/list-table";
import { ToneBadge } from "@/features/V2/parts";
import { Card, Grid, Item, List, Meter, Note, Stack, Stat, Text } from "@/features/V2/parts";
import { TabsScroll } from "@/features/V2/tabs-scroll";
import type { DownTo, HandMode, ShowTo, SideTo } from "@/features/V2/goals/answer";
import type { Choice, RollKey } from "@/features/V2/goals/goal-form";
import { SHOW_TEXT } from "@/features/V2/goals/goal-shape";
import {
  ConversionDialog,
  DOWN_TEXT,
  LayerDialog,
  MODE_TEXT,
  ModeDialog,
  SIDE_TEXT,
  UnitDialog,
  VisibilityDialog,
} from "./edit";
import "./goal-allocation.css";

export type AllocTab = "alloc" | "unassigned" | "visibility" | "units" | "mode";
export type AllocDialog = "layer" | "unit";
/** いま開いている小窓（id＝変える行。単位の変換で id が無ければ「足す」） */
type Open =
  | { kind: "layer" | "unit" | "send" }
  | { kind: "visibility" | "mode"; id: string }
  | { kind: "conversion"; id?: string };
type OpenFn = (open: Open) => void;

export interface AllocStatus {
  label: string;
  tone: BadgeTone;
}
/** 配る先の 1 つ（人か 自分のAI） */
export interface AllocRow {
  id: string;
  /** 層の名前（個人・自分のAI など） */
  layer: string;
  who: string;
  /** 配る数（入力の欄の値） */
  amount: string;
  unit: string;
  /** 積み上がり（実績）と、その字 */
  done: number;
  target: number;
  doneText: string;
  status: AllocStatus;
}
export interface AllocTotal {
  label: string;
  value: string;
  note: string;
  tone?: "danger" | "success" | "warning";
}
export interface UnassignedRow {
  id: string;
  title: string;
  note: string;
  amount: string;
}
export interface VisibilityRow {
  id: string;
  layer: string;
  showTo: ShowTo;
  /** 個人・自分のAI の層は持たない */
  down: DownTo | null;
  side: SideTo | null;
  editable: boolean;
}
export interface ConversionRow {
  id: string;
  from: string;
  to: string;
  how: string;
  roll: RollKey;
  /** 変換の割合（字） */
  factor: string;
  note: string;
  editable: boolean;
}
/** 上と下のつなぎ方（goal＝下の目標の id） */
export interface LinkDraft {
  goal: string;
  roll: RollKey;
  factor: number | null;
  note: string;
}
export interface UnitDraft {
  label: string;
  symbol: string;
  decimals: number;
}
export interface ModeRow {
  id: string;
  path: string;
  base: HandMode;
  /** この目標での配り方の字 */
  thisGoal: string;
  editable: boolean;
}
/** 押した時の動き。小窓から送る物は、通ったら true を返す（小窓を閉じる） */
export interface AllocOn {
  send: (amounts: Readonly<Record<string, string>>) => Promise<boolean>;
  visibility: (row: VisibilityRow) => Promise<boolean>;
  link: (draft: LinkDraft) => Promise<boolean>;
  mode: (row: ModeRow, v: { base: HandMode; thisGoal: HandMode | null }) => Promise<boolean>;
  layer: (name: string) => Promise<boolean>;
  unit: (unit: UnitDraft) => Promise<boolean>;
  /** 小窓を開け閉めした時（前の訳を消す） */
  clear: () => void;
}
export interface AiNoteProps {
  name: string;
  text: string;
}
export interface GoalAllocationViewProps {
  /** 配る目標の名前（例「営業 › 受注 10 件」） */
  goal: string;
  /** 見出しの下の補足（配れる人・配り方） */
  sub: string;
  /** 主ボタンの字 */
  primary: string;
  goalsHref: string;
  membersHref: string;
  repairHref: string;
  rows: readonly AllocRow[];
  totals: readonly AllocTotal[];
  unassigned: readonly UnassignedRow[];
  visibility: readonly VisibilityRow[];
  conversions: readonly ConversionRow[];
  modes: readonly ModeRow[];
  /** この目標だけの配り方の決め */
  thisGoalMode: HandMode | null;
  /** 新しくつなげる下の目標 */
  linkable: readonly Choice[];
  /** この目標を配れるか（配れない人は見るだけ） */
  editable: boolean;
  /** 層を足せるか */
  canLayers: boolean;
  on: AllocOn;
  busy?: boolean;
  /** 口が断った訳 */
  error?: string | undefined;
  /** 層が無い会社（配る先は自分と 自分のAIだけ）。見せる範囲・配り方の区画は出さない */
  solo?: boolean;
  /** 最初に開く区画 */
  tab?: AllocTab;
  /** 開いている小窓 */
  dialog?: AllocDialog;
  /** 自分のAI の一言（層が無い会社の配り方の案） */
  ai?: AiNoteProps;
  /** AI が止まっている（人の部分はそのまま） */
  aiStopped?: boolean;
  /** 配る目標がまだ無い */
  empty?: boolean;
}

type Amounts = Readonly<Record<string, string>>;
const allocColumns = (
  amounts: Amounts,
  editable: boolean,
  put: (id: string, v: string) => void,
): ListColumn<AllocRow>[] => [
  { key: "who", header: "誰に", cell: (r) => r.who },
  { key: "layer", header: "層", cell: (r) => r.layer, wrap: true },
  {
    key: "amount",
    header: "配る数",
    cell: (r) =>
      editable ? (
        <TextField
          label={
            <>
              <span className="sr-only">{`${r.who} に配る数 `}</span>
              {r.unit}
            </>
          }
          name={`amount-${r.id}`}
          value={amounts[r.id] ?? r.amount}
          inputMode="decimal"
          onChange={(e) => put(r.id, e.target.value)}
        />
      ) : (
        `${r.amount || "—"} ${r.unit}`
      ),
  },
  { key: "done", header: "積み上がり", cell: (r) => <Meter label={r.doneText} value={r.done} max={r.target} /> },
  { key: "status", header: "状態", cell: (r) => <ToneBadge of={r.status} /> },
];
const visColumns = (open: OpenFn): ListColumn<VisibilityRow>[] => [
  { key: "layer", header: "層", cell: (r) => <Badge>{r.layer}</Badge> },
  { key: "showTo", header: "この層の目標を見せる相手", cell: (r) => SHOW_TEXT[r.showTo], wrap: true },
  { key: "down", header: "下をどこまで見るか", cell: (r) => (r.down ? DOWN_TEXT[r.down] : "—") },
  { key: "side", header: "横（同じ層のほかの人）", cell: (r) => (r.side ? SIDE_TEXT[r.side] : "—") },
  {
    key: "act",
    header: "操作",
    cell: (r) =>
      r.editable ? (
        <Button
          variant="ghost"
          size="sm"
          aria-label={`${r.layer} の見せる範囲を変える`}
          onClick={() => open({ kind: "visibility", id: r.id })}
        >
          変える
        </Button>
      ) : (
        "見るだけ"
      ),
  },
];
const modeColumns = (open: OpenFn, goalEditable: boolean): ListColumn<ModeRow>[] => [
  { key: "path", header: "層", cell: (r) => r.path },
  {
    key: "base",
    header: "いつもの配り方",
    cell: (r) => <Badge tone={r.base === "agree" ? "success" : "neutral"}>{MODE_TEXT[r.base]}</Badge>,
  },
  { key: "thisGoal", header: "この目標", cell: (r) => r.thisGoal, wrap: true },
  {
    key: "act",
    header: "操作",
    cell: (r) =>
      r.editable || goalEditable ? (
        <Button
          variant="ghost"
          size="sm"
          aria-label={`${r.path} の配り方を変える`}
          onClick={() => open({ kind: "mode", id: r.id })}
        >
          変える
        </Button>
      ) : (
        "見るだけ"
      ),
  },
];

function AllocPanel({
  open,
  amounts,
  put,
  ...p
}: GoalAllocationViewProps & { open: OpenFn; amounts: Amounts; put: (id: string, v: string) => void }) {
  return (
    <Stack>
      <Grid cols={3}>
        {p.totals.map((t) => (
          <Stat key={t.label} label={t.label} value={t.value} note={t.note} {...(t.tone ? { tone: t.tone } : {})} />
        ))}
      </Grid>
      <ListTable
        className="k-v2alloc"
        label="配る先"
        columns={allocColumns(amounts, p.editable, put)}
        rows={p.rows}
        rowKey={(r) => r.id}
        groups={[
          {
            label: "状態",
            options: [...new Set(p.rows.map((r) => r.status.label))].map((l) => ({ value: l, label: l })),
            of: (r) => r.status.label,
          },
        ]}
        search={{ label: "配る先を探す", text: (r) => `${r.who} ${r.layer}` }}
      />
      {p.rows.length === 0 ? (
        <Text>
          配れる相手がいません。下のグループかメンバーが増えると、ここに並びます。人の目標からは、その本人だけが自分のAI
          に配れます。
        </Text>
      ) : null}
      {p.ai ? (
        <Card tone="ai" title={p.ai.name}>
          <Text>{p.ai.text}</Text>
        </Card>
      ) : null}
      <Row>
        {p.canLayers ? (
          <Button variant="outlined" icon={<Plus size={16} />} onClick={() => open({ kind: "layer" })}>
            層を足す
          </Button>
        ) : null}
        {p.editable ? (
          <Button variant="ghost" icon={<Plus size={16} />} onClick={() => open({ kind: "unit" })}>
            単位を作る
          </Button>
        ) : null}
        {p.solo ? <AppLink href={p.membersHref}>人を招いて層を足す</AppLink> : null}
      </Row>
    </Stack>
  );
}

function UnassignedPanel(p: GoalAllocationViewProps) {
  if (p.unassigned.length === 0)
    return (
      <Empty title="未配分はありません">
        <p>この層の目標は配り切られています。</p>
      </Empty>
    );
  return (
    <Stack>
      <Callout tone="danger" title="配り切れていない分があります">
        配り切るか、相手が受けるまで、赤のまま残ります。
      </Callout>
      <List label="未配分">
        {p.unassigned.map((u) => (
          <Item
            key={u.id}
            lead={<TriangleAlert size={16} aria-hidden="true" />}
            tone="danger"
            title={u.title}
            note={u.note}
            side={<Badge tone="danger">{u.amount}</Badge>}
          />
        ))}
      </List>
    </Stack>
  );
}

const firstOpen = (dialog: AllocDialog | undefined): Open | null => (dialog ? { kind: dialog } : null);

export function GoalAllocationView(p: GoalAllocationViewProps) {
  const [open, setOpenRaw] = useState<Open | null>(firstOpen(p.dialog));
  const [amounts, setAmounts] = useState<Amounts>({});
  const [sent, setSent] = useState(false);
  const { on, visibility, conversions, modes } = p;
  const setOpen = (next: Open | null) => {
    on.clear();
    setOpenRaw(next);
  };
  const close = () => setOpen(null);
  /** 通ったら閉じる */
  const closeWhen = (done: Promise<boolean>) => void done.then((ok) => (ok ? setOpenRaw(null) : undefined));
  const base = { busy: p.busy ?? false, error: p.error, onClose: close };
  /** 数を空にした先：配った目標を閉じるので、確かめの小窓で伝える */
  const dropped = p.rows.filter((r) => r.amount !== "" && amounts[r.id]?.trim() === "").map((r) => r.who);
  const visRow = open?.kind === "visibility" ? visibility.find((r) => r.id === open.id) : undefined;
  const modeRow = open?.kind === "mode" ? modes.find((r) => r.id === open.id) : undefined;
  const convRow = open?.kind === "conversion" ? conversions.find((r) => r.id === open.id) : undefined;
  const head = (
    <PageHeader
      id="goal-allocation-title"
      title="目標の配分"
      sub={
        p.empty
          ? "層ごとに、誰に・どれだけ降ろすかと、どこまで見せるかを決めます"
          : `${p.goal} を、誰に・どれだけ降ろすか決めます · ${p.sub}`
      }
      actions={
        p.empty ? undefined : (
          <>
            <AppLink href={p.goalsHref}>目標に戻る</AppLink>
            {p.editable ? (
              <Button icon={<Layers size={16} />} onClick={() => setOpen({ kind: "send" })}>
                {p.primary}
              </Button>
            ) : null}
          </>
        )
      }
    />
  );
  if (p.empty)
    return (
      <PageBody labelledBy="goal-allocation-title">
        {head}
        <Empty title="まだ配分がありません" action={<AppLink href={p.goalsHref}>目標を作る</AppLink>}>
          <p>目標を作ると、ここで層ごとに配れます。配り切れていない分は赤で残ります。</p>
        </Empty>
      </PageBody>
    );
  const items = [
    {
      value: "alloc",
      label: "配る",
      panel: (
        <AllocPanel {...p} open={setOpen} amounts={amounts} put={(id, v) => setAmounts({ ...amounts, [id]: v })} />
      ),
    },
    { value: "unassigned", label: `未配分 ${p.unassigned.length}`, panel: <UnassignedPanel {...p} /> },
    ...(p.solo || visibility.length === 0
      ? []
      : [
          {
            value: "visibility",
            label: `見せる範囲 ${visibility.length}`,
            panel: (
              <Stack>
                <Note>
                  層ごとに決めます。決めていない層は、上の層と同じになります。行の「変える」で、その層の見せる相手を変えられます。
                </Note>
                <ListTable label="見せる範囲" columns={visColumns(setOpen)} rows={visibility} rowKey={(r) => r.id} />
                <Callout>
                  「会社の売上の目標はグループに見せない。グループに降ろした受注の目標は、そのグループが見る」をここで決めます。
                </Callout>
                {p.canLayers ? (
                  <Row>
                    <Button variant="outlined" icon={<Plus size={16} />} onClick={() => setOpen({ kind: "layer" })}>
                      層を足す
                    </Button>
                  </Row>
                ) : null}
              </Stack>
            ),
          },
        ]),
    {
      value: "units",
      label: `単位の変換 ${conversions.length}`,
      panel: (
        <Stack>
          <Note>
            上と下で単位が違うところを、どうつなぐかを決めます。「変換して足す」は式で直して実績を積み上げ、「足さない」は仮説でつなぐだけです。
          </Note>
          {conversions.length === 0 ? <Text>下の目標はまだありません。配るか、つなぐと、ここに出ます。</Text> : null}
          <List label="単位の変換">
            {conversions.map((c) => (
              <Item
                key={c.id}
                lead={<ArrowRightLeft size={16} aria-hidden="true" />}
                title={`${c.from} → ${c.to}`}
                note={c.how}
                side={
                  c.editable ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`${c.from} → ${c.to} の変換を変える`}
                      onClick={() => setOpen({ kind: "conversion", id: c.id })}
                    >
                      変える
                    </Button>
                  ) : undefined
                }
              />
            ))}
          </List>
          {p.editable ? (
            <Row>
              {p.linkable.length > 0 ? (
                <Button variant="outlined" icon={<Plus size={16} />} onClick={() => setOpen({ kind: "conversion" })}>
                  変換を足す
                </Button>
              ) : null}
              <Button variant="ghost" icon={<Plus size={16} />} onClick={() => setOpen({ kind: "unit" })}>
                単位を作る
              </Button>
            </Row>
          ) : null}
        </Stack>
      ),
    },
    ...(p.solo
      ? []
      : [
          {
            value: "mode",
            label: "配り方",
            panel: (
              <Stack>
                <Note>
                  合意を取るか、そのまま指示するか。層ごとにいつもの配り方を持ち、目標 1 本ごとに変えられます。
                </Note>
                <ListTable
                  label="配り方"
                  columns={modeColumns(setOpen, p.editable)}
                  rows={modes}
                  rowKey={(r) => r.id}
                />
                <Callout>
                  「合意を取る」は、相手が受けるまで「合意待ち」になり、その分は未配分と同じく赤で見えます。「そのまま指示」はすぐ成立します。
                </Callout>
              </Stack>
            ),
          },
        ]),
  ];
  return (
    <PageBody labelledBy="goal-allocation-title">
      {head}
      {p.aiStopped ? (
        <Band
          tone="wait"
          title="AI は止まっています"
          sub="人が見る・押すものはそのままです。AI が配る・案を出す部分だけ止まっています。"
          acts={<AppLink href={p.repairHref}>止まっているものを直す</AppLink>}
        />
      ) : null}
      {sent ? (
        <Callout tone="info" title={p.solo ? "この配分で確定しました" : "配りました"}>
          {p.solo
            ? "あなたと自分のAIの目標値に入りました。"
            : "相手の「自分の目標」に目標値が出ました。合意を取る相手は、受けるまで「合意待ち」で残ります。"}
        </Callout>
      ) : null}
      <TabsScroll>
        <Tabs label="配分の区画" items={items} defaultValue={p.tab ?? "alloc"} />
      </TabsScroll>
      {open?.kind === "layer" ? <LayerDialog {...base} onSave={(name) => closeWhen(on.layer(name))} /> : null}
      {open?.kind === "unit" ? <UnitDialog {...base} onSave={(unit) => closeWhen(on.unit(unit))} /> : null}
      {visRow ? <VisibilityDialog {...base} row={visRow} onSave={(row) => closeWhen(on.visibility(row))} /> : null}
      {modeRow ? (
        <ModeDialog
          {...base}
          row={modeRow}
          thisGoal={p.thisGoalMode}
          goalEditable={p.editable}
          onSave={(v) => closeWhen(on.mode(modeRow, v))}
        />
      ) : null}
      {open?.kind === "conversion" ? (
        <ConversionDialog
          {...base}
          from={p.goal}
          row={convRow}
          linkable={p.linkable}
          onSave={(draft) => closeWhen(on.link(draft))}
        />
      ) : null}
      <Confirm
        open={open?.kind === "send"}
        onOpenChange={(o) => (o ? undefined : close())}
        tone="primary"
        title={`${p.goal} を${p.solo ? "この配分で確定" : "配り"}ますか`}
        description={
          p.solo
            ? "確定すると、あなたと自分のAIの目標値になります。あとから配り直せます。"
            : "配ると、相手の「自分の目標」に目標値が出ます。合意を取る相手は、受けるまで合意待ちで残ります。あとから配り直せます。"
        }
        confirmLabel={p.primary}
        {...(dropped.length > 0
          ? { caution: [`${dropped.join("・")} は数が空なので、配っていた目標を終えます（記録は残ります）`] }
          : {})}
        busy={p.busy ?? false}
        onConfirm={() =>
          void on.send(amounts).then((ok) => {
            setOpenRaw(null);
            if (!ok) return;
            setSent(true);
            setAmounts({});
          })
        }
      />
    </PageBody>
  );
}
