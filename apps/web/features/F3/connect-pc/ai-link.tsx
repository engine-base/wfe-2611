"use client";
// 自分の設定 ›「AI との連携」の部品（Kaname の中のチケット DEV-10・K-1948）。Claude と ChatGPT を同じ画面に並べ、前の画面「AI の経路」の中身（動かす場所）も同じ画面に置く。
//   見せるだけの部品：値と押した結果は props で受け、口は呼ばない（口につなぐのは後の葉）。
//   見た目は「つないでいる PC」と同じ部品の組（connect-pc.css・pc-row-parts.css）。新しい色・大きさは足さない
import { Button } from "@/components/k";
import "./connect-pc.css";
import { RowNote } from "./pc-row-parts";

export type AiId = "claude" | "chatgpt";
/** linked＝連携済み／unlinked＝まだ／waiting＝ブラウザでの許可を待っている／soon＝この環境ではまだ使えない（押す所は出さない・K-2041） */
export type AiLinkState = "linked" | "unlinked" | "waiting" | "soon";

export interface AiLinkItem {
  id: AiId;
  state: AiLinkState;
  /** 名前の下の 1 行（どの PC で・いつ確かめたか・何でログインするか） */
  detail: string;
  /** 待っている間の、ログインの入口（https）。ブラウザが開かなかったときに押す */
  url?: string | null;
  /** 押した結果の失敗 */
  error?: string | null;
}

/** この環境でまだ使えない ChatGPT の行（本番の頁と下絵で同じ値を使う・K-2041） */
export const CHATGPT_SOON: AiLinkItem = {
  id: "chatgpt",
  state: "soon",
  detail: "まだ使えません。OpenAI の許可が下りると、ここで連携できます",
};

export const AI_NAME: Readonly<Record<AiId, string>> = { claude: "Claude", chatgpt: "ChatGPT" };
/** 連携に、つないである PC が要るか。Claude は PC の Claude Code で動く。ChatGPT は公式のログインの口（Sign in with ChatGPT）で連携するので PC は要らない */
export const AI_NEEDS_PC: Readonly<Record<AiId, boolean>> = { claude: true, chatgpt: false };
export const AI_LINKED_TEXT = "連携済み";
export const AI_UNLINKED_TEXT = "まだ連携していません";
export const AI_WAITING_TEXT = "連携の途中";
export const AI_SOON_TEXT = "準備中";
export const AI_UNLINK_TEXT = "連携を外す";
/** 画面の名前。左メニュー・パンくず・題はこの 1 つの名前にそろえる（「AI の経路」はこの画面にまとめた・2026-12-27 決める人「まとめます。」） */
export const AI_SCREEN_NAME = "AI との連携";
export const AI_ROUTE_TITLE = "AI を動かす場所";
export const AI_ROUTE_PC_TEXT = "あなたの PC";
export const AI_ROUTE_NOW_TEXT = "今の動かし方";
export const AI_ROUTE_DETAIL = "Claude は、PC が開いている間に動きます。費用は、あなたの Claude のサブスクに含まれます";
export const AI_NEED_PC_TEXT = "先に「PC と使った量」で、この PC をつないでください";
const NEED_PC_ID = "ai-link-need-pc";

const PILL: Readonly<Record<AiLinkState, { text: string; tone: "success" | "neutral" | "warning" }>> = {
  linked: { text: AI_LINKED_TEXT, tone: "success" },
  unlinked: { text: AI_UNLINKED_TEXT, tone: "neutral" },
  waiting: { text: AI_WAITING_TEXT, tone: "warning" },
  soon: { text: AI_SOON_TEXT, tone: "neutral" },
};

export interface AiLinkProps {
  items: readonly AiLinkItem[];
  /** この PC が Kaname につながっているか。false なら、PC が要る AI（Claude）の「連携する」は押せない形で、理由を下に出す */
  pcReady: boolean;
  onLink?: (id: AiId) => void;
  onCancel?: (id: AiId) => void;
  /** 連携済みの行の「連携を外す」（K-1953）。渡した AI の行にだけ出す（PC でつなぐ Claude には渡さない） */
  onUnlink?: ((id: AiId) => void) | undefined;
  /** 答えを待っている AI（その行のボタンは押せない） */
  busy?: AiId | null | undefined;
}

