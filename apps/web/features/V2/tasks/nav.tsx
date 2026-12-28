// タスクの画面の上の小さい道しるべ（K-2001）：一覧・詰まっている・引き継げる仕事・行き先のないタスク の件数。見出しのすぐ下に置き、流しても動かない
import { Row, TextLink } from "@/components/k";
import { mockHref } from "@/features/V2/soon";

/** 画面の見出し（h1）の id */
export const TITLE_ID = "tasks-title";

export interface TasksNavData {
  current: "all" | "blocked" | "pool" | "orphan";
  /** 件数（読めなかった時は null＝数を出さない） */
  blocked: number | null;
  pool: number | null;
  orphan: number | null;
}

/** 道しるべの行き先（本体の頁が渡す。渡さなければ下絵の道） */
export interface TasksNavHrefs {
  all: string;
  blocked: string;
  pool: string;
  orphan: string;
}
const MOCK_HREFS: TasksNavHrefs = {
  all: mockHref("tasks"),
  blocked: mockHref("tasks", "blocked"),
  pool: mockHref("tasks", "pool"),
  orphan: mockHref("tasks", "orphan"),
};

const withCount = (label: string, n: number | null): string => (n === null ? label : `${label} ${n}`);

export function TasksNav({ nav, hrefs = MOCK_HREFS }: { nav: TasksNavData; hrefs?: TasksNavHrefs }) {
  const items = [
    { key: "all", label: "一覧", href: hrefs.all },
    { key: "blocked", label: withCount("詰まっている", nav.blocked), href: hrefs.blocked },
    { key: "pool", label: withCount("引き継げる仕事", nav.pool), href: hrefs.pool },
    { key: "orphan", label: withCount("行き先のないタスク", nav.orphan), href: hrefs.orphan },
  ] as const;
  return (
    <nav aria-label="タスクの見方">
      <Row>
        {items.map((i) => (
          <TextLink key={i.key} href={i.href} aria-current={i.key === nav.current ? "page" : undefined}>
            {i.label}
          </TextLink>
        ))}
      </Row>
    </nav>
  );
}
