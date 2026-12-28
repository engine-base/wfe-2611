"use client";
// 「今日やること」の、いつもの形のほかの見え方（K-2037）：例外の表（詰まっている・引き継げる仕事・目標が決まっていないチケット）・
//   昨日の会話のまとめ・まだチケットが無い・はじめの設定の前。見た目だけ（口を呼ばない）
import type { Route } from "next";
import { ListTodo, Sunrise } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge, Button, Empty, Row, Section } from "@/components/k";
import { Card, Item, List, Note } from "@/features/V2/parts";
import { DIGEST_ACT_LABEL, type DigestAct, type DigestData } from "./today-queue";
import { QueueTable, type QueueTableProps } from "./today-table";
import { TodayStack } from "./views";
import "./today.css";

function Back({ href }: { href: string }) {
  return (
    <p>
      <Link className="k-link" href={href as Route} scroll={false}>
        今日やることへ戻る
      </Link>
    </p>
  );
}

/** 例外の見え方：戻るリンク → 題と 1 行 → 表 → AI の一言 */
export function QueueView({ backHref, ...p }: QueueTableProps & { backHref: string }) {
  const { title, sub, more, aside } = p.data;
  return (
    <TodayStack>
      <Back href={backHref} />
      <Section title={title}>
        <Note>{sub}</Note>
        <QueueTable {...p} />
        {more ? <Note>{more}</Note> : null}
        {aside ? <Note>{aside}</Note> : null}
      </Section>
    </TodayStack>
  );
}

export interface DigestViewProps {
  backHref: string;
  data: DigestData | null;
  /** まとめがまだ無い・作っている間の字（data が無い時） */
  empty: string;
  busy: boolean;
  onItem: (id: string, act: DigestAct) => void;
}
/** 昨日の会話から覚えたこと：その場で直す・消す・拾い直す・上に上げる */
export function DigestView({ backHref, data, empty, busy, onItem }: DigestViewProps) {
  return (
    <TodayStack>
      <Back href={backHref} />
      <Section title="昨日の会話から覚えたこと">
        <Note>{data ? data.range : empty}</Note>
        <div className="k-today">
          {(data?.groups ?? []).map((g) => (
            <Card
              key={g.key}
              title={
                <>
                  {g.title} <Badge>{g.items.length}</Badge>
                </>
              }
            >
              <List label={g.title}>
                {g.items.map((i) => (
                  <Item
                    key={i.id}
                    title={i.title}
                    note={i.note}
                    side={
                      <Row>
                        {g.acts.map((a) => (
                          <Button
                            key={a}
                            variant={a === "send" ? "outlined" : "ghost"}
                            size="sm"
                            disabled={busy}
                            onClick={() => onItem(i.id, a)}
                          >
                            {DIGEST_ACT_LABEL[a]}
                          </Button>
                        ))}
                      </Row>
                    }
                  />
                ))}
              </List>
            </Card>
          ))}
        </div>
      </Section>
    </TodayStack>
  );
}

/** チケットがまだ 1 本も無い。create＝［チケットを作る］（作れない人には渡さない） */
export function TodayEmpty({ create }: { create?: ReactNode }) {
  return (
    <Empty
      title="まだチケットがありません"
      icon={<ListTodo aria-hidden="true" size={24} />}
      {...(create ? { action: create } : {})}
    >
      最初の 1 件を作ると、ここから今日やる分を選べます。
    </Empty>
  );
}
/** はじめの設定が終わる前 */
export function TodaySetup() {
  return (
    <Empty
      title="まだはじめの設定が終わっていません"
      icon={<Sunrise aria-hidden="true" size={24} />}
      action={
        <Link className="k-link" href="/setup/bridge">
          はじめの設定へ
        </Link>
      }
    >
      PC をつないで、自分のAIと話して、たたき台を作るところからです。10 分ほどで終わります。
    </Empty>
  );
}
