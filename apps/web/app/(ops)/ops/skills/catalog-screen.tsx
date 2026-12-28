"use client";
// 運営：配るもの（/ops/skills・K-2032・D-200.15）の入れ物。getOpsCatalog を 1 回読み、下見と同じ部品 OpsCatalogView に表の値と押した時の関数を渡す。
//   スキル・フック・テンプレ・タグの操作は use-*-rows.ts。ここは、開いている 1 件・タブ・絞り込み・版を出す／止める確かめ・本人確認の小窓を持つ。
//   頁で開いている 1 件は道に残す（?item=…）：パンくずの「配るもの」か戻るで閉じ、開き直しても同じ 1 件が出る
import { useRouter, useSearchParams } from "next/navigation";
import type { Route } from "next";
import { useEffect, useState } from "react";
import { LoadingBody, PageBody, PageHeader, notify } from "@/components/k";
import { StepUp } from "@/features/F1/security/step-up";
import { useOpsCrumbs } from "@/features/F12/ops/ops-frame";
import { PlansFallback, useRelogin } from "@/features/F12/ops2/plans-screen";
import { ABILITY_FILTER_NONE, type AbilityFilter } from "@/features/V2/ops-catalog/ability-filter";
import type { OpsCatalog } from "@/features/V2/ops-catalog/catalog-data";
import { HOOK_FILTER_NONE, type HookFilter } from "@/features/V2/ops-catalog/hook-filter";
import { scopeText } from "@/features/V2/ops-catalog/hooks";
import type { DetailPlace } from "@/features/V2/ops-catalog/item-detail";
import { abilityRelease, hookRelease } from "@/features/V2/ops-catalog/shape";
import { folderErrors } from "@/features/V2/ops-catalog/skill-folder";
import { TEMPLATE_FILTER_NONE, templateRelease, type TemplateFilter } from "@/features/V2/ops-catalog/template";
import { toView, type CatalogView } from "@/features/V2/ops-catalog/to-view";
import { OpsCatalogLoading, OpsCatalogView, type CatalogTab, type ReleaseDraft } from "@/features/V2/ops-catalog/views";
import { useHookRows } from "./use-hook-rows";
import { jobs, useCatalogSend, useOpsCatalog } from "./use-ops-catalog";
import { useSkillRows } from "./use-skill-rows";
import { useTagRows } from "./use-tag-rows";
import { useTemplateRows } from "./use-template-rows";

const TITLE = "配るもの";
const HOME = "/ops/skills";
const itemHref = (id: string): string => `${HOME}?item=${id}`;
const STEP_UP_REASON = "配るものは全部のワークスペースに効くため、本人確認をします";

export function OpsCatalogScreen() {
  const q = useOpsCatalog();
  const [tab, setTab] = useState<CatalogTab>("abilities"); // 待つ間に押したタブも、答えの後にそのまま
  const inItem = useSearchParams().get("item") !== null;
  useRelogin(q.data?.kind === "login");
  if (q.data?.kind === "login") return null;
  if (q.data?.kind === "forbidden")
    return <PlansFallback title={TITLE} kind="forbidden" retry={() => void q.refetch()} />;
  // 答えを待つ間：題・タブは出したまま（K-2038）。道で 1 件を開いている時は、タブの無い頁になるので題だけ
  if (q.isPending && !inItem) return <OpsCatalogLoading tab={tab} onTab={setTab} plansHref="/ops/plans" />;
  if (q.isPending)
    return (
      <PageBody labelledBy="ops-catalog-title">
        <PageHeader id="ops-catalog-title" title={TITLE} />
        <LoadingBody />
      </PageBody>
    );
  if (q.data?.kind !== "ok") return <PlansFallback title={TITLE} kind="failed" retry={() => void q.refetch()} />;
  return <Editor cat={q.data.data} tab={tab} setTab={setTab} />;
}

/** 版を出す確かめの中身。出せない時は誤りの文 */
function releaseOf(view: CatalogView, id: string): ReleaseDraft | { error: string } | null {
  const a = view.abilities.find((r) => r.id === id);
  if (a) {
    const errors = folderErrors(a.folder);
    return errors.length > 0 ? { error: errors.join("／") } : abilityRelease(a, view.plans);
  }
  const h = view.hooks.find((r) => r.id === id);
  if (h) return hookRelease(h, `かける先「${scopeText(h)}」`);
  const t = view.templates.find((r) => r.id === id);
  return t ? templateRelease(t, view.plans) : null;
}

/** 開いている 1 件（どのタブの物かは id から決まる）と、開き方 */
function useOpened(ids: readonly string[]) {
  const router = useRouter();
  const inPath = useSearchParams().get("item");
  const [picked, setPicked] = useState<string | null>(null);
  const [place, setPlace] = useState<DetailPlace>("side");
  const [shown, setShown] = useState<string | null>(null);
  const page = inPath !== null && ids.includes(inPath);
  const go = (id: string | null): void => router.push((id ? itemHref(id) : HOME) as Route, { scroll: false });
  const open = page ? inPath : picked;
  return {
    id: open,
    place: page ? ("page" as const) : place,
    shown,
    setShown,
    open: (id: string): void => {
      setShown(null);
      setPicked(id);
      setPlace("side");
      if (page) go(null);
    },
    openPage: (id: string): void => {
      setShown(null);
      setPicked(null);
      go(id);
    },
    close: (): void => {
      setShown(null);
      setPicked(null);
      setPlace("side");
      if (page) go(null);
    },
    setPlace: (next: DetailPlace): void => {
      if (next === "page") {
        setPicked(null);
        return open ? go(open) : undefined;
      }
      setPicked(open);
      setPlace(next);
      if (page) go(null);
    },
  };
}

