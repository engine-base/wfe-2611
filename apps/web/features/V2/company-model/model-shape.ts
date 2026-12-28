// 会社モデル /company-model（K-2020）：口 getCompanyModel の答えと、スキルの口（K-2021）・くり返すチケットの口（K-2022）の行を、
//   下絵と同じ部品 CompanyModelView の値（CompanyModelViewProps）にする純粋な関数。React を読まない・口を呼ばない・受け取った値を入れ替えない。
//   字の決まりは 11_tickets/K-2020.md の「画面の字」。AI に文を作らせず、版の記録から決まった形の文を組む
import type {
  CompanyModelViewProps,
  ModelPart,
  ModelReader,
  PairRow,
  PartRow,
  PartViz,
  TemplateRow,
  VersionRow,
} from "./views";

export interface CompanyModelTemplateData {
  id: string;
  name: string;
  source: "company" | "ops";
  is_base: boolean;
  version_no: number;
  saved_at: string;
}
export interface GoalTopData {
  id: string;
  name: string | null;
  target_value: string | null;
  unit: string | null;
  progress_pct: number | null;
}
export interface VersionChangeData {
  part: string;
  count: number;
  names: readonly string[];
}
export interface VersionData {
  no: number;
  date: string;
  changes: readonly VersionChangeData[];
  by: readonly { id: string; name: string }[];
}
/** 口 getCompanyModel の答え（data）の形 */
export interface CompanyModelData {
  workspace: { name: string };
  version: { no: number; changed_on: string | null };
  layers: readonly { id: string; label: string; order_no: number }[];
  parts: {
    goal: { count: number; depth: number; unallocated: number; top: readonly GoalTopData[] };
    ledger: {
      count: number;
      rows: readonly {
        id: string;
        name: string | null;
        stages: number;
        records: number;
        by_stage: readonly { label: string; count: number }[];
      }[];
    };
    org: {
      members: number;
      invited: number;
      admins: readonly string[];
      others: readonly { name: string; invited: boolean }[];
      others_more: number;
      ais: readonly string[];
      ais_more: number;
    };
    rule: {
      count: number;
      company: number;
      group: number;
      personal: number;
      top: readonly { id: string; title: string; place: "company" | "group" | "personal" }[];
    };
    memory: {
      count: number;
      company: number;
      group: number;
      personal: number;
      ai: number;
      pending: number;
      recent: readonly string[];
    };
  };
  changed: Readonly<Record<string, { no: number; count: number }>>;
  versions: readonly VersionData[];
  templates: readonly CompanyModelTemplateData[];
}
/** スキルの口の 1 行のうち、この画面が読む欄 */
export interface SkillRow {
  name: string;
  out: string;
}
/** くり返すチケットの口の 1 行のうち、この画面が読む欄 */
export interface RepeatRow {
  title: string;
  time: string;
  paused: boolean;
  next_kind: string;
  scope_name?: string;
}
export interface ModelViewOpts {
  aiName: string;
  aiStopped: boolean;
  /** その道の画面がもう在るか（無い間はリンクにしない） */
  built: (route: string) => boolean;
  skills: { rows: readonly SkillRow[]; count: number } | null;
  repeats: readonly RepeatRow[] | null;
}

const CORE_NOTE =
  "目標・台帳・くり返すチケット・スキル・組織・決まり・記憶を、1 つの定義として持っています。画面も AI も自動実行も、この定義を読んで動きます。";
const TEMPLATE_NOTE =
  "テンプレは勝手には共有されません。運営が配ったもの・会社で作ったもの・自分で公開したものだけです。業種ごとの別の製品は作りません。定義の写しが違うだけです。";
const SOLO_VERSION = "層が無い会社（会社 → あなた → 自分のAI の 3 段）";
const SOLO_NOTE = "人を招くと「層」が増え、目標は層ごとに配れるようになります。";
const NO_REPEAT_TIME = "くり返すチケットを決めると、決めた時刻に動く";
const UNREADABLE = "読めませんでした。開き直してください";
const NO_NAME = "（名前なし）";
const NO_GOAL = "目標はまだありません";

/** 変更の字で使う札の名前（知らない part はその字のまま） */
const PART_WORD: Readonly<Record<string, string>> = {
  goal: "目標",
  ledger: "台帳の形",
  duty: "くり返すチケット",
  staff: "スキル",
  org: "組織",
  rule: "決まり",
  memory: "記憶",
};
const RULE_PLACE: Readonly<Record<string, { label: string; tone: "warning" | "neutral" }>> = {
  company: { label: "会社", tone: "warning" },
  group: { label: "グループ", tone: "neutral" },
  personal: { label: "自分", tone: "neutral" },
};

