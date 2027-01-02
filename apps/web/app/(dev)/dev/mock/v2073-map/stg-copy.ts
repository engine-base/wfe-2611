// ステージングの写しの入口（K-2073）。ここは空。写しは本物の題名を含むので、この置き場には入れない（下見の枝だけが、このファイルの中身を替える）
import type { MapLink, MapTicket } from "@/features/F7/map/map-model";

export interface StgCopy {
  /** 写した日時（画面に出す字） */
  readAt: string;
  tickets: readonly MapTicket[];
  links: readonly MapLink[];
}

export const STG_COPY: StgCopy | null = null;
