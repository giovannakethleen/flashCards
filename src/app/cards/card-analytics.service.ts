import { Injectable } from '@angular/core';

import { CardAccessService } from './card-access.service';
import type {
  DailyActivity,
  DifficultCard,
  FlashcardRecord,
  LearningInsights,
} from './card.models';

interface DailyActivityRow {
  activity_date: string;
  cards_added: number;
  cards_studied: number;
  reviews: number;
}

@Injectable({ providedIn: 'root' })
export class CardAnalyticsService {
  constructor(private readonly access: CardAccessService) {}

  async getDifficultCards(limit = 5): Promise<FlashcardRecord[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new Error('A quantidade de cartões difíceis deve estar entre 1 e 100.');
    }

    const client = this.access.getClient();
    const user = this.access.getCurrentUser();
    const { data, error } = await client
      .from('flashcards')
      .select('*')
      .eq('user_id', user.id)
      .gt('mistake_count', 0)
      .order('mistake_count', { ascending: false })
      .order('review_count', { ascending: false })
      .limit(limit);

    if (error) {
      throw new Error(error.message || 'Não foi possível carregar os cartões mais difíceis.');
    }

    return (data ?? []) as FlashcardRecord[];
  }

  async getDashboardStats() {
    const client = this.access.getClient();
    const user = this.access.getCurrentUser();
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    const nowIso = now.toISOString();

    const [total, dueToday, reviewedToday] = await Promise.all([
      client.from('flashcards').select('id', { count: 'exact', head: true }).eq('user_id', user.id),
      client
        .from('flashcards')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .lte('next_review_at', nowIso),
      client
        .from('flashcards')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .gte('last_reviewed_at', startOfToday),
    ]);

    const error = total.error ?? dueToday.error ?? reviewedToday.error;

    if (error) {
      throw new Error(error.message || 'Não foi possível carregar o resumo de estudos.');
    }

    return {
      totalCards: total.count ?? 0,
      dueToday: dueToday.count ?? 0,
      reviewedToday: reviewedToday.count ?? 0,
    };
  }

  async getLearningInsights(): Promise<LearningInsights> {
    const client = this.access.getClient();
    this.access.getCurrentUser();
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const { data, error } = await client.rpc('get_flashcard_learning_insights', {
      p_timezone: timeZone,
    });

    if (error) {
      if (
        error.code === 'PGRST202' ||
        error.message?.includes('get_flashcard_learning_insights')
      ) {
        throw new Error(
          'As estatísticas ainda não estão habilitadas no Supabase. Execute o arquivo supabase/card-maintenance-functions.sql no SQL Editor e tente novamente.',
        );
      }

      throw new Error(error.message || 'Não foi possível carregar suas estatísticas de estudo.');
    }

    return data as unknown as LearningInsights;
  }

  async getActivityCalendar(
    startDate: string,
    endDate: string,
    timeZone: string,
  ): Promise<DailyActivity[]> {
    const client = this.access.getClient();
    this.access.getCurrentUser();

    const { data, error } = await client.rpc('get_flashcard_activity', {
      p_start_date: startDate,
      p_end_date: endDate,
      p_timezone: timeZone,
    });

    if (error) {
      if (error.code === 'PGRST202' || error.message?.includes('get_flashcard_activity')) {
        throw new Error(
          'O calendário de cartões ainda não está configurado. Execute supabase/activity-calendar.sql no SQL Editor do Supabase.',
        );
      }

      throw new Error(error.message || 'Não foi possível carregar o calendário de atividade.');
    }

    return (data ?? []).map((row: DailyActivityRow) => ({
      date: row.activity_date,
      cardsAdded: Number(row.cards_added),
      cardsStudied: Number(row.cards_studied),
      reviews: Number(row.reviews),
    }));
  }
}
