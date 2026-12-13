export interface LessonSummary {
  id: string;
  title: string;
  topic: string;
  subject: string;
  chapter: string;
  instructor: string;
  language: string;
  mode_label: string;
  source_label: string;
  status: string;
  concept_count: number;
  average_mastery: number;
  weak_count: number;
}

export interface CaptionCue {
  start: number;
  end: number;
  text: string;
}

export interface RecapCardSpec {
  icon?: string;
  badge?: string;
  label?: string;
  detail?: string;
  accent?: string;
}

export interface ReelPayload {
  id: string;
  concept_id: string;
  variant: "standard" | "recap";
  source_type: string;
  title: string;
  subtitle?: string;
  instructor?: string;
  time_range?: string;
  duration_sec: number;
  video_url: string;
  badge: string;
  language?: string;
  key_takeaways?: string[];
  captions?: CaptionCue[];
  recap_data?: {
    language?: string;
    headline?: string;
    exam_rule?: string;
    cards?: RecapCardSpec[];
  };
}

export interface QuizOption {
  id: string;
  text: string;
}

export interface QuizAttemptSummary {
  selected_option: string;
  correct_option: string;
  is_correct: boolean;
  explanation: string;
}

export interface QuizPayload {
  id: string;
  concept_id: string;
  source_label: string;
  question: string;
  options: QuizOption[];
}

export interface FeedItem {
  type: "reel" | "quiz";
  reel?: ReelPayload;
  quiz?: QuizPayload;
  concept_title: string;
  page?: string;
  textbook_excerpt?: string;
  mastery?: number;
  status?: "mastered" | "in_progress" | "weak";
  previous_attempt?: QuizAttemptSummary | null;
  injected_reason?: string;
}

export interface ConceptNode {
  id: string;
  order_index: number;
  title: string;
  subtitle: string;
  page: string;
  time_range: string;
  duration_sec: number;
  mastery: number;
  status: "mastered" | "in_progress" | "weak";
  is_weak: boolean;
  key_takeaways: string[];
}

export interface TreeResponse {
  lesson_id: string;
  average_mastery: number;
  meta: {
    title: string;
    topic: string;
    subject: string;
    chapter: string;
    instructor: string;
    mode_label: string;
    source_label: string;
    quick_prompts: string[];
  };
  concepts: ConceptNode[];
}

export interface AskResponse {
  grounded: boolean;
  answer: string;
  citation?: {
    chapter: string;
    lesson: string;
    page: string;
    heading: string;
    exact_quote: string;
    jump_concept_id: string;
  } | null;
}
