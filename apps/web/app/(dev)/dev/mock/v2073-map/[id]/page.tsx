import { cookies } from "next/headers";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";
import { MockView } from "../render";

// チケットの地図の下絵の 1 つの状態（/dev/mock/v2073-map/<id>）。明るい／暗いは外の layout が cookie から <html data-theme> に付ける
export default async function MockV2073MapState({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <div data-mock={id}>
      <MockView id={id} theme={theme} />
    </div>
  );
}
