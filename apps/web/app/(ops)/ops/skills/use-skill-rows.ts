"use client";
// 運営：配るもの（K-2032）の「スキル」の操作：直す（次の版の下書き）・タグ・自分の Claude に頼む文を写す・zip を上げる。
//   直した後の行は下見と同じ決まり（shape.ts・upload.ts）で作り、送る中身は to-body.ts が作る。確かめと入れ方の小窓は下見と同じ
import { useRef, useState } from "react";
import { notify } from "@/components/k";
import type { OpsCatalog } from "@/features/V2/ops-catalog/catalog-data";
import { abilityOfTalk } from "@/features/V2/ops-catalog/forms";
import { editedAbility, type AbilityPatch } from "@/features/V2/ops-catalog/shape";
import { SkillZipError, readSkillZip } from "@/features/V2/ops-catalog/skill-zip";
import { freeName } from "@/features/V2/ops-catalog/skill-folder";
import { askText, bodyTagId, skillContent, tryText } from "@/features/V2/ops-catalog/to-body";
import { toView, type CatalogView } from "@/features/V2/ops-catalog/to-view";
import {
  UPLOAD_PICK,
  abilityOfRead,
  abilityWithPending,
  isSkillPackage,
  renameError,
  type UploadRead,
  type UploadState,
} from "@/features/V2/ops-catalog/upload";
import type { CatalogAbility, OpsCatalogViewProps } from "@/features/V2/ops-catalog/views";
import { jobs, type CatalogSend } from "./use-ops-catalog";

const NEW_SKILL = "新しいスキル";
type Props = Pick<
  OpsCatalogViewProps,
  | "onAbilityEdit"
  | "onAbilityTags"
  | "onAbilityTalk"
  | "onAbilityTry"
  | "upload"
  | "onUpload"
  | "onUploadPick"
  | "onUploadTags"
  | "onUploadHow"
  | "onUploadRename"
  | "onUploadSameSave"
  | "onUploadClose"
>;
export interface SkillRows {
  props: Props;
  /** 「自分のAI と話して作る」：空の下書きを作って開く */
  create: () => void;
}

/** 字を写す。写せない時（許しが無い など）は知らせる */
async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    notify("頼む文を写せませんでした。ブラウザのクリップボードの許可を確かめてください", { type: "error" });
    return false;
  }
}

