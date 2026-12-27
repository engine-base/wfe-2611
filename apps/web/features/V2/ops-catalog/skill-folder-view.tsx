"use client";
// 運営：配るもの の、スキルのフォルダの見え方（K-2011・決める人 2026-12-27「スキルを作る所を、Claude のスキルの形に」）。見た目だけ（値と口は props。開いているファイルだけ、ここで持つ）。
//   1 件の中身（item-detail.tsx）の本文の所に出す。中身を見る時も、作っている下書きも、同じこの 1 つ（形を 2 つにしない）。
//   左＝フォルダのファイルの並び（SKILL.md・references/・assets/・scripts/）。右＝開いたファイルの中身。
//     SKILL.md：頭の name・description（その場で直せる・字数と決まりがその場で分かる）→ 本文（区切りごとの行・その場で直せる）→ 本文の行の数（目安 500 行）。
//     references/：行を押して直せる。scripts/：読むだけ（差し替えは zip を上げ直す）。
//     assets/：スキルに付けた「使えるテンプレ」のいまの版のデザイン（template-preview.tsx。ファイルは、デザインから作った 自分のAI が読む形）。ここでは直さない（差し替えはテンプレの側・外すのは項目の行）。
//   どのファイルも「取り出す」で手元に取り出せる。
//   SkillTries＝頼み方の例で試した結果（スキルあり・なしの比べ）。TalkAsk＝「自分のAI と話して作る」で開いた下書きの、頼む所
import { useState, type ReactNode } from "react";
import { Download, FileText, Paperclip, Play, Sparkles, Terminal } from "lucide-react";
import { Button, Callout } from "@/components/k";
import { DetailSection, Facts } from "@/features/V2/detail";
import { Inline, Note, Stack, Text } from "@/features/V2/parts";
import type { CatalogAbility } from "./abilities";
import { EditText, ItemDoc, type DocPart } from "./item-fields";
import { BODY_LINES, DESC_MAX, SKILL_MD, SLUG_MAX, assetsOf, bodyLines, countText } from "./skill-folder";
import { descError, skillMd, slugError } from "./skill-folder";
import type { SkillAsset, SkillFile, SkillFolder, SkillTalk } from "./skill-folder";
import type { AbilityPatch } from "./shape";
import type { CatalogTemplate } from "./template";
import { fileSizeText, takeOut, textFile, type TemplateFile } from "./template-file";
import { TemplatePreview } from "./template-preview";
import "./ops-catalog.css";

export interface SkillFolderViewProps {
  row: CatalogAbility;
  /** 運営が配るテンプレ（assets/ に並べるデザインの出どころ） */
  templates: readonly CatalogTemplate[];
  /** SKILL.md の本文の区切り（見ている版の中身） */
  parts: readonly DocPart[];
  /** 読むだけ（前の版を見ている時） */
  readOnly: boolean;
  /** 最初に開くファイルの道（無ければ SKILL.md） */
  initial?: string | undefined;
  /** 本文の行を直した時 */
  onBody?: ((key: string, lines: string[]) => void) | undefined;
  onEdit?: ((patch: AbilityPatch) => void) | undefined;
}

interface TreeFile {
  key: string;
  path: string;
  name: string;
  icon: ReactNode;
}
interface TreeGroup {
  /** フォルダの名前（SKILL.md の組は空） */
  label: string;
  files: readonly TreeFile[];
}

const linesOf = (text: string): string[] => text.split("\n").filter((l) => l.trim() !== "");

function groupsOf(f: SkillFolder, assets: readonly SkillAsset[]): TreeGroup[] {
  const texts = (dir: string, files: readonly SkillFile[], icon: ReactNode): TreeFile[] =>
    files.map((x) => ({ key: `${dir}/${x.name}`, path: `${dir}/${x.name}`, name: x.name, icon }));
  return [
    { label: "", files: [{ key: SKILL_MD, path: SKILL_MD, name: SKILL_MD, icon: <FileText size={14} /> }] },
    { label: "references/", files: texts("references", f.refs, <FileText size={14} />) },
    {
      label: "assets/",
      files: assets.map((a) => ({ key: a.id, path: a.path, name: a.file.name, icon: <Paperclip size={14} /> })),
    },
    { label: "scripts/", files: texts("scripts", f.scripts, <Terminal size={14} />) },
  ];
}

function Tree({ groups, open, onOpen }: { groups: readonly TreeGroup[]; open: string; onOpen: (p: string) => void }) {
  return (
    <nav className="k-v2oc-tree" aria-label="スキルのフォルダのファイル">
      {groups.map((g) => (
        <div key={g.label} className="k-v2oc-tree-group">
          {g.label ? <Note>{g.label}</Note> : null}
          {g.files.length === 0 ? <Note>（まだ無い）</Note> : null}
          {g.files.map((file) => (
            <Button
              key={file.key}
              size="sm"
              variant={file.path === open ? "outlined" : "ghost"}
              icon={file.icon}
              aria-pressed={file.path === open}
              onClick={() => onOpen(file.path)}
            >
              {file.name}
            </Button>
          ))}
        </div>
      ))}
    </nav>
  );
}

