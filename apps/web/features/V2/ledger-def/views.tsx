"use client";
// 台帳の形 /settings/ledgers（K-2004・下絵）。見た目だけ（口を呼ばない）。この会社の台帳の項目と段階を決める。
//   台帳ごとに画面は作らない（D-039）・台帳は「計算しないが、結果は持つ」（D-038）。
//   一番上で「どのグループの台帳か」を選ぶ（本番の選ぶ欄 KSelect・グループは色のタグ）。グループにひも付けない「会社の全部で使う台帳」も選べる。
//   その下に、選んだグループが持つ台帳のタブ（ほかの画面の見え方の切り替えと同じ部品 Tabs）。「台帳を足す」は見出しの右。
//   段階は 1 行ずつ：つまみ（並べ替える）・色のタグ・名前を変える・消す。下に「段階を足す」。段階の名前はグループの台帳ごとに違う（右の箱に全部の台帳の段階を並べて見せる）。
//   「追加項目を足す」は項目の表の上の帯の右（表の下の端にくっつく位置には置かない）。
//   段階の札は色のタグ（台帳のカンバンの列の頭・表の段階と同じ物）。項目の表はチケットの一覧と同じ表（features/V2/list-table.tsx・探す欄と必須の札つき）。
import { Bot, Check, GripVertical, Pencil, Plus, X } from "lucide-react";
import { Button, Callout, ColorTag, Empty, KSelect, NoAccess, PageBody } from "@/components/k";
import { PageHeader, Row, Section, Tabs, type KOption } from "@/components/k";
import { Card, Item, List, Note, Split, Stack, Text } from "@/features/V2/parts";
import { HeadActs } from "@/features/V2/head-acts";
import { soon } from "@/features/V2/soon";
import { ListTable, type ListColumn, type ListGroup } from "@/features/V2/list-table";
import { dropProps, gripProps, type GripLive } from "@/features/F9/settings/use-grip-order";
import { GroupTag, setKey, setName } from "@/features/V2/records/ledgers";
import { type LedgerSet, type RecordsStage } from "@/features/V2/records/ledgers";
import "./ledger-def.css";
import "@/features/V2/list-roomy.css";

export interface LedgerField {
  id: string;
  name: string;
  /** 種類の字（文字・金額（円）・割合（%）・選択（…）・メンバー） */
  type: string;
  required: boolean;
}

export interface LedgerDefViewProps {
  /** この会社の台帳（グループごとの組。group の無い組＝会社の全部で使う台帳）。台帳が 0 個なら空の形 */
  sets: readonly LedgerSet[];
  /** いま選んでいるグループの鍵（グループの id・会社の全部は "all"）。無ければ最初の組 */
  group?: string;
  /** いま形を見ている台帳の id（無ければ、選んだグループの最初の台帳）。段階の並びはその台帳の物を出す */
  current?: string;
  fields: readonly LedgerField[];
  /** 項目を足した時に、自分のAI が言うこと */
  advice?: { ai: string; text: string };
  aiStopped?: boolean;
  /** 形を変えられない人が開いた（断る） */
  forbidden?: boolean;
  /** 断る形の「マネージャーに頼む」を押した時 */
  onAskManager?: () => void;
  /** 断る形の「台帳へ戻る」の行き先（無ければ本体の道 /records） */
  recordsHref?: string;
  /** 押した時の口（下絵の入れ物 flow.tsx が渡す。渡さなければ描くだけ） */
  acts?: LedgerDefActs;
}
export interface LedgerDefActs {
  /** 「どのグループの台帳か」を選んだ（グループの鍵）・台帳のタブを選んだ（台帳の id） */
  onGroup: (key: string) => void;
  onLedger: (id: string) => void;
  /** 選べないグループの鍵（まだ開けない台帳の組） */
  groupOff: readonly string[];
  /** 段階の行・項目の行の × */
  onStageRemove: (name: string) => void;
  onFieldRemove: (id: string) => void;
  /** 題の帯の「保存する」「やめる」 */
  onSave: () => void;
  onCancel: () => void;
  /** ここから下は本体の入れ物（K-2018）が渡す。渡さなければ今までどおり（下絵） */
  /** 段階のつまみの並べ替え（つかむ・動かす・落とす）。つまみと行の鍵は段階の名前 */
  onStageMove?: GripLive;
  /** 書く口の答えを待つ間（「保存する」「やめる」・×・つまみは押せない） */
  busy?: boolean;
  /** 最後に読んだ形から変えたか（変えていなければ「保存する」「やめる」は押せない）。渡さなければいつも押せる */
  dirty?: boolean;
  /** 選んだ台帳の形を変えられない人（読めるが、×・つまみ・「保存する」は押せない形） */
  readOnly?: boolean;
  /** 「マネージャーに頼む」の答えを待つ間 */
  asking?: boolean;
}

