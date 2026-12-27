"use client";
// AI の動かし方 の下絵の入れ物（K-2009）：選んだ道・会社のキーの状態・開いている小窓・出ている注意を持つ。views は描くだけ。
//   丸を選ぶと選んだ道が替わる（各自の Bridge を選んだ時だけ、各自がつなぐ場所の案内が出る）→「保存する」で知らせが出る。
//   「キーを預ける」・行の「預ける」「新しいキーを預ける」→ 小窓 →「確かめて預ける」でその提供者が 有効 になり、キーの注意が消える。「やめる」・×・Esc は閉じる。
//   行の「失効させる」でその提供者が 未登録 に戻る。注意の帯の「Bridge に戻す」は動かす道を各自の Bridge に替えて注意を消す・「従量で続ける」は注意を消す。
//   今月の使用量の上限は、運営の プラン の画面（v2-ops-plans）で決めた値を読む（固定の字にしない）。
//   状態の入口（?state=…）は、最初の値 init を変えた物
import { useState } from "react";
import { notify } from "@/components/k";
import { usePlans } from "@/features/V2/plans-store";
import { LLM_BASE_LIMIT, LLM_PLAN_KEY, withLimit } from "./sample";
import { KEY_ACT, LlmRoutesView, type KeyView, type LlmRoutesViewProps } from "./views";

export function LlmRoutesFlow({ init, me, today }: { init: LlmRoutesViewProps; me: string; today: string }) {
  const [defaultValue, setDefaultValue] = useState(init.defaultValue);
  const [offlineValue, setOfflineValue] = useState(init.offlineValue);
  const [keys, setKeys] = useState<readonly KeyView[]>(init.keys);
  const [keyFor, setKeyFor] = useState(init.keyDialogFor);
  const [alerts, setAlerts] = useState(init.alerts ?? []);

  // 運営マネージドの月の上限は、運営の プラン の画面で決めた値（下見の間の置き場）から読む：そこで上限を変えると、ここの字と目盛りも替わる
  const { plans } = usePlans();
  const limit = plans.find((d) => d.key === LLM_PLAN_KEY)?.llmLimit ?? LLM_BASE_LIMIT;
  const shown = withLimit({ ...init, alerts }, limit);

  /** キーを預ける注意（主の操作が「新しいキーを預ける」の帯） */
  const isKeyAlert = (a: { acts: readonly [string, string] }): boolean => a.acts[0] === KEY_ACT["無効"];

  return (
    <LlmRoutesView
      {...init}
      defaultValue={defaultValue}
      offlineValue={offlineValue}
      keys={keys}
      keyDialogFor={keyFor}
      usage={shown.usage}
      {...(shown.forecast ? { forecast: shown.forecast } : {})}
      alerts={shown.alerts ?? alerts}
      acts={{
        onDefault: setDefaultValue,
        onOffline: setOfflineValue,
        onSave: () => notify("AI の動かし方を保存しました"),
        // 箱の頭の「キーを預ける」：まだ有効なキーの無い最初の提供者（全部有効なら最初の提供者）
        onKeyOpen: () => setKeyFor((keys.find((k) => k.state !== "有効") ?? keys[0])?.provider),
        onKeyAct: (provider) => {
          const key = keys.find((k) => k.provider === provider);
          if (!key) return;
          if (key.state !== "有効") {
            setKeyFor(provider);
            return;
          }
          setKeys(keys.map((k) => (k.provider === provider ? { provider, state: "未登録" } : k)));
          notify(`${provider} のキーを失効させました`);
        },
        onKeyClose: () => setKeyFor(undefined),
        onKeySave: () => {
          if (!keyFor) return;
          setKeys(
            keys.map((k) =>
              k.provider === keyFor ? { provider: keyFor, state: "有効", by: me, since: today, checked: today } : k,
            ),
          );
          setAlerts(alerts.filter((a) => !isKeyAlert(a)));
          setKeyFor(undefined);
          notify(`${keyFor} のキーを預けました`);
        },
        onAlert: (title, act) => {
          const alert = alerts.find((a) => a.title === title);
          if (!alert) return;
          if (act === 0 && isKeyAlert(alert)) {
            setKeyFor((keys.find((k) => k.state === "無効") ?? keys[0])?.provider);
            return;
          }
          if (act === 1) setDefaultValue(init.memberRoute);
          setAlerts(alerts.filter((a) => a.title !== title));
          notify(act === 1 ? "動かす道を各自の Bridge に戻しました" : `${alert.acts[0]}にしました`);
        },
      }}
    />
  );
}
