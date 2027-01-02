"use client";
// チケットの地図の下絵の描き手（K-2073）：本番で使う部品 TicketMap に値を渡すだけ（口は呼ばない）。
//   直した矢印は、この画面を開いている間だけ持つ。本物にする時は createTicketLink・deleteTicketLink を呼ぶ所になる
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Callout, Toaster, notify, type Group } from "@/components/k";
import { MockShell } from "@/app/(dev)/dev/mock/_shell/mock-shell";
import type { MapLink, MapTicket } from "@/features/F7/map/map-model";
import { TicketMap, type TicketMapProps } from "@/features/F7/map/ticket-map";
import { ScopeHead, ViewTabs } from "@/features/F7/overview/views";
import type { Theme } from "@/lib/theme";
import { MANY_LINKS, MANY_TICKETS } from "./many-data";
import "./mock.css";
import { SAMPLE_LINKS, SAMPLE_TICKETS } from "./sample-data";
import { STG_COPY } from "./stg-copy";

const MOCK = "/dev/mock/v2073-map";
const F7 = "/dev/mock/f7";
const GROUPS: Group[] = [
  { code: "YS", name: "予約サイト", count: 31, href: `${MOCK}/map-sample`, tone: "teal" },
  { code: "JD", name: "受託開発", count: 42, href: `${F7}/f7-overview`, tone: "plum" },
];

interface Case {
  title: string;
  /** 値の出どころ */
  note: string;
  tickets: readonly MapTicket[];
  links: readonly MapLink[];
  dark?: boolean;
  phone?: boolean;
}

const SAMPLE: Case = {
  title: "予約サイト",
  note: "見本のチケットです。直した矢印は保存しません",
  tickets: SAMPLE_TICKETS,
  links: SAMPLE_LINKS,
};
const CASES: Readonly<Record<string, Case>> = {
  "map-sample": SAMPLE,
  "map-no-links": { ...SAMPLE, links: [] },
  "map-empty": { ...SAMPLE, tickets: [], links: [] },
  "map-many": {
    title: "多いグループ",
    note: "見本のチケット 300 件です。直した矢印は保存しません",
    tickets: MANY_TICKETS,
    links: MANY_LINKS,
  },
  "map-dark": { ...SAMPLE, dark: true },
  "map-phone": { ...SAMPLE, phone: true },
};
const caseOf = (id: string): Case | null => {
  if (id !== "map-real") return CASES[id] ?? null;
  if (!STG_COPY) return null;
  const { readAt, tickets, links } = STG_COPY;
  return {
    title: "Kaname-Dev",
    note: `ステージングのチケットの写しです（${readAt}・${tickets.length} 件・矢印 ${links.length} 本）。担当者は写していません。直した矢印は保存しません`,
    tickets,
    links,
  };
};

/** 暗い色の状態だけ、開いている間 <html> の印を替える（明るい・暗いの好みは書き換えない） */
function useDark(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    const was = root.dataset.theme;
    root.dataset.theme = "dark";
    return () => {
      if (was === undefined) delete root.dataset.theme;
      else root.dataset.theme = was;
    };
  }, [on]);
}

type First = Pick<TicketMapProps, "first">;

function MapOf({ c, first }: { c: Case } & First) {
  const [links, setLinks] = useState<readonly MapLink[]>(c.links);
  const numberOf = (id: string): string => c.tickets.find((t) => t.id === id)?.number ?? "";
  const connect = (before: string, after: string): void => {
    const id = `hand-${before}-${after}`;
    setLinks((all) => [...all, { id, kind: "follows", from_ticket_id: after, to_ticket_id: before, source: "hand" }]);
    notify(`${numberOf(before)} のあとに ${numberOf(after)} の矢印を足しました（下見なので保存していません）`);
  };
  const disconnect = (id: string): void => {
    setLinks((all) => all.filter((l) => l.id !== id));
    notify("矢印を外しました（下見なので保存していません）");
  };
  const confirm = (id: string): void => {
    setLinks((all) => all.map((l) => (l.id === id ? { ...l, source: "hand" } : l)));
    notify("合っている矢印にしました（下見なので保存していません）");
  };
  return (
    <TicketMap
      tickets={c.tickets}
      links={links}
      onOpen={(t) => notify(`本物では、ここで ${t.number} のチケットが開きます`)}
      onConnect={connect}
      onDisconnect={disconnect}
      onConfirm={confirm}
      {...(c.phone ? { phone: true } : {})}
      {...(first ? { first } : {})}
    />
  );
}

function Frame({ title, theme, children }: { title: string; theme: Theme; children: ReactNode }) {
  return (
    <Toaster>
      <MockShell
        role="R1"
        screen="tickets"
        crumbs={[{ label: title, href: `${MOCK}/map-sample` }, { label: "地図" }]}
        workspace={{ name: "ENGINE BASE", initial: "E" }}
        member={{ name: "高本", initial: "高" }}
        groups={GROUPS}
        badges={{ approvals: 2 }}
        notices={3}
        bridgeConnected
        theme={theme}
      >
        {children}
      </MockShell>
    </Toaster>
  );
}

export function MockView({ id, theme, first }: { id: string; theme: Theme } & First) {
  const c = caseOf(id);
  useDark(c?.dark ?? false);
  const hrefs = {
    mine: `${F7}/f7-mine`,
    overview: `${F7}/f7-overview`,
    calendar: `${F7}/f7-calendar`,
    gantt: `${F7}/f7-gantt`,
    map: `${MOCK}/${id}`,
  };
  const map = c ? <MapOf key={id} c={c} {...(first ? { first } : {})} /> : null;
  return (
    <Frame title={c?.title ?? "Kaname-Dev"} theme={c?.dark ? "dark" : theme}>
      <div className="k-root k-list-page k-fixed">
        <ScopeHead title={c?.title ?? "Kaname-Dev"} tabs={<ViewTabs current="map" hrefs={hrefs} />} />
        <p className="k-mock-map-note">
          {c?.note ?? "写しがありません"}
          <Link href={MOCK}>下見の一覧へ</Link>
        </p>
        {c?.phone ? <div className="k-mock-map-phone k-fixed">{map}</div> : map}
        {c ? null : (
          <div className="k-mock-map-miss">
            <Callout title="ここには写しを入れていません">
              ステージングの写しは、下見の枝だけに入っています。見本は「下見の一覧へ」から開けます。
            </Callout>
          </div>
        )}
      </div>
    </Frame>
  );
}
