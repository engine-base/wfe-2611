// 運営：配るもの の「zip を上げる」（前の「スキルをアップロード」）の決まり（K-2011・決める人 2026-12-27「普通にスキルはアップロードできるような形じゃないとおかしい」「スキルを作る所を、Claude のスキルの形に」）。
//   受ける形式：スキル名のフォルダ（SKILL.md ＋ 任意で references/・scripts/・assets/・evals/evals.json）をまとめた圧縮ファイル（.zip）1 つ。
//   値を受けて新しい値を返すだけ（画面も置き場も持たない）。選んだ .zip の中は skill-zip.ts が読む。小窓の「見本の zip で試す」だけは、見本の値を入れる（ファイルの名前で引く）
import type { AbilityOut, CatalogAbility, PlanKey, PlanName } from "./abilities";
import { planNamesOf, versionNo } from "./shape";
import { EMPTY_FOLDER, type SkillFolder } from "./skill-folder";

/** 受ける圧縮ファイルの拡張子（input の accept と、画面の説明に使う） */
export const SKILL_PACKAGE_EXT = ".zip";

/** 圧縮ファイルから読めた中身（SKILL.md の 名前・目的・手順・外に出るか・要るログイン情報・配るプラン） */
export interface UploadRead {
  name: string;
  summary: string;
  what: string;
  steps: readonly string[];
  out: AbilityOut;
  /** 使うのに要るログイン情報の名前（要らなければ持たない） */
  login?: string;
  plans: readonly PlanKey[];
  /** 確認項目・完了の条件（SKILL.md に在れば） */
  checks?: readonly string[];
  done?: string;
  /** スキルのフォルダの中身（SKILL.md の name・description、references/・scripts/、頼み方の例） */
  folder?: SkillFolder;
  /** 入れなかった assets/ のファイルの数（テンプレの出どころは「テンプレ」のタブの 1 つだけ） */
  skipped?: number;
}

/** 小窓の見え方：pick＝入れる前／reading＝読み込み中／bad＝形式が合わない／same＝同じ名前がある（入った後は小窓を閉じ、下書きの行の中身を開く） */
export type UploadLook = "pick" | "reading" | "bad" | "same";
/** 同じ名前が在った時の入れ方：version＝新しい版として入れる／rename＝別の名前で入れる */
export type UploadHow = "version" | "rename";

export interface UploadState {
  look: UploadLook;
  /** 選んだファイルの名前（入れる前は空） */
  file: string;
  /** 形式が合わない時の訳（.zip として読めない・SKILL.md が無い など。無ければ「.zip ではない」） */
  why?: string;
  /** 同じ名前が在った時：読めた中身 */
  read?: UploadRead;
  how: UploadHow;
  /** 別の名前で入れる時の名前 */
  rename: string;
  /** 別の名前の欄の誤り */
  renameError?: string;
  /** 入れるスキルに付けるタグの id（ファイルを選ぶ前に選ぶ。入れた後も、開いた中身で付け外しできる） */
  tags: readonly string[];
}

/** 入れる前の小窓 */
export const UPLOAD_PICK: UploadState = { look: "pick", file: "", how: "version", rename: "", tags: [] };

/** 受ける形式のファイルか（名前の終わりが .zip） */
export const isSkillPackage = (file: string): boolean => file.toLowerCase().endsWith(SKILL_PACKAGE_EXT);

/** ファイルの名前（拡張子を除く）で、読めた中身の見本を引く。無ければ fallback */
export function readOfFile(
  file: string,
  reads: Readonly<Record<string, UploadRead>>,
  fallback: UploadRead,
): UploadRead {
  const stem = file.slice(0, file.length - SKILL_PACKAGE_EXT.length).toLowerCase();
  return reads[stem] ?? fallback;
}

/** 別の名前で入れる時の誤り（空・もう在る名前） */
export function renameError(name: string, names: readonly string[]): string | undefined {
  const n = name.trim();
  if (n === "") return "名前を入れてください";
  if (names.includes(n)) return "同じ名前のスキルがもう在ります。別の名前にしてください";
  return undefined;
}

/** 読めた中身 → 下書きの行（まだ配っていない。中身を確かめてから版を出して配る） */
export function abilityOfRead(
  read: UploadRead,
  id: string,
  name: string,
  file: string,
  defs: readonly PlanName[],
  today: string,
  tags: readonly string[],
): CatalogAbility {
  const version = "v1（下書き）";
  return {
    id,
    name,
    summary: read.summary,
    version,
    state: "draft",
    plans: read.plans,
    out: read.out,
    ...(read.login ? { login: read.login } : {}),
    using: 0,
    tags,
    templates: [],
    folder: read.folder ?? EMPTY_FOLDER,
    body: {
      what: read.what,
      steps: read.steps,
      checks: read.checks ?? [],
      done: read.done ?? "",
      history: [{ k: version, v: `まだ配っていない。${today} に ${file} をアップロードした` }],
      sent: [
        { k: "配るプラン", v: `${planNamesOf(defs, read.plans)}（配る予定）` },
        { k: "使っているワークスペース", v: "0 か所" },
      ],
    },
  };
}

/** もう在るスキルに、読めた中身を新しい版の下書きとして入れた行（いまの版は配ったまま。版を出すまで利用者の側は変わらない）。
 *  tags＝小窓で選んだタグ（もう付いているタグに足す） */
export function abilityWithPending(
  a: CatalogAbility,
  read: UploadRead,
  file: string,
  today: string,
  tags: readonly string[],
): CatalogAbility {
  const pending = `v${versionNo(a.version) + 1}`;
  const rest = Object.fromEntries(Object.entries(a).filter(([k]) => k !== "login")) as Omit<CatalogAbility, "login">;
  return {
    ...rest,
    summary: read.summary,
    out: read.out,
    ...(read.login ? { login: read.login } : {}),
    tags: [...a.tags, ...tags.filter((t) => !a.tags.includes(t))],
    pending,
    folder: read.folder ?? { ...a.folder, tried: false },
    body: {
      ...a.body,
      what: read.what,
      steps: read.steps,
      ...(read.checks ? { checks: read.checks } : {}),
      ...(read.done === undefined ? {} : { done: read.done }),
      history: [
        { k: `${pending}（下書き）`, v: `まだ配っていない。${today} に ${file} をアップロードした` },
        ...a.body.history.filter((h) => !h.k.endsWith("（下書き）")),
      ],
    },
  };
}