/** 書けない台帳の押せない形に付ける字 */
export const READ_ONLY = "この台帳の形を変える権限がありません";
/** 行の × に渡す物：書けない台帳は押せない形（訳つき）・待つ間は押せない・それ以外は押した時の口 */
function removeProps(a: LedgerDefActs | undefined, onClick: (() => void) | undefined) {
  if (a?.readOnly) return { "aria-disabled": true, tabIndex: -1, title: READ_ONLY } as const;
  return { ...(a?.busy ? { disabled: true } : {}), ...(onClick ? { onClick } : {}) };
}

const SUB =
  "グループ（部署）ごとの台帳の、段階（カンバンの列）と項目（表の列）を決める所です。台帳ごとに画面は作りません";

/** 段階の並び：1 行ずつ（つまみで並べ替える・色のタグ・名前を変える・消す）。下に「段階を足す」 */
function Stages({ stages, acts }: { stages: readonly RecordsStage[]; acts?: LedgerDefActs | undefined }) {
  const live = acts?.onStageMove;
  const locked = acts?.readOnly ? READ_ONLY : undefined;
  return (
    <div className="k-v2ld-stages">
      <List label="段階の並び">
        {stages.map((s, i) => (
          <Item
            key={s.name}
            drop={dropProps(s.name, locked ? undefined : live)}
            lead={
              <Button
                variant="ghost"
                size="sm"
                aria-label={`段階「${s.name}」をつかんで並べ替える`}
                icon={<GripVertical size={16} />}
                {...gripProps({ id: s.name, locked }, live)}
              />
            }
            title={<ColorTag color={s.color}>{s.name}</ColorTag>}
            note={s.done ? `${i + 1} 番目・終わりの段階` : `${i + 1} 番目`}
            side={
              <Row>
                {/* 名前を変える欄・足す欄はまだ無い（準備中の形で置く） */}
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`段階「${s.name}」の名前を変える`}
                  icon={<Pencil size={16} />}
                  {...soon("名前を変える")}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`段階「${s.name}」を消す`}
                  icon={<X size={16} />}
                  {...removeProps(acts, acts ? () => acts.onStageRemove(s.name) : undefined)}
                />
              </Row>
            }
          />
        ))}
      </List>
      <Row>
        <Button variant="outlined" size="sm" icon={<Plus size={16} />} {...soon("段階を足す")}>
          段階を足す
        </Button>
      </Row>
    </div>
  );
}

/** グループの顔（色のタグ） */
const groupLook = ({ name, color }: NonNullable<LedgerSet["group"]>): NonNullable<KOption["look"]> => ({
  kind: "group",
  name,
  color,
});

/** 一番上の「どのグループの台帳か」の選び肢：グループは色のタグ・会社の全部で使う台帳は字 */
function groupOptions(sets: readonly LedgerSet[], off: readonly string[]): KOption[] {
  return sets.map((s) => ({
    value: setKey(s),
    ...(off.includes(setKey(s)) ? { disabled: true } : {}),
    label: setName(s.group),
    look: s.group ? groupLook(s.group) : { kind: "plain", name: "会社の全部で使う台帳", sub: "グループにひも付けない" },
  }));
}

