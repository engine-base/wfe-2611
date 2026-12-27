// AI の動かし方 /settings/llm の仮の値（K-2009）。顧客は ENGINE BASE・管理者は 高本 聖斗。会社が決める設定なので、言い方は会社（このワークスペース）。
import type { LlmRoutesViewProps } from "./views";

export const LLM_ROUTES: LlmRoutesViewProps = {
  defaults: [
    {
      value: "bridge",
      label: "メンバー各自の PC の Bridge",
      note: "各自の PC が開いている間に、各自の契約で動きます。費用は Kaname の請求に乗りません。",
    },
    {
      value: "company-key",
      label: "会社の API キー（Anthropic・OpenAI・Google）",
      note: "PC が閉じていても、Kaname のサーバーで動きます。費用は提供者から会社へ請求されます。",
    },
    {
      value: "managed",
      label: "運営マネージド",
      note: "運営のキーで動きます。プランの上限まで含み、超えた分は同じ請求書に従量で乗ります。",
      pill: "運営の許可あり",
    },
  ],
  defaultValue: "bridge",
  memberRoute: "bridge",
  offline: [
    {
      value: "wait",
      label: "待つ（PC が開いたら順に片づける）",
      note: "外に出るものは止まったままです。",
    },
    {
      value: "company-key",
      label: "会社の API キーで動かす",
      note: "Kaname のサーバーで動きます。承認が要るものは承認待ちで止まります。",
    },
    {
      value: "managed",
      label: "運営マネージドで動かす",
      note: "上限に近づくと、管理者にお知らせが届きます。",
    },
  ],
  offlineValue: "wait",
  keys: [
    { provider: "Anthropic", state: "有効", by: "高本 聖斗", since: "12/16", checked: "12/16 10:02" },
    { provider: "OpenAI", state: "未登録" },
    { provider: "Google", state: "未登録" },
  ],
  usage: [
    { label: "運営マネージド", text: "62 万 / 100 万トークン", meter: { value: 62, max: 100 } },
    { label: "会社の API キー（Anthropic）", note: "参考・上限なし。費用は会社へ請求", text: "18 万トークン" },
  ],
  forecast: "運営マネージドが 62% です。このペースなら 1/7 に上限に届きます。超えた分は同じ請求書に従量で乗ります",
};

export const LLM_ROUTES_KEY: LlmRoutesViewProps = { ...LLM_ROUTES, keyDialogFor: "Anthropic" };

export const LLM_ROUTES_ALERT: LlmRoutesViewProps = {
  ...LLM_ROUTES,
  keys: [
    { provider: "Anthropic", state: "無効", by: "高本 聖斗", since: "12/16", checked: "12/26 08:40" },
    { provider: "OpenAI", state: "未登録" },
    { provider: "Google", state: "未登録" },
  ],
  usage: [
    {
      label: "運営マネージド",
      text: "100 万 / 100 万トークン",
      meter: { value: 100, max: 100, tone: "danger" },
    },
    { label: "会社の API キー（Anthropic）", note: "参考・上限なし。費用は会社へ請求", text: "18 万トークン" },
  ],
  forecast: "運営マネージドが今月の上限に届きました。続けるか、動かす道を Bridge に戻すかを選んでください",
  alerts: [
    {
      title: "会社の API キーが無効です",
      body: "Anthropic のキーが無効です（提供者が受け付けませんでした）。新しいキーを預けるか、動かす道を Bridge か運営マネージドに戻してください。動いていた仕事は止めてあります。",
      acts: ["新しいキーを預ける", "Bridge に戻す"],
    },
    {
      title: "運営マネージドが今月の上限に届きました",
      body: "今月の上限（100 万トークン）に届きました。超えた分は従量で同じ請求書に乗ります。止めるなら、動かす道を Bridge に戻してください。",
      acts: ["従量で続ける", "Bridge に戻す"],
    },
  ],
};

export const LLM_ROUTES_STOPPED: LlmRoutesViewProps = {
  ...LLM_ROUTES,
  stopped: true,
};
