// グループの一覧の既定の見え方（K-2069・D-220.3）の契約の口 setScopeListView。振る舞いの本体は features/F7/shell/list-view.ts
import { createSetScopeListView } from "../features/F7/shell/list-view.js";
import { defineHooks } from "./registry.js";

export const register = defineHooks({
  name: "scopeListViewHooks",
  make: (d) => {
    const deps = { appPool: d.appPool };
    return { setScopeListView: { before: createSetScopeListView(deps) } };
  },
  fuzz: "same",
});