/** 右の箱：全部の台帳の段階を、グループごとに並べる（段階の名前がグループごとに違う事が見える） */
function StagesByGroup({ sets, currentId }: { sets: readonly LedgerSet[]; currentId: string }) {
  return (
    <Card title="グループごとの段階">
      <Note>段階の名前と並びは、グループの台帳ごとに決めます。</Note>
      <ul className="k-v2ld-all" aria-label="グループごとの台帳と段階">
        {sets.flatMap((s) =>
          s.ledgers.map((l) => (
            <li key={l.id} className="k-v2ld-all-row" aria-current={l.id === currentId ? "true" : undefined}>
              <span className="k-v2ld-all-head">
                <GroupTag group={s.group} size="sm" />
                <span className="k-v2ld-all-name">{l.name}</span>
              </span>
              <span className="k-v2ld-all-stages">
                {l.stages.map((st) => (
                  <ColorTag key={st.name} color={st.color} size="sm">
                    {st.name}
                  </ColorTag>
                ))}
              </span>
            </li>
          )),
        )}
      </ul>
    </Card>
  );
}

const fieldCols = (acts: LedgerDefActs | undefined): readonly ListColumn<LedgerField>[] => [
  { key: "name", header: "項目", cell: (f) => f.name },
  { key: "type", header: "種類", cell: (f) => f.type },
  {
    key: "required",
    header: "必須",
    cell: (f) =>
      f.required ? (
        <span className="k-v2ld-mark">
          <Check size={16} aria-hidden="true" /> 必須
        </span>
      ) : (
        "—"
      ),
  },
  {
    key: "acts",
    header: "操作",
    cell: (f) => (
      <Button
        variant="ghost"
        size="sm"
        aria-label={`追加項目「${f.name}」を消す`}
        icon={<X size={16} />}
        {...removeProps(acts, acts ? () => acts.onFieldRemove(f.id) : undefined)}
      />
    ),
  },
];
const FIELD_GROUPS: readonly ListGroup<LedgerField>[] = [
  {
    key: "required",
    label: "必須",
    options: [
      { value: "yes", label: "必須", match: (f) => f.required },
      { value: "no", label: "任意", match: (f) => !f.required },
    ],
  },
];

function Fields({ fields, acts }: { fields: readonly LedgerField[]; acts?: LedgerDefActs | undefined }) {
  return (
    <ListTable
      className="k-v2lt-roomy"
      label="項目の一覧"
      search={{ label: "項目を探す（名前・種類）", text: (f) => `${f.name} ${f.type}` }}
      columns={fieldCols(acts)}
      rows={fields}
      rowKey={(f) => f.id}
      groups={FIELD_GROUPS}
      acts={
        <Button variant="outlined" size="sm" icon={<Plus size={16} />} {...soon("追加項目を足す")}>
          追加項目を足す
        </Button>
      }
    />
  );
}

