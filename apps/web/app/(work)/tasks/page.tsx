// タスク /tasks（K-2017・行為 A14・A50・A55・A56・A92）。中身は ./tasks-page.tsx。
//   日・開いている 1 件・見え方は道（?date・?open・?view）から読む（useSearchParams）ので、読み終えるまでを Suspense で受ける
import { Loading } from "@/components/k";
import { GatedSuspense } from "@/components/k/hydration-gate";
import { TasksPage } from "./tasks-page";

export default function Tasks() {
  return (
    <GatedSuspense fallback={<Loading />}>
      <TasksPage />
    </GatedSuspense>
  );
}