/** "2026-12-08" → "12/8"（形が違えば元の字） */
export function mdOf(ymd: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(ymd);
  return m ? `${Number(m[1])}/${Number(m[2])}` : ymd;
}

/** 稼働状況の答えの中で、AI の実行（runs）が止まっているか。形が違う・無い時は偽（投げない） */
export function aiStoppedOf(status: unknown): boolean {
  if (!status || typeof status !== "object") return false;
  const list: unknown = (status as { components?: unknown }).components;
  if (!Array.isArray(list)) return false;
  return list.some((c: unknown) => {
    if (!c || typeof c !== "object") return false;
    const o = c as { key?: unknown; state?: unknown };
    return o.key === "runs" && o.state === "down";
  });
}

const amountOf = (g: GoalTopData): string | undefined => {
  if (g.target_value === null) return undefined;
  const n = Number(g.target_value);
  const text = Number.isFinite(n) ? n.toLocaleString("ja-JP") : g.target_value;
  return `${text}${g.unit ?? ""}`;
};

/** 版の 1 つの変更の 1 行の字 */
function changeWord(c: VersionChangeData): string {
  const word = PART_WORD[c.part] ?? c.part;
  if (c.part === "memory") return `記憶 ${c.count} 件`;
  const first = c.names[0];
  if (first === undefined) return `${word} ${c.count} 件`;
  return `${word}「${first}」${c.count >= 2 ? ` ほか ${c.count - 1} 件` : ""}`;
}

/** 札の札（その版で変わったところ）。1 つ前の版までに付ける */
function changedOf(d: CompanyModelData, part: string): string | undefined {
  const c = d.changed[part];
  if (!c || c.no < d.version.no - 1) return undefined;
  if (part === "goal") return `第 ${c.no} 版で改訂`;
  if (part === "memory") return `第 ${c.no} 版で ＋${c.count}`;
  return `第 ${c.no} 版で変更`;
}

interface PartBase {
  title: string;
  count: string;
  viz: PartViz;
  foot: string;
  href?: string | undefined;
}
function partOf(d: CompanyModelData, id: ModelPart["icon"], p: PartBase): ModelPart {
  const changed = changedOf(d, id);
  return {
    id,
    icon: id,
    title: p.title,
    count: p.count,
    viz: p.viz,
    foot: p.foot,
    ...(p.href ? { href: p.href } : {}),
    ...(changed ? { changed } : {}),
  };
}

function goalPart(d: CompanyModelData, o: ModelViewOpts): ModelPart {
  const g = d.parts.goal;
  const allPct = g.top.length > 0 && g.top.every((t) => typeof t.progress_pct === "number");
  const viz: PartViz = allPct
    ? {
        kind: "meters",
        rows: g.top.map((t) => ({
          label: `${t.name ?? NO_NAME} ${amountOf(t) ?? "—"}`,
          value: t.progress_pct ?? 0,
          max: 100,
          text: `${t.progress_pct ?? 0}%`,
        })),
      }
    : { kind: "pairs", rows: g.top.map((t) => ({ k: t.name ?? NO_NAME, v: amountOf(t) ?? "—" })) };
  return partOf(d, "goal", {
    title: "目標",
    count: `${g.depth} 層`,
    viz,
    foot: g.count === 0 ? NO_GOAL : `未配分 ${g.unallocated}`,
    href: o.built("/goals") ? "/goals" : undefined,
  });
}

function ledgerPart(d: CompanyModelData, o: ModelViewOpts): ModelPart {
  const l = d.parts.ledger;
  const rows: PairRow[] = l.rows.slice(0, 3).map((r) => {
    const stages = r.by_stage
      .filter((s) => s.count >= 1)
      .map((s) => `${s.label} ${s.count}`)
      .join("・");
    return {
      k: r.name ?? NO_NAME,
      v: r.records >= 1 ? `${r.stages} 段階 · ${r.records} 件（${stages}）` : `${r.stages} 段階`,
    };
  });
  return partOf(d, "ledger", {
    title: "台帳の形",
    count: `${l.count} 台帳`,
    viz: { kind: "pairs", rows },
    foot: "段階・項目・集計は会社ごとに決める",
    href: o.built("/settings/ledgers") ? "/settings/ledgers" : undefined,
  });
}

