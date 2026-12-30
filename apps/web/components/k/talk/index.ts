// AI と会話する欄（K-2052）。会話を出す所はどこもこの 1 つを使う
export { AiTalk, type AiTalkProps, type TalkStart } from "./ai-talk";
export { FileArea, FileInput, FilesBox, SentFilesBox, filesIn, pastedFiles, useFileDrop } from "./files";
export { LOCAL_ATTACH, filesWhy, idsOf, useTalkFiles, type KeptFile, type TalkFile, type TalkFiles } from "./use-files";
export { TALK_FILES, TALK_MAX, askedBefore, putBack, spent } from "./rules";
export type * from "./model";
