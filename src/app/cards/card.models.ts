export interface FlashcardInput {
  english_text: string;
  portuguese_text: string;
  focus_word?: string | null;
  category?: string | null;
  source?: string | null;
  audio_info?: string | null;
  level?: string | null;
  next_review_at?: string;
  review_count?: number;
  mistake_count?: number;
  last_reviewed_at?: string | null;
}

export interface FlashcardRecord extends FlashcardInput {
  id: string;
  user_id: string;
  next_review_at: string;
  created_at?: string;
  updated_at?: string;
}

export interface DailyStudyDeck {
  cards: FlashcardRecord[];
  studiedToday: number;
  newCardsStudiedToday: number;
  dailyLimit: number;
}

export interface DailyActivity {
  date: string;
  cardsAdded: number;
  cardsStudied: number;
  reviews: number;
}

export interface DifficultCard {
  id: string;
  english_text: string;
  portuguese_text: string;
  mistake_count: number;
  review_count: number;
}

export interface WeeklyLearningProgress {
  weekStart: string;
  label: string;
  reviews: number;
  accuracy: number | null;
}

export interface LearningInsights {
  accuracy: number | null;
  reviewCount: number;
  difficultCards: DifficultCard[];
  weeklyProgress: WeeklyLearningProgress[];
}