/** open＝その行を頁で開く */
export function useSkillRows(
  view: CatalogView,
  cat: OpsCatalog,
  send: CatalogSend["send"],
  open: (id: string) => void,
): SkillRows {
  const [upload, setUpload] = useState<UploadState | null>(null);
  /** 頼んだ下書き・試しに出したスキル：次に上げた zip は、この行に入れる */
  const target = useRef<string | null>(null);
  /** 選び直した後に、前のファイルの読み込みが遅れて終わっても入れない */
  const turn = useRef(0);
  const rows = view.abilities;
  const byId = (id: string | null): CatalogAbility | undefined => rows.find((a) => a.id === id);
  const tagIds = (ids: readonly string[]): string[] => ids.map((t) => bodyTagId(t, cat));
  const close = (): void => {
    turn.current += 1;
    target.current = null;
    setUpload(null);
  };

  const create = (row: CatalogAbility, note: string, after: () => void): void =>
    send(
      jobs.create({
        kind: "skill",
        name: row.name,
        plan_ids: row.plans,
        tag_ids: tagIds(row.tags),
        content: skillContent(row),
        note,
      }),
      (_, id) => {
        after();
        if (id) open(id);
      },
    );
  /** 在る行に、読めた中身を次の版の下書きとして入れる */
  const putInto = (now: CatalogAbility, read: UploadRead, file: string, tags: readonly string[]): void => {
    const next = abilityWithPending(now, read, file, "", tags);
    const talk = now.folder.talk;
    const fresh = talk && !talk.done; // 「自分のAI と話して作る」の下書き：名前も読めた物にする
    const others = rows.filter((a) => a.id !== now.id).map((a) => a.name);
    const row = talk ? { ...next, folder: { ...next.folder, talk: { ...talk, done: true } } } : next;
    send(
      jobs.edit(now.id, () => ({
        ...(fresh ? { name: freeName(read.name, others) } : {}),
        tag_ids: tagIds(row.tags),
        content: skillContent(row),
        note: `${file} をアップロードした`,
      })),
      () => {
        close();
        open(now.id);
        notify(`「${fresh ? read.name : now.name}」に下書きを入れました`, {
          description: "中身を確かめてから、版を出して配ります",
        });
      },
    );
  };
  const addNew = (read: UploadRead, name: string, file: string, tags: readonly string[]): void =>
    create(abilityOfRead(read, "", name, file, view.plans, "", tags), `${file} をアップロードした`, () => {
      close();
      notify(`「${name}」を下書きに入れました`, {
        description: read.skipped
          ? `assets/ のファイル ${read.skipped} 個は入れていません。テンプレのタブで上げて、「使えるテンプレ」で付けます`
          : "中身を確かめてから、版を出して配ります",
      });
    });

  const onRead = (file: string, tags: readonly string[], read: UploadRead): void => {
    const asked = byId(target.current);
    if (asked) return putInto(asked, read, file, tags);
    if (rows.some((a) => a.name === read.name))
      return setUpload({ look: "same", file, read, how: "version", rename: "", tags });
    addNew(read, read.name, file, tags);
  };
  const onUploadPick = (file: string, picked?: File): void => {
    const tags = upload?.tags ?? [];
    if (!picked || !isSkillPackage(file)) return setUpload({ ...UPLOAD_PICK, look: "bad", file, tags });
    setUpload({ ...UPLOAD_PICK, look: "reading", file, tags });
    const mine = (turn.current += 1);
    const plans = view.plans.map((p) => p.key);
    readSkillZip(picked, plans).then(
      (read) => {
        if (turn.current === mine) onRead(file, tags, read);
      },
      (e: unknown) => {
        if (turn.current !== mine) return;
        // 自分で投げた誤り（訳の字つき）は小窓に出す。知らない誤りは、訳を作らず「読めませんでした」とだけ出す
        const why = e instanceof SkillZipError ? e.message : "読めませんでした。もう一度選んでください";
        setUpload({ ...UPLOAD_PICK, look: "bad", file, tags, why });
      },
    );
  };
  const onUploadSameSave = (): void => {
    const read = upload?.read;
    if (!upload || !read) return;
    const names = rows.map((a) => a.name);
    const now = rows.find((a) => a.name === read.name);
    if (upload.how === "version" && now) return putInto(now, read, upload.file, upload.tags);
    const error = renameError(upload.rename, names);
    if (error) return setUpload({ ...upload, renameError: error });
    addNew(read, upload.rename.trim(), upload.file, upload.tags);
  };
  /** 頼む文を写し、できた zip を入れる小窓を開く */
  const askWith = (row: CatalogAbility, text: string): void => {
    void copy(text).then((ok) => {
      if (!ok) return;
      target.current = row.id;
      setUpload(UPLOAD_PICK);
      notify("頼む文を写しました", {
        description: `自分の Claude に貼って頼み、できた zip をここで選ぶと「${row.name}」に入ります`,
      });
    });
  };

  return {
    props: {
      onAbilityEdit: (id: string, patch: AbilityPatch) => {
        if (patch.plans?.length === 0) return void notify("配るプランを 1 つ以上選んでください", { type: "error" });
        const { name, plans, ...content } = patch;
        send(
          jobs.edit(id, (now) => {
            const latest = toView(now).abilities.find((a) => a.id === id);
            if (!latest) return null;
            return {
              ...(name === undefined ? {} : { name }),
              ...(plans === undefined ? {} : { plan_ids: plans }),
              ...(Object.keys(content).length === 0 ? {} : { content: skillContent(editedAbility(latest, patch, "")) }),
            };
          }),
        );
      },
      onAbilityTags: (id, tags) => send(jobs.edit(id, () => ({ tag_ids: tagIds(tags) }))),
      onAbilityTalk: (id) => {
        const row = byId(id);
        const talk = row?.folder.talk;
        if (!row || !talk || talk.done) return;
        if (talk.ask.trim() === "")
          return void notify("何をするスキルか・いつ使うかを、先に書いてください", { type: "error" });
        askWith(row, askText(talk.ask));
      },
      onAbilityTry: (id) => {
        const row = byId(id);
        if (row) askWith(row, tryText(row));
      },
      upload,
      onUpload: () => {
        target.current = null;
        setUpload(UPLOAD_PICK);
      },
      onUploadPick,
      onUploadTags: (tags) => setUpload((s) => (s ? { ...s, tags } : s)),
      onUploadHow: (how) => setUpload((s) => (s ? { ...s, how } : s)),
      onUploadRename: (rename) =>
        setUpload((s) =>
          s ? { look: s.look, file: s.file, how: s.how, rename, tags: s.tags, ...(s.read ? { read: s.read } : {}) } : s,
        ),
      onUploadSameSave,
      onUploadClose: close,
    },
    create: () => {
      const names = rows.map((a) => a.name);
      create(abilityOfTalk("", freeName(NEW_SKILL, names), view.plans, ""), "作り始めた", () => undefined);
    },
  };
}
