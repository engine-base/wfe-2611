import { cookies } from "next/headers";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";
import { MockView } from "../render";

// チケットの地図の下絵の 1 つの状態（/dev/mock/v2073-map/<id>）。?pick=<番号> で選んだ形、&path=1 で動線だけの形で開く。明るい／暗いは外の layout が cookie から <html data-theme> に付ける
export default async function MockV2073MapState({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const { pick, path } = await searchParams;
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <div data-mock={id}>
      <MockView
        id={id}
        theme={theme}
        {...(typeof pick === "string" ? { first: { number: pick, only: path === "1" } } : {})}
      />
    </div>
  );
}