/** くり返すチケットの行：どの行にもグループの名前が在ればグループごと、無ければ題の行 */
function dutyRows(live: readonly RepeatRow[]): PairRow[] {
  const named = live.every((r) => typeof r.scope_name === "string" && r.scope_name.length > 0);
  if (!named || live.length === 0)
    return live.slice(0, 3).map((r) => ({ k: r.title, v: r.paused ? "止めている" : "動いている" }));
  const groups = new Map<string, string[]>();
  for (const r of live) {
    const name = r.scope_name ?? "";
    groups.set(name, [...(groups.get(name) ?? []), r.title]);
  }
  return [...groups.entries()]
    .sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .slice(0, 3)
    .map(([name, titles]) => ({ k: `${name} ${titles.length}`, v: titles.slice(0, 2).join(" · ") }));
}

function dutyPart(d: CompanyModelData, o: ModelViewOpts): ModelPart {
  const title = "くり返すチケット";
  if (o.repeats === null)
    return partOf(d, "duty", {
      title,
      count: "—",
      viz: { kind: "pairs", rows: [] },
      foot: UNREADABLE,
      href: "/tickets",
    });
  const live = o.repeats.filter((r) => r.next_kind !== "off");
  const c = d.changed["duty"];
  const names = c ? (d.versions.find((v) => v.no === c.no)?.changes.find((x) => x.part === "duty")?.names ?? []) : [];
  return partOf(d, "duty", {
    title,
    count: `${live.length} 件`,
    viz: { kind: "pairs", rows: dutyRows(live) },
    foot: names.length >= 1 ? names.join(" · ") : `止めている ${live.filter((r) => r.paused).length} 件`,
    href: "/tickets",
  });
}

function staffPart(d: CompanyModelData, o: ModelViewOpts): ModelPart {
  const href = o.built("/ai/skills") ? "/ai/skills" : undefined;
  if (o.skills === null)
    return partOf(d, "staff", {
      title: "スキル",
      count: "—",
      viz: { kind: "items", rows: [] },
      foot: UNREADABLE,
      href,
    });
  const rows: PartRow[] = o.skills.rows
    .slice(0, 3)
    .map((s): PartRow =>
      s.out === "none"
        ? { title: s.name, note: "承認なしで実行できる", badge: { label: "出ない", tone: "success" } }
        : { title: s.name, note: "外に出る前に人が承認する", badge: { label: "承認が要る", tone: "warning" } },
    );
  return partOf(d, "staff", {
    title: "スキル",
    count: `${o.skills.count} つ`,
    viz: { kind: "items", rows },
    foot: "運営が配る · 自分のAI で使う",
    href,
  });
}

/** 人の名前の最初の空白（半角・全角）より前に「のAI」を付ける */
const aiWord = (name: string): string => `${name.split(/[ 　]/)[0] ?? name}のAI`;

function orgPart(d: CompanyModelData): ModelPart {
  const g = d.parts.org;
  const rows: PairRow[] = [{ k: "代表", v: g.admins.join(" · ") }];
  if (g.others.length > 0) {
    const people = g.others.map((p) => `${p.name}${p.invited ? "（招待中）" : ""}`).join(" · ");
    rows.push({ k: "メンバー", v: `${people}${g.others_more >= 1 ? ` ほか ${g.others_more} 人` : ""}` });
  }
  if (g.ais.length > 0)
    rows.push({
      k: "1 人ずつのAI",
      v: `${g.ais.map(aiWord).join(" · ")}${g.ais_more >= 1 ? ` ほか ${g.ais_more}` : ""}`,
    });
  return partOf(d, "org", {
    title: "組織",
    count: `${g.members} 人`,
    viz: { kind: "pairs", rows },
    foot:
      d.layers.length >= 1
        ? `層：${d.layers.map((l) => l.label).join(" › ")}（この会社の呼び方）`
        : "層はまだありません",
    href: "/members",
  });
}

function rulePart(d: CompanyModelData): ModelPart {
  const r = d.parts.rule;
  const rows: PartRow[] = r.top.map((t): PartRow => {
    const badge = RULE_PLACE[t.place];
    return { title: t.title, ...(badge ? { badge } : {}) };
  });
  return partOf(d, "rule", {
    title: "決まり（ナレッジ）",
    count: `${r.count} ページ`,
    viz: { kind: "items", rows },
    foot: `ナレッジに書く（会社 ${r.company} · グループ ${r.group} · 自分 ${r.personal}）· 確実に止める物は運営のフック`,
    href: "/knowledge",
  });
}

function memoryPart(d: CompanyModelData): ModelPart {
  const m = d.parts.memory;
  const rows: PairRow[] = [
    { k: "会社", v: `${m.company} 件` },
    { k: "グループ", v: `${m.group} 件` },
    { k: "個人", v: `${m.personal} 件` },
    { k: "自分のAI", v: `${m.ai} 件` },
    { k: "確認待ち", v: `${m.pending} 件` },
  ];
  return partOf(d, "memory", {
    title: "記憶とナレッジ",
    count: `${m.count} 件`,
    viz: { kind: "pairs", rows },
    foot: m.recent.length > 0 ? m.recent.join(" · ") : "記憶はまだありません",
    href: "/ai/talk",
  });
}

