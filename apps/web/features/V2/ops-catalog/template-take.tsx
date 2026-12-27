"use client";
// 運営：配るもの の、テンプレの「取り出す」（K-2011・決める人 2026-12-27「その時にいろんな形式に変えられるようにする」）。
//   押すと、出せる形式の一覧が開く（本体のメニュー components/k の Menu）。形式を選ぶと、同じデザインから、その形式のファイルを作って手元に取り出す。
//   下絵で本当に作る形式は、その場でファイルを作る。下絵では作らない形式（PDF・画像）は、一覧に「下絵では作りません」と出し、選ぶと作らない訳を知らせる（作ったふりをしない）。
//   出せる形式の一覧と、ファイルの作り方は template-out.ts
import { ChevronDown, Download } from "lucide-react";
import { Menu, MenuItem, MenuPopup, MenuTrigger, notify } from "@/components/k";
import type { TemplateDesign } from "./template-design";
import { takeOut } from "./template-file";
import { TEMPLATE_OUTS, fileOfOut, type TemplateOut } from "./template-out";
import "./ops-catalog.css";

export interface TemplateTakeProps {
  /** テンプレの名前（取り出した物の題と、知らせの字） */
  name: string;
  /** 取り出すファイルの名前の元（「invoice-v3」） */
  base: string;
  /** 取り出す版のデザイン */
  design: TemplateDesign;
  /** 形式の一覧を開いた形で描く（状態の入口だけが使う） */
  open?: boolean | undefined;
}

export function TemplateTake({ name, base, design, open = false }: TemplateTakeProps) {
  const pick = (out: TemplateOut): void => {
    const file = fileOfOut(design, out, base, name);
    if (!file) {
      notify(`${out.label} は、下絵では取り出せません`, { description: out.why ?? "" });
      return;
    }
    takeOut(file);
    notify(`${file.name} を取り出しました`, { description: `デザインから、${out.label} の形式で作りました` });
  };
  return (
    <Menu defaultOpen={open}>
      <MenuTrigger className="k-btn" variant="outlined" size="sm">
        <Download size={14} aria-hidden="true" />
        取り出す
        <ChevronDown size={12} aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="start">
        {TEMPLATE_OUTS[design.kind].map((out) => (
          <MenuItem key={out.key} onSelect={() => pick(out)}>
            <span className="k-v2oc-out">
              <span>{`${out.label}（${out.ext}）`}</span>
              {out.real ? null : <span className="k-v2oc-out-sub">下絵では作りません</span>}
            </span>
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}
