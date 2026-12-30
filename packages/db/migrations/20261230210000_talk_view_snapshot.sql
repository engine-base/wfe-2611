-- K-2072：会話を読む関数が、会話の行と「作業中か」を同じ時点で読むようにする。
-- 何も付けない関数（volatile）は、中の文ごとに新しい時点を見る。読んでいる途中で仕事が「待ち→動いている」「動いている→終わり」に替わると、
-- 行にも作業中にも出ない答え（返事が無く、作業中でもない）になり、流れの使えない画面はそこで見に行くのをやめて、返事が出ないままになっていた。
-- 読むだけの関数なので stable にする。中の文は全部、呼んだ文の始まりの時点を見る。
-- 後の migration でこの 2 つを作り直す時は、stable を書く（書かないと外れる・K2072-API-003 が見る）
alter function app.agent_state(uuid, uuid) stable;
alter function app.conversation_view(uuid, uuid) stable;
