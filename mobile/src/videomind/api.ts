import { AskResponse, FeedItem, LessonSummary, TreeResponse } from "./types";

export class VideoMindApi {
  baseUrl: string;
  userId: string;

  constructor(baseUrl: string, userId: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.userId = userId || "demo-student";
  }

  resolveMediaUrl(path: string): string {
    if (!path) return "";
    if (path.startsWith("http://") || path.startsWith("https://")) return path;
    return `${this.baseUrl}${path.startsWith("/") ? "" : "/"}${path}`;
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        ...(init?.headers || {}),
        "X-User-Id": this.userId,
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.detail || `Server error (${res.status})`);
    }
    return data as T;
  }

  listLessons(): Promise<{ lessons: LessonSummary[]; default_lesson: string | null }> {
    return this.request("/api/lessons");
  }

  getTree(lessonId: string): Promise<TreeResponse> {
    return this.request(`/api/tree?lesson=${encodeURIComponent(lessonId)}`);
  }

  getFeed(lessonId: string, mode: "all" | "weak" = "all"): Promise<{ items: FeedItem[]; weak_count: number }> {
    return this.request(`/api/feed?lesson=${encodeURIComponent(lessonId)}&mode=${mode}`);
  }

  submitQuiz(lessonId: string, quizId: string, selectedOption: string) {
    return this.request<{
      is_correct: boolean;
      correct_option: string;
      explanation: string;
      new_mastery: number;
      recap_injected: boolean;
    }>("/api/quiz/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lesson: lessonId,
        quiz_id: quizId,
        selected_option: selectedOption,
        user_id: this.userId,
      }),
    });
  }

  askQuestion(lessonId: string, question: string, conceptId?: string | null): Promise<AskResponse> {
    return this.request("/api/qa/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lesson: lessonId,
        question,
        concept_id: conceptId || null,
        user_id: this.userId,
      }),
    });
  }

  resetLesson(lessonId: string) {
    return this.request(`/api/reset?lesson=${encodeURIComponent(lessonId)}`, { method: "POST" });
  }
}
