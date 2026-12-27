"use client";
// 運営：配るもの の、スキルを作る入口の 1 つ「zip を上げる」の小窓（K-2011。前の「スキルをアップロード」）。見た目だけ（値と口は props だけ・ファイルの中は読まない）。
//   見え方：入れる前（受ける形式の説明・付けるタグを選ぶ・ファイルを選ぶ・「見本の zip で試す」）／読み込み中／受け取れない（訳つき・選び直せる）／同じ名前がある（新しい版として入れるか・別の名前で入れるか）。
//   入った後は小窓を閉じて下書きの行が増え、その行の中身（スキルのフォルダ＝SKILL.md・references/・scripts/）が開く。「自分のAI と話して作る」の下書きと同じ画面。そこから試して、版を出して配る
import { useRef } from "react";
import { FileUp, Package } from "lucide-react";
import { Button, Callout, Loading, Radio, RadioGroup, TextField } from "@/components/k";
import { Note, Stack, Text } from "@/features/V2/parts";
import { FormDialog } from "./form-dialog";
import { TagPick } from "./tag-pick";
import { type CatalogTag } from "./tags";
import { SKILL_PACKAGE_EXT, type UploadHow, type UploadState } from "./upload";

export interface UploadDialogProps {
  state: UploadState;
  /** 同じ名前が在った時の、いま在るスキルの版と状態の字（「v6 ・ 12/20 ・ 配っている」） */
  sameNow?: string | undefined;
  /** 新しい版として入れる時の版の字（「v7」） */
  sameNext?: string | undefined;
  /** タグのマスター（並びの順） */
  tags: readonly CatalogTag[];
  /** その場で足そうとしたタグの名前の誤り */
  tagError?: string | undefined;
  /** 付けるタグを選び直した */
  onTags?: ((ids: string[]) => void) | undefined;
  /** その場で新しいタグを足して、入れるスキルに付ける */
  onTagNew?: ((name: string) => void) | undefined;
  /** ファイルを選んだ時（名前と、選んだファイル。「見本の zip で試す」は名前だけ） */
  onPick?: ((name: string, file?: File) => void) | undefined;
  /** 「見本の zip で試す」で入れる見本のファイルの名前（無ければ出さない） */
  sample?: string | undefined;
  onHow?: ((how: UploadHow) => void) | undefined;
  onRename?: ((name: string) => void) | undefined;
  /** 同じ名前が在った時の「下書きに入れる」 */
  onSameSave?: (() => void) | undefined;
  onClose: (() => void) | undefined;
}

/** ファイルを選ぶボタン（隠した input を開く。受けるのは圧縮ファイル 1 つ） */
function PickButton({ label, onPick }: { label: string; onPick: UploadDialogProps["onPick"] }) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <div>
      <Button variant="outlined" icon={<FileUp size={14} />} onClick={() => picker.current?.click()}>
        {label}
      </Button>
      <input
        ref={picker}
        type="file"
        accept={SKILL_PACKAGE_EXT}
        hidden
        aria-label="スキルのファイル"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onPick?.(file.name, file);
        }}
      />
    </div>
  );
}

const FORMAT = `スキル名のフォルダ（直下に SKILL.md。任意で references/・scripts/・assets/・evals/evals.json）をまとめた圧縮ファイル（${SKILL_PACKAGE_EXT}）を 1 つ入れます。SKILL.md の頭には name（小文字・数字・ハイフン）と description（何をするか・いつ使うか）が要ります。`;

function Same({ p }: { p: UploadDialogProps }) {
  const s = p.state;
  return (
    <Stack>
      <Callout tone="warn" title={`「${s.read?.name ?? ""}」は、もう在ります`}>
        {`いま在るスキル：${p.sameNow ?? ""}。${s.file} をどちらの形で入れるかを選びます。`}
      </Callout>
      <RadioGroup
        legend="入れ方"
        name="upload-how"
        value={s.how}
        onValueChange={(v) => p.onHow?.(v === "rename" ? "rename" : "version")}
      >
        <Radio
          value="version"
          description="いまの版は配ったまま、下書きとして入ります。版を出すまで、利用者の側は変わりません"
        >
          {`新しい版（${p.sameNext ?? ""}）として入れる`}
        </Radio>
        <Radio value="rename" description="別のスキルとして、下書きの行が 1 つ増えます">
          別の名前で入れる
        </Radio>
      </RadioGroup>
      {s.how === "rename" ? (
        <TextField
          label="スキルの名前"
          name="upload-rename"
          required
          value={s.rename}
          error={s.renameError}
          onChange={(e) => p.onRename?.(e.target.value)}
        />
      ) : null}
    </Stack>
  );
}

export function UploadDialog(p: UploadDialogProps) {
  const s = p.state;
  const same = s.look === "same";
  return (
    <FormDialog
      title="zip を上げる"
      subtitle="入れた物は下書きになり、スキルのフォルダの形で開きます。中身を確かめ、試してから、版を出して配ります"
      busy={s.look === "reading"}
      {...(same ? { saveLabel: "下書きに入れる", onSave: p.onSameSave } : {})}
      onClose={p.onClose}
    >
      {s.look === "pick" ? (
        <Stack>
          <Text>{FORMAT}</Text>
          <TagPick
            size="field"
            name="upload-tags"
            tags={p.tags}
            value={s.tags}
            error={p.tagError}
            onChange={p.onTags}
            onNew={p.onTagNew}
          />
          <PickButton label="ファイルを選ぶ" onPick={p.onPick} />
          {p.sample ? (
            <div>
              <Button variant="ghost" icon={<Package size={14} />} onClick={() => p.onPick?.(p.sample ?? "")}>
                {`見本の zip で試す（${p.sample}）`}
              </Button>
            </div>
          ) : null}
          <Note>
            入れると、SKILL.md・references/・scripts/ を読み取って下書きの行にします。assets/
            のファイルは入れません（テンプレのタブで上げて、スキルの「使えるテンプレ」で付けます）。ログイン情報そのもの・会社名・個人名が入っている一式は受け取りません。
          </Note>
        </Stack>
      ) : null}
      {s.look === "reading" ? (
        <Stack>
          <Text>{`${s.file} を読み込んでいます…`}</Text>
          <Loading place="box" label="スキルのファイルを読み込んでいます…" />
        </Stack>
      ) : null}
      {s.look === "bad" ? (
        <Stack>
          <Callout tone="danger" title="この形式は受け取れません">
            {s.why
              ? `${s.file}：${s.why}`
              : `${s.file} は、スキルの圧縮ファイル（${SKILL_PACKAGE_EXT}）ではありません。`}
          </Callout>
          <Text>{FORMAT}</Text>
          <PickButton label="別のファイルを選ぶ" onPick={p.onPick} />
        </Stack>
      ) : null}
      {same ? <Same p={p} /> : null}
    </FormDialog>
  );
}
