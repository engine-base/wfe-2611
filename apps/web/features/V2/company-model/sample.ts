// 会社モデルの仮の値（K-2003）。顧客 ENGINE BASE・第 4 版
import { mockHref } from "@/features/V2/soon";
import type { CompanyModelViewProps } from "./views";

export const MODEL: CompanyModelViewProps = {
  goalsHref: mockHref("goals"),
  core: {
    version: "会社モデル · 第 4 版 · 12/10",
    title: "ENGINE BASE の定義",
    note: "目標・台帳・くり返すチケット・スキル・組織・決まり・記憶を、1 つの定義として持っています。画面も AI も自動実行も、この定義を読んで動きます。",
  },
  recent: {
    aiName: "高本のAI",
    text: "第 4 版で変わったのは 2 か所です。くり返すチケット「発注ナビの案件を探す」の条件と、記憶 2 件（京蟻は税込を先に・請求書は内訳の行を付ける）。",
  },
  readers: [
    { id: "screen", icon: "screen", title: "画面", note: "どの画面も、この定義どおりに描く" },
    {
      id: "staff",
      icon: "staff",
      title: "1 人ずつのAI",
      note: "くり返すチケット・ナレッジの決まり・記憶を読み、スキルを使って動く",
    },
    { id: "auto", icon: "auto", title: "自動実行", note: "毎朝 6:00 ／ 6:30 ／ 納品のとき" },
  ],
  parts: [
    {
      id: "goal",
      icon: "goal",
      title: "目標",
      count: "5 層",
      href: mockHref("goals"),
      viz: {
        kind: "meters",
        rows: [
          { label: "受注 10 件", value: 40, max: 100, text: "40%" },
          { label: "売上 1,200 万円", value: 69, max: 100, text: "69%" },
          { label: "納期遵守 95%", value: 100, max: 100, text: "100%" },
        ],
      },
      changed: "第 3 版で改訂",
      foot: "未配分 0",
    },
    {
      id: "ledger",
      icon: "ledger",
      title: "台帳の形",
      count: "3 台帳",
      href: mockHref("ledger-def"),
      viz: {
        kind: "pairs",
        rows: [
          { k: "案件", v: "7 段階 · 21 件（引合 4・提案 3・受注 2・制作 3・納品 1・請求 2・入金 6）" },
          { k: "請求", v: "4 段階" },
          { k: "問い合わせ", v: "4 段階" },
        ],
      },
      foot: "段階・項目・集計は会社ごとに決める",
    },
    {
      id: "duty",
      icon: "duty",
      title: "くり返すチケット",
      count: "7 件",
      href: "/tickets",
      viz: {
        kind: "pairs",
        rows: [
          { k: "営業 3", v: "発注ナビの案件を探す · 提案の一次返信" },
          { k: "受託開発 2", v: "納品前の確かめ · 進みの報告" },
          { k: "経理 2", v: "請求書を当日に出す · 入金の消し込み" },
        ],
      },
      changed: "第 4 版で変更",
      foot: "発注ナビの条件",
    },
    {
      id: "staff",
      icon: "staff",
      title: "スキル",
      count: "8 つ",
      href: mockHref("skills"),
      viz: {
        kind: "items",
        rows: [
          { title: "チケットを作る", note: "承認なしで実行できる", badge: { label: "出ない", tone: "success" } },
          { title: "メールを送る", note: "外に出る前に人が承認する", badge: { label: "承認が要る", tone: "warning" } },
          { title: "請求書を作る", note: "外に出る前に人が承認する", badge: { label: "承認が要る", tone: "warning" } },
        ],
      },
      foot: "運営が配る · 自分のAI で使う",
    },
    {
      id: "org",
      icon: "org",
      title: "組織",
      count: "4 人",
      href: "/members",
      viz: {
        kind: "pairs",
        rows: [
          { k: "代表", v: "高本 聖斗" },
          { k: "メンバー", v: "田中 美咲 · 佐藤 花子 · 鈴木 一郎（招待中）" },
          { k: "1 人ずつのAI", v: "高本のAI · 田中のAI · 佐藤のAI" },
        ],
      },
      foot: "層：会社 › グループ › 個人（この会社の呼び方）",
    },
    {
      id: "rule",
      icon: "rule",
      title: "決まり（ナレッジ）",
      count: "4 ページ",
      href: "/knowledge",
      viz: {
        kind: "items",
        rows: [
          { title: "外に出るものは承認を通す", badge: { label: "会社", tone: "warning" } },
          { title: "見積は税込を先に書く", badge: { label: "グループ", tone: "neutral" } },
          { title: "初回は値引きしない", badge: { label: "自分", tone: "neutral" } },
        ],
      },
      foot: "ナレッジに書く（会社 2 · グループ 1 · 自分 1）· 確実に止める物は運営のフック",
    },
    {
      id: "memory",
      icon: "memory",
      title: "記憶とナレッジ",
      count: "14 件",
      href: "/ai/talk",
      viz: {
        kind: "pairs",
        rows: [
          { k: "会社", v: "4 件" },
          { k: "グループ", v: "3 件" },
          { k: "個人", v: "3 件" },
          { k: "自分のAI", v: "2 件" },
          { k: "確認待ち", v: "2 件" },
        ],
      },
      changed: "第 4 版で ＋2",
      foot: "京蟻は税込を先に · 請求書は内訳の行を付ける",
    },
  ],
  versions: [
    {
      id: "v4",
      version: "第 4 版",
      at: "12/10",
      what: "くり返すチケットの条件 · 記憶 2 件",
      by: "高本のAI（承認済み）",
    },
    { id: "v3", version: "第 3 版", at: "12/8", what: "目標「今期の売上」を改訂", by: "高本 聖斗" },
    { id: "v2", version: "第 2 版", at: "12/5", what: "使うスキルを確定", by: "高本 聖斗" },
    { id: "v1", version: "第 1 版", at: "12/4", what: "はじめの形（高本のAIのたたき台）", by: "高本のAI → 高本 聖斗" },
  ],
  templates: [
    {
      id: "t1",
      name: "受託開発（一人社長）",
      source: "運営が配った",
      body: "目標 2 階層 · 台帳 3 · スキル 8",
      act: "base",
    },
    { id: "t2", name: "自社のいまの定義", source: "会社で作った", body: "第 4 版の写し", act: "save" },
  ],
  templateNote:
    "テンプレは勝手には共有されません。運営が配ったもの・会社で作ったもの・自分で公開したものだけです。業種ごとの別の製品は作りません。定義の写しが違うだけです。",
};

/** 層が無い会社（会社 → あなた → 自分のAI の 3 段だけ） */
export const MODEL_SOLO: CompanyModelViewProps = {
  ...MODEL,
  core: { ...MODEL.core, version: "会社モデル · 第 4 版 · 層が無い会社（会社 → あなた → 自分のAI の 3 段）" },
  solo: {
    top: { id: "company", title: "会社（あなた）", note: "受注 10 件／四半期 · 売上 3,000 万円" },
    nodes: [
      { id: "me", title: "あなた", note: "受注 6 件 · 提案 · 制作" },
      { id: "ai", title: "高本のAI", note: "新規リード 40 件 · 請求の当日発行 100% · 一次返信 24 時間以内" },
    ],
    note: "人を招くと「層」が増え、目標は層ごとに配れるようになります。",
    editHref: mockHref("goal-edit"),
  },
};
