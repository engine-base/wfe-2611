import type { TestResult } from "@playwright/test/reporter";

export const SLOW_STEP_MS: number;
export function stepLines(result: Pick<TestResult, "startTime" | "duration" | "steps">): string[];
