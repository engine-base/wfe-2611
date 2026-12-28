// 開示資料の「設計から作った中身」（K-2026・D-085）。scripts/disclosure/gen_disclosure.py が書いた content.generated.json を読み込む。
//   形が違えば起動で投げる（壊れたファイルで版を出さない）。口はこの値を DB の関数の 1 つ目の引数に渡す
import raw from "./content.generated.json" with { type: "json" };

export interface DisclosureItem {
  key: string;
  label: string;
}
export interface DisclosureSection {
  key: string;
  title: string;
  items: DisclosureItem[];
}
export interface DisclosureStatic {
  generated_at: string;
  sections: DisclosureSection[];
}

const isItem = (v: unknown): v is DisclosureItem => {
  const o = v as Partial<DisclosureItem> | null;
  return !!o && typeof o.key === "string" && typeof o.label === "string";
};
const isSection = (v: unknown): v is DisclosureSection => {
  const o = v as Partial<DisclosureSection> | null;
  return (
    !!o && typeof o.key === "string" && typeof o.title === "string" && Array.isArray(o.items) && o.items.every(isItem)
  );
};

/** 読み込んだ値を確かめて返す。合わなければ投げる */
export function readStatic(v: unknown): DisclosureStatic {
  const o = v as { generated_at?: unknown; sections?: unknown } | null;
  if (
    !o ||
    typeof o.generated_at !== "string" ||
    Number.isNaN(Date.parse(o.generated_at)) ||
    !Array.isArray(o.sections) ||
    !o.sections.every(isSection)
  )
    throw new Error("content.generated.json の形が違う。python3 scripts/disclosure/gen_disclosure.py を流す");
  return { generated_at: o.generated_at, sections: o.sections };
}

export const DISCLOSURE_STATIC: DisclosureStatic = readStatic(raw);
