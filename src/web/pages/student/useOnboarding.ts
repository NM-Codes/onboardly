import type { Answer, AnswerResult, StudentProgress, StudentViewDto } from "@shared/types";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, getStudentView } from "../../api";

export type OnboardingState = "loading" | "invalid" | "error" | "ready";

/** Stores a graded answer in the local progress, the same way the server stored it. */
export function applyAnswerToProgress(
  progress: StudentProgress,
  questionId: string,
  answer: Answer,
  result: AnswerResult,
): StudentProgress {
  return {
    ...progress,
    questions: {
      ...progress.questions,
      [questionId]: {
        attempts: result.attempts,
        correct: result.correct,
        answer,
        solution: result.solution,
        explanation: result.solution ? result.explanation : "",
      },
    },
  };
}

/**
 * Loads the student's view once per token and keeps it as the client's copy of the server state.
 * Answers, completed steps and notes are applied locally after the server confirmed them, so the
 * page does not need to reload everything after each action.
 */
export function useOnboarding(token: string) {
  const [state, setState] = useState<OnboardingState>("loading");
  const [data, setData] = useState<StudentViewDto | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setState("loading");
    getStudentView(token).then(
      (d) => {
        if (!current) return;
        setData(d);
        setState("ready");
      },
      // Any 404 means "this link does not work"; the reason is deliberately not told apart.
      (e) => current && setState(e instanceof ApiError && e.status === 404 ? "invalid" : "error"),
    );
    return () => {
      current = false;
    };
  }, [token, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  // Bumped by every silent reload, so views that keep local state can start over from the new server state.
  const [version, setVersion] = useState(0);
  const reloading = useRef(false);

  /**
   * Refetches without leaving the "ready" state (no loading screen). Used after a 409, when the server state
   * moved under the page. A 404 still means the link no longer works; other errors keep the current data.
   */
  const reload = useCallback(async () => {
    if (reloading.current) return;
    reloading.current = true;
    try {
      const d = await getStudentView(token);
      setData(d);
      setVersion((v) => v + 1);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setState("invalid");
    } finally {
      reloading.current = false;
    }
  }, [token]);

  /** The link stopped working mid-session (404 link_invalid on a write). */
  const invalidate = useCallback(() => setState("invalid"), []);

  const applyAnswer = useCallback((questionId: string, answer: Answer, result: AnswerResult) => {
    setData((d) => (d ? { ...d, progress: applyAnswerToProgress(d.progress, questionId, answer, result) } : d));
  }, []);

  const markComplete = useCallback((stepId: string) => {
    setData((d) =>
      d && !d.progress.completedStepIds.includes(stepId)
        ? { ...d, progress: { ...d.progress, completedStepIds: [...d.progress.completedStepIds, stepId] } }
        : d,
    );
  }, []);

  const setNotes = useCallback((text: string) => setData((d) => (d ? { ...d, notes: text } : d)), []);

  return { state, data, version, retry, reload, invalidate, applyAnswer, markComplete, setNotes };
}