/** 開いたファイルの頭：道・大きさ・「取り出す」 */
function FileHead({ path, file }: { path: string; file: TemplateFile }) {
  return (
    <Inline>
      <b>{path}</b>
      <Note>{fileSizeText(file.size)}</Note>
      <Button
        size="sm"
        variant="outlined"
        icon={<Download size={14} />}
        aria-label={`${file.name} を取り出す`}
        onClick={() => takeOut(file)}
      >
        取り出す
      </Button>
    </Inline>
  );
}

/** SKILL.md：頭の name・description と本文。字数と決まりを、その場で出す */
function SkillMd({ p }: { p: SkillFolderViewProps }) {
  const f = p.row.folder;
  const errors = [slugError(f.slug), descError(f.description)].filter((e): e is string => e !== null);
  const lines = bodyLines(p.row);
  const field = (
    label: string,
    value: string,
    hint: string,
    max: number,
    patchOf: (text: string) => AbilityPatch,
  ): ReactNode =>
    p.readOnly ? (
      value
    ) : (
      <Inline>
        <EditText label={label} value={value} placeholder={hint} onChange={(text) => p.onEdit?.(patchOf(text))} />
        <Note>{countText(value.length, max)}</Note>
      </Inline>
    );
  return (
    <Stack>
      <FileHead path={SKILL_MD} file={textFile(SKILL_MD, skillMd(p.row))} />
      <Facts
        items={[
          {
            k: "name",
            v: field("name", f.slug, "小文字・数字・ハイフンで書く", SLUG_MAX, (slug) => ({ folder: { slug } })),
          },
          {
            k: "description",
            v: field("description", f.description, "何をするか・いつ使うかを書く", DESC_MAX, (description) => ({
              folder: { description },
            })),
          },
        ]}
      />
      {errors.length > 0 ? (
        <Callout tone="warn" title="SKILL.md の頭を直してから、版を出します">
          {errors.join("／")}
        </Callout>
      ) : null}
      <Note>
        自分のAI は、まず description
        だけを読んで、このスキルを使うかを決めます。本文と、ほかのファイルは、使うと決めた後に読みます。
      </Note>
      <ItemDoc parts={p.parts} readOnly={p.readOnly} onChange={p.onBody} />
      {lines > BODY_LINES ? (
        <Callout tone="warn" title={`本文が ${lines} 行あります（目安は ${BODY_LINES} 行まで）`}>
          細かい決まりは references/ のファイルに分けると、自分のAI が要る時だけ読めます。
        </Callout>
      ) : (
        <Note>{`本文 ${lines} 行（目安は ${BODY_LINES} 行まで）`}</Note>
      )}
    </Stack>
  );
}

/** references/ のファイル：行を押して直せる（直すと次の版の下書きになる） */
function RefFile({ p, file }: { p: SkillFolderViewProps; file: SkillFile }) {
  const refs = p.row.folder.refs;
  return (
    <Stack>
      <FileHead path={`references/${file.name}`} file={textFile(file.name, file.text)} />
      <Note>SKILL.md の本文から名前で呼ぶ、細かい決まりです。自分のAI は、要る時だけ読みます。</Note>
      <ItemDoc
        parts={[{ key: file.name, label: file.name, lines: linesOf(file.text) }]}
        readOnly={p.readOnly}
        onChange={(_, lines) =>
          p.onEdit?.({
            folder: { refs: refs.map((x) => (x.name === file.name ? { ...x, text: lines.join("\n") } : x)) },
          })
        }
      />
    </Stack>
  );
}

/** scripts/ のファイル：読むだけ */
function ScriptFile({ file }: { file: SkillFile }) {
  return (
    <Stack>
      <FileHead path={`scripts/${file.name}`} file={textFile(file.name, file.text)} />
      <Note>
        毎回同じに実行する計算・確かめです。ここでは読むだけで、差し替える時は「zip
        を上げる」で新しい版の下書きにします。
      </Note>
      <pre className="k-v2oc-code">{file.text}</pre>
    </Stack>
  );
}