function readersOf(o: ModelViewOpts): ModelReader[] {
  const times = [...new Set((o.repeats ?? []).filter((r) => r.next_kind !== "off").map((r) => r.time))]
    .sort()
    .slice(0, 3);
  return [
    { id: "screen", icon: "screen", title: "画面", note: "どの画面も、この定義どおりに描く" },
    {
      id: "staff",
      icon: "staff",
      title: "1 人ずつのAI",
      note: "くり返すチケット・ナレッジの決まり・記憶を読み、スキルを使って動く",
    },
    { id: "auto", icon: "auto", title: "自動実行", note: times.length > 0 ? times.join(" ／ ") : NO_REPEAT_TIME },
  ];
}

const bodyOf = (no: number): string => (no >= 1 ? `第 ${no} 版の写し` : "いまの定義の写し");

function templatesOf(d: CompanyModelData): TemplateRow[] {
  const saved: TemplateRow[] = d.templates.map((t): TemplateRow => ({
    id: t.id,
    name: t.name,
    source: t.source === "ops" ? "運営が配った" : "会社で作った",
    body: bodyOf(t.version_no),
    act: t.is_base ? "base" : "saved",
  }));
  return [
    ...saved,
    { id: "current", name: "自社のいまの定義", source: "会社で作った", body: bodyOf(d.version.no), act: "save" },
  ];
}

function versionsOf(d: CompanyModelData): VersionRow[] {
  return d.versions.map((v) => ({
    id: `v${v.no}`,
    version: `第 ${v.no} 版`,
    at: mdOf(v.date),
    what: v.changes.map(changeWord).join(" · "),
    by: v.by.length > 0 ? v.by.map((b) => b.name).join(" · ") : "—",
  }));
}

function soloOf(d: CompanyModelData, o: ModelViewOpts): CompanyModelViewProps["solo"] {
  const top = d.parts.goal.top;
  const first = top[0];
  const editHref = first && o.built("/goals/:id/edit") ? `/goals/${first.id}/edit` : undefined;
  const skills = o.skills ? o.skills.rows.slice(0, 3).map((s) => s.name) : [];
  return {
    top: {
      id: "company",
      title: "会社（あなた）",
      note: top.length > 0 ? top.map((t) => `${t.name ?? NO_NAME} ${amountOf(t) ?? "—"}`).join(" · ") : NO_GOAL,
    },
    nodes: [
      { id: "me", title: "あなた", note: d.parts.org.admins[0] ?? "" },
      { id: "ai", title: o.aiName, note: skills.join(" · ") },
    ],
    note: SOLO_NOTE,
    ...(editHref ? { editHref } : {}),
  };
}

/** 口の答えを、下絵と同じ部品の値にする */
export function modelViewOf(d: CompanyModelData, o: ModelViewOpts): CompanyModelViewProps {
  const no = d.version.no;
  const isSolo = d.layers.length === 0 && d.parts.org.members === 1 && d.parts.org.invited === 0;
  const version = isSolo
    ? `会社モデル · 第 ${no} 版 · ${SOLO_VERSION}`
    : no >= 1
      ? `会社モデル · 第 ${no} 版 · ${mdOf(d.version.changed_on ?? "")}`
      : "会社モデル · 版はまだありません";
  const latest = d.versions[0];
  const recent =
    !o.aiStopped && latest
      ? {
          aiName: o.aiName,
          text: `第 ${latest.no} 版で変わったのは ${latest.changes.length} か所です。${latest.changes.map(changeWord).join("、")}。`,
        }
      : undefined;
  const solo = isSolo ? soloOf(d, o) : undefined;
  const goalsHref = o.built("/goals") ? "/goals" : undefined;
  return {
    core: { version, title: `${d.workspace.name} の定義`, note: CORE_NOTE },
    readers: readersOf(o),
    parts: [goalPart(d, o), ledgerPart(d, o), dutyPart(d, o), staffPart(d, o), orgPart(d), rulePart(d), memoryPart(d)],
    versions: versionsOf(d),
    templates: templatesOf(d),
    templateNote: TEMPLATE_NOTE,
    aiStopped: o.aiStopped,
    empty: d.parts.goal.count === 0 && d.parts.ledger.count === 0,
    ...(recent ? { recent } : {}),
    ...(solo ? { solo } : {}),
    ...(goalsHref ? { goalsHref } : {}),
  };
}
