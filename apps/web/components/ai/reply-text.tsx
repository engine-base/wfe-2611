"use client";
// 返事の本文だけ（見出し・表・コードなどの書式つき）。書式の決まりは chat.css の返事の箱の物なので、その並びで包む。
//   AI と会話する 1 つの欄（components/k/talk・K-2052）が使う。箱の色と余白は、使う側の CSS が外す
import { Markdown } from "./markdown";
import "./chat.css";

export function ReplyText({ text, streaming = false }: { text: string; streaming?: boolean }) {
  return (
    <div className="kc">
      <div className="msg c">
        <div className="bub">
          <Markdown text={text} streaming={streaming} />
        </div>
      </div>
    </div>
  );
}