/** assets/ のファイル：スキルに付けたテンプレのデザイン（出どころはテンプレの 1 つだけ） */
function AssetFile({ asset }: { asset: SkillAsset }) {
  return (
    <Stack>
      <FileHead path={asset.path} file={asset.file} />
      <Note>
        {`テンプレ「${asset.template}」の ${asset.version} のデザインです。自分のAI は、差し込む欄〔 〕に値を入れて、頼まれた形式（PDF・Word など）で出します。項目の行「使えるテンプレ」で付けた物が、ここに並びます。直すのはテンプレのタブで、外すのは項目の行でします。`}
      </Note>
      <TemplatePreview design={asset.design} />
    </Stack>
  );
}

/** スキルのフォルダ：左にファイルの並び・右に開いたファイル */
export function SkillFolderView(p: SkillFolderViewProps) {
  const [picked, setPicked] = useState(p.initial ?? SKILL_MD);
  const f = p.row.folder;
  const assets = assetsOf(p.row.templates, p.templates);
  const ref = f.refs.find((x) => `references/${x.name}` === picked);
  const script = f.scripts.find((x) => `scripts/${x.name}` === picked);
  const asset = assets.find((x) => x.path === picked);
  // 開いていたファイルが無くなったら（テンプレを外した など）、SKILL.md に戻る
  const open = ref || script || asset ? picked : SKILL_MD;
  return (
    <div className="k-v2oc-folder">
      <Tree groups={groupsOf(f, assets)} open={open} onOpen={setPicked} />
      <div className="k-v2oc-file">
        {ref ? <RefFile p={p} file={ref} /> : null}
        {script ? <ScriptFile file={script} /> : null}
        {asset ? <AssetFile asset={asset} /> : null}
        {open === SKILL_MD ? <SkillMd p={p} /> : null}
      </div>
    </div>
  );
}

const NO_RUN = "下絵では実行しないので、結果は出ません";

/** 頼み方の例で試した結果：スキルあり・なしの比べ。いまの中身で試していなければ、例と「試す」だけを出す */
export function SkillTries({ folder, onTry }: { folder: SkillFolder; onTry?: (() => void) | undefined }) {
  if (folder.tries.length === 0) {
    return (
      <Note>
        頼み方の例が、まだありません。「自分のAI と話して作る」か、例（evals/evals.json）の入った zip
        を上げると、ここでスキルあり・なしを比べられます。
      </Note>
    );
  }
  if (!folder.tried) {
    return (
      <Stack gap="sm">
        <Callout tone="warn" title="いまの中身では、まだ試していません">
          {`頼み方の例 ${folder.tries.length} 個で、スキルあり・なしを比べてから版を出します。`}
        </Callout>
        {folder.tries.map((t, i) => (
          <Text key={`${i}-${t.ask}`}>{`${i + 1}. ${t.ask}`}</Text>
        ))}
        <Inline>
          <Button size="sm" variant="outlined" icon={<Play size={14} />} onClick={onTry}>
            頼み方の例で試す
          </Button>
        </Inline>
      </Stack>
    );
  }
  return (
    <Stack gap="sm">
      <Note>{`頼み方の例 ${folder.tries.length} 個を、スキルあり・なしで実行して比べた結果です（下絵では見本の結果）。`}</Note>
      {folder.tries.map((t, i) => (
        <DetailSection key={`${i}-${t.ask}`} title={`${i + 1}. ${t.ask}`}>
          <Facts
            items={[
              { k: "スキルあり", v: t.withSkill || NO_RUN },
              { k: "スキルなし", v: t.without || NO_RUN },
            ]}
          />
        </DetailSection>
      ))}
    </Stack>
  );
}

/** 「自分のAI と話して作る」で開いた下書きの帯：頼む前は頼む事を書く所と「下書きを書いてもらう」、頼んだ後は頼んだ事 */
export function TalkAsk(p: {
  talk: SkillTalk;
  onAsk?: ((ask: string) => void) | undefined;
  onDraft?: (() => void) | undefined;
}) {
  if (p.talk.done) {
    return (
      <Callout title="自分のAI が下書きを書きました">
        {`頼んだ事：${p.talk.ask}。フォルダのファイルを開いて確かめ、直します。頼み方の例で試してから、版を出して配ります。`}
      </Callout>
    );
  }
  return (
    <Callout title="自分のAI と話して、下書きを作ります">
      <Stack gap="sm">
        <Text>
          何をするスキルか・いつ使うかを、自分のAI に話します。自分のAI が SKILL.md
          と要るファイルの下書きを書き、下のフォルダに入れます。
        </Text>
        <EditText
          label="自分のAI に頼む事"
          value={p.talk.ask}
          placeholder="例：会議の議事録から、やる事をチケットに起こすスキルを作って（押して書く）"
          onChange={p.onAsk}
        />
        <Inline>
          <Button size="sm" icon={<Sparkles size={14} />} onClick={p.onDraft}>
            下書きを書いてもらう
          </Button>
        </Inline>
      </Stack>
    </Callout>
  );
}