/** 頁で開いている間のパンくず（配るもの › 名前）。頁でなければ描かない */
function ItemCrumb({ name }: { name: string }) {
  useOpsCrumbs([{ label: TITLE, href: HOME }, { label: name }]);
  return null;
}

function Editor({ cat, tab, setTab }: { cat: OpsCatalog; tab: CatalogTab; setTab: (tab: CatalogTab) => void }) {
  const view = toView(cat);
  const { send, stepUp, relogin } = useCatalogSend();
  useRelogin(relogin);
  const [abilityFilter, setAbilityFilter] = useState<AbilityFilter>(ABILITY_FILTER_NONE);
  const [hookFilter, setHookFilter] = useState<HookFilter>(HOOK_FILTER_NONE);
  const [templateFilter, setTemplateFilter] = useState<TemplateFilter>(TEMPLATE_FILTER_NONE);
  const [releasing, setReleasing] = useState<string | null>(null);
  const [stopAsk, setStopAsk] = useState<string | null>(null);
  const [tagError, setTagError] = useState<string | undefined>(undefined);
  const at = useOpened(cat.items.map((i) => i.id));
  const skills = useSkillRows(view, cat, send, at.openPage);
  const hooks = useHookRows(view, send, at.open);
  const templates = useTemplateRows(view, send, at.open);
  const tags = useTagRows(view.tags, cat, send);

  const kind = cat.items.find((i) => i.id === at.id)?.kind;
  const opened = [...view.abilities, ...view.hooks, ...view.templates].find((r) => r.id === at.id);
  // 頁で開いた時（道から入った時も）、閉じた後にその種類のタブへ戻す
  useEffect(() => {
    if (kind) setTab(kind === "skill" ? "abilities" : kind === "hook" ? "hooks" : "templates");
  }, [kind, setTab]);

  const releaseDraft = releasing ? releaseOf(view, releasing) : null;
  const open = (id: string): void => {
    setTagError(undefined);
    at.open(id);
  };
  const onRelease = (id: string): void => {
    const draft = releaseOf(view, id);
    if (draft && "error" in draft)
      return void notify("SKILL.md の頭を直してから、版を出します", { type: "error", description: draft.error });
    setReleasing(id);
  };
  const onReleaseConfirm = (): void => {
    if (!releasing || !releaseDraft || "error" in releaseDraft) return;
    const { name, to, hook } = releaseDraft;
    setReleasing(null);
    send(jobs.release(releasing), () => {
      at.setShown(null);
      notify(`${name} の ${to} を${hook ? "かけました" : "配りました"}`);
    });
  };
  const onStopConfirm = (): void => {
    const row = view.abilities.find((a) => a.id === stopAsk);
    setStopAsk(null);
    if (row) send(jobs.turn(row.id, false), () => notify(`${row.name} を配るのを止めました`));
  };

  return (
    <>
      {at.place === "page" && opened ? <ItemCrumb name={opened.name} /> : null}
      <OpsCatalogView
        tab={tab}
        onTab={setTab}
        abilities={view.abilities}
        hooks={view.hooks}
        templates={view.templates}
        plans={view.plans}
        hookPlaces={view.hookPlaces}
        plansHref="/ops/plans"
        itemHref={itemHref}
        {...tags.props}
        {...skills.props}
        {...hooks.props}
        {...templates.props}
        abilityFilter={abilityFilter}
        onAbilityFilter={setAbilityFilter}
        hookFilter={hookFilter}
        onHookFilter={setHookFilter}
        templateFilter={templateFilter}
        onTemplateFilter={setTemplateFilter}
        openAbility={kind === "skill" ? at.id : null}
        openHook={kind === "hook" ? at.id : null}
        openTemplate={kind === "template" ? at.id : null}
        abilityShown={at.shown}
        onAbilityVersion={at.setShown}
        templateShown={at.shown}
        onTemplateVersion={at.setShown}
        place={at.place}
        onPlace={at.setPlace}
        onOpen={open}
        onHookOpen={open}
        onTemplateOpen={open}
        onOpenClose={at.close}
        onHookClose={at.close}
        onTemplateClose={at.close}
        release={releaseDraft && !("error" in releaseDraft) ? releaseDraft : null}
        onRelease={onRelease}
        onReleaseConfirm={onReleaseConfirm}
        onReleaseClose={() => setReleasing(null)}
        stopAsk={stopAsk}
        onStop={setStopAsk}
        onStopConfirm={onStopConfirm}
        onStopClose={() => setStopAsk(null)}
        tagQuickError={tagError}
        onTagQuick={(where, name) =>
          setTagError(
            tags.quick(name, (id) => {
              if (where === "upload") return skills.props.onUploadTags?.([...(skills.props.upload?.tags ?? []), id]);
              const row = view.abilities.find((a) => a.id === at.id);
              if (row) skills.props.onAbilityTags?.(row.id, [...row.tags, id]);
            }),
          )
        }
        onCreate={(t) => {
          setTagError(undefined);
          if (t === "abilities") return skills.create();
          return t === "hooks" ? hooks.create() : templates.create();
        }}
        onUpload={() => {
          setTagError(undefined);
          skills.props.onUpload?.();
        }}
      />
      <StepUp
        open={stepUp.open}
        reason={STEP_UP_REASON}
        screenId="ops-skills"
        onDone={stepUp.onDone}
        onCancel={stepUp.onCancel}
      />
    </>
  );
}