export function LedgerDefView(p: LedgerDefViewProps) {
  const set = p.sets.find((s) => setKey(s) === p.group) ?? p.sets[0];
  const cur = set?.ledgers.find((l) => l.id === p.current) ?? set?.ledgers[0];

  if (p.forbidden) {
    return (
      <PageBody labelledBy="ledger-def-title">
        <PageHeader id="ledger-def-title" title="台帳の形" sub={SUB} />
        <NoAccess
          acts={[p.onAskManager ?? (() => undefined), p.recordsHref ?? "/records"]}
          {...(p.acts?.asking ? { busy: true } : {})}
        />
      </PageBody>
    );
  }
  if (!set || !cur) {
    return (
      <PageBody labelledBy="ledger-def-title">
        <PageHeader id="ledger-def-title" title="台帳の形" sub={SUB} />
        <Empty
          title="まだ台帳がありません"
          action={
            <Button icon={<Plus size={16} />} {...soon("台帳を足す")}>
              台帳を足す
            </Button>
          }
        >
          営業の案件・受託開発の制作の進み・経理の請求のように、グループ（部署）ごとに追いかけたいものを台帳にします。最初の台帳を足すと、ここで項目と段階を決められます。
        </Empty>
      </PageBody>
    );
  }
  /** 「保存する」「やめる」を押せない間：答えを待つ間・変えていない時 */
  const still = p.acts?.busy === true || p.acts?.dirty === false;
  const body = (
    <Split
      main={
        <>
          {/* 左の最初の区画：見出しの上の余白を取らない（右の箱と頭をそろえる・ledger-def.css） */}
          <div className="k-v2ld-first">
            <Section title={`${setName(set.group)}の台帳「${cur.name}」の段階`}>
              <Stages stages={cur.stages} acts={p.acts} />
            </Section>
          </div>
          <Section title="項目">
            <Fields fields={p.fields} acts={p.acts} />
          </Section>
        </>
      }
      side={
        <>
          <Card title="既存への影響">
            <Text>
              {`${setName(set.group)}の台帳「${cur.name}」には ${cur.count} 件あります。項目を消すと値も消えます。段階を消すと、その段階にある分は「未設定」になります。ほかのグループの台帳は変わりません。`}
            </Text>
          </Card>
          <StagesByGroup sets={p.sets} currentId={cur.id} />
          {p.advice && !p.aiStopped ? (
            <Card
              tone="ai"
              title={
                <>
                  <Bot size={16} aria-hidden="true" /> {p.advice.ai}
                </>
              }
            >
              <Text>{p.advice.text}</Text>
            </Card>
          ) : null}
          <Card tone="quiet" title="計算しないが、結果は持つ">
            <Note>
              請求や会計の計算は、それ専用のサービスに任せます。Kaname
              の台帳は「結果」だけを持ちます（請求済み・入金済み・金額）。だから台帳の形は自由に変えられます。
            </Note>
          </Card>
        </>
      }
    />
  );
  return (
    <PageBody labelledBy="ledger-def-title">
      <PageHeader
        id="ledger-def-title"
        title="台帳の形"
        sub={SUB}
        actions={
          <HeadActs>
            <Button variant="outlined" icon={<Plus size={16} />} {...soon("台帳を足す")}>
              台帳を足す
            </Button>
            <Button variant="ghost" onClick={p.acts?.onCancel} disabled={still}>
              やめる
            </Button>
            {p.acts?.readOnly ? (
              <Button icon={<Check size={16} />} aria-disabled tabIndex={-1} title={READ_ONLY}>
                保存する
              </Button>
            ) : (
              <Button icon={<Check size={16} />} onClick={p.acts?.onSave} disabled={still}>
                保存する
              </Button>
            )}
          </HeadActs>
        }
      />
      <Stack>
        {p.aiStopped ? (
          <Callout tone="warn" title="AI は止まっています">
            項目と段階を決めて保存するのはそのままできます。足した項目を過去の分まで埋める所だけ止まっています。運営が直しています。
          </Callout>
        ) : null}
        <div className="k-v2ld-group">
          <KSelect
            label="どのグループの台帳か"
            name="ledger-group"
            options={groupOptions(p.sets, p.acts?.groupOff ?? [])}
            value={setKey(set)}
            {...(p.acts ? { onChange: (v: string | null) => (v ? p.acts?.onGroup(v) : undefined) } : {})}
            description="台帳はグループ（部署）ごとに持てます。グループにひも付けない「会社の全部で使う台帳」も選べます。"
          />
        </div>
        <Tabs
          label={`${setName(set.group)}の台帳`}
          value={cur.id}
          {...(p.acts ? { onValueChange: p.acts.onLedger } : {})}
          items={set.ledgers.map((l) => ({
            value: l.id,
            label: `${l.name} ${l.count} 件`,
            panel: l.id === cur.id ? body : null,
          }))}
        />
      </Stack>
    </PageBody>
  );
}
