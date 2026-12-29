"use client";
// 「記憶に使わない」（D-104.1）。その会話だけに効く
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Checkbox } from "@/components/k";
import type { Agent } from "@/lib/agent";
import { agentConversationSet } from "@/lib/auth/ext";

/** 四角だけ（共通の部品・K-642／K-1309）。出す条件と押した後の動きは呼ぶ側が持つ */
export function MemoryToggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <Checkbox
      size="sm"
      className={`cmem${on ? " on" : ""}`}
      title="オンにすると、自分のAIが毎朝まとめる記憶にこの会話を入れません"
      role="switch"
      aria-label="この会話を記憶に使わない"
      checked={on}
      onChange={(e) => onChange(e.target.checked)}
      data-incognito
      data-choice="ai-composer"
    >
      記憶に使わない
    </Checkbox>
  );
}

/** 会話の上の 1 行。押したらすぐ印を変え、変えられなかったら戻す */
export function MemoryLine({ agent }: { agent: Agent }) {
  const qc = useQueryClient();
  const conv = agent.conversationId;
  const [local, setLocal] = useState<{ id: string; v: boolean } | null>(null);
  if (!conv || !agent.state?.conversation) return null;
  const on = local?.id === conv ? local.v : agent.state.conversation.incognito;
  const set = async (v: boolean) => {
    setLocal({ id: conv, v });
    try {
      await agentConversationSet(conv, { incognito: v });
    } catch (e) {
      setLocal(null);
      toast(`切り替えられませんでした（${e instanceof Error ? e.message : "理由は分かりません"}）`);
    } finally {
      void qc.invalidateQueries({ queryKey: ["agent-conversations"] });
    }
  };
  return (
    <div className="k-agent-memory">
      <MemoryToggle on={on} onChange={(v) => void set(v)} />
      {on ? <span role="status">この会話は、自分のAIが毎朝まとめる記憶に入れません</span> : null}
    </div>
  );
}