function Row({ item, pcReady, onLink, onCancel, onUnlink, busy }: { item: AiLinkItem } & Omit<AiLinkProps, "items">) {
  const name = AI_NAME[item.id];
  const pill = PILL[item.state];
  const blocked = AI_NEEDS_PC[item.id] && !pcReady;
  return (
    <li className="k-pc-row" data-ai={item.id} data-state={item.state}>
      <div className="k-pc-main">
        <span className="k-pc-name">
          <span className="k-pc-label">{name}</span>{" "}
          <span className="k-pc-pill" data-tone={pill.tone}>
            {pill.text}
          </span>
        </span>
        <span className="k-pc-detail">{item.detail}</span>
        {item.state === "waiting" ? (
          <>
            <RowNote>
              ブラウザで {name} にログインして、許可してください。終わると、ここが「{AI_LINKED_TEXT}」に変わります
            </RowNote>
            {item.url ? (
              <RowNote>
                ブラウザが開かないときは{" "}
                <a className="k-link" href={item.url} target="_blank" rel="noopener noreferrer">
                  この入口
                </a>{" "}
                を押してください
              </RowNote>
            ) : null}
          </>
        ) : null}
        {item.error ? <RowNote tone="danger">{item.error}</RowNote> : null}
      </div>
      {item.state === "unlinked" ? (
        <Button
          className="k-pc-btn"
          data-act="ai-link"
          disabled={blocked || busy === item.id}
          aria-describedby={blocked ? NEED_PC_ID : undefined}
          onClick={blocked ? undefined : () => onLink?.(item.id)}
        >
          {name} と連携する
        </Button>
      ) : null}
      {item.state === "waiting" ? (
        <Button variant="outlined" className="k-pc-btn" data-act="ai-link-cancel" onClick={() => onCancel?.(item.id)}>
          やめる
        </Button>
      ) : null}
      {item.state === "linked" && onUnlink && !AI_NEEDS_PC[item.id] ? (
        <Button
          variant="outlined"
          className="k-pc-btn"
          data-act="ai-unlink"
          disabled={busy === item.id}
          onClick={() => onUnlink(item.id)}
        >
          {AI_UNLINK_TEXT}
        </Button>
      ) : null}
    </li>
  );
}

/** 「AI との連携」のカード：AI ごとに 1 行（名前・札・1 行の説明・一手） */
export function AiLink({ items, pcReady, onLink, onCancel, onUnlink, busy }: AiLinkProps) {
  return (
    <section className="k-pc-card" aria-labelledby="ai-link-title">
      <div className="k-pc-card-head">
        <h2 id="ai-link-title">{AI_SCREEN_NAME}</h2>
      </div>
      <ul className="k-pc-list">
        {items.map((item) => (
          <Row
            key={item.id}
            item={item}
            pcReady={pcReady}
            onLink={onLink}
            onCancel={onCancel}
            onUnlink={onUnlink}
            busy={busy}
          />
        ))}
      </ul>
      {pcReady || !items.some((i) => AI_NEEDS_PC[i.id] && i.state === "unlinked") ? null : (
        <p className="k-pc-add-reason" id={NEED_PC_ID} data-ai-reason>
          {AI_NEED_PC_TEXT}
        </p>
      )}
    </section>
  );
}

/** 「AI を動かす場所」のカード：前の画面「AI の経路」の中身をここに置く。今ある動かし方（あなたの PC）だけを 1 行で見せる（まだ無い動かし方は並べない） */
export function AiRoute() {
  return (
    <section className="k-pc-card" aria-labelledby="ai-route-title">
      <div className="k-pc-card-head">
        <h2 id="ai-route-title">{AI_ROUTE_TITLE}</h2>
      </div>
      <ul className="k-pc-list">
        <li className="k-pc-row" data-route="pc">
          <div className="k-pc-main">
            <span className="k-pc-name">
              <span className="k-pc-label">{AI_ROUTE_PC_TEXT}</span>{" "}
              <span className="k-pc-pill" data-tone="success">
                {AI_ROUTE_NOW_TEXT}
              </span>
            </span>
            <span className="k-pc-detail">{AI_ROUTE_DETAIL}</span>
          </div>
        </li>
      </ul>
    </section>
  );
}
