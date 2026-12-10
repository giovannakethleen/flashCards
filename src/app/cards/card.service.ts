import { Injectable } from '@angular/core';

import { CardAccessService } from './card-access.service';
import { CardAnalyticsService } from './card-analytics.service';
import { CardBackupService } from './card-backup.service';

import type {
  DailyStudyDeck,
  DailyActivity,
  DifficultCard,
  FlashcardInput,
  FlashcardRecord,
  LearningInsights,
  WeeklyLearningProgress,
} from './card.models';
export type {
  DailyStudyDeck,
  DailyActivity,
  DifficultCard,
  FlashcardInput,
  FlashcardRecord,
  LearningInsights,
  WeeklyLearningProgress,
} from './card.models';

@Injectable({ providedIn: 'root' })
export class CardService {
  constructor(
    private readonly access: CardAccessService,
    private readonly analytics: CardAnalyticsService,
    private readonly backup: CardBackupService,
  ) {}

  async createCard(input: FlashcardInput) {
    const client = this.access.getClient();
    const user = this.access.getCurrentUser();

    const payload = {
      user_id: user.id,
      english_text: input.english_text.trim(),
      portuguese_text: input.portuguese_text.trim(),
      focus_word: input.focus_word?.trim() || null,
      category: this.normalizeCategory(input.category),
      source: input.source?.trim() || null,
      audio_info: input.audio_info?.trim() || null,
      level: input.level?.trim() || null,
      next_review_at: input.next_review_at ?? new Date().toISOString(),
      review_count: input.review_count ?? 0,
      mistake_count: input.mistake_count ?? 0,
      last_reviewed_at: input.last_reviewed_at ?? null,
      created_at: new Date().toISOString(),
    };

    const { data, error } = await client.from('flashcards').insert([payload]).select().single();

    if (error) {
      throw new Error(error.message || 'Não foi possível salvar o cartão.');
    }

    return data;
  }

  async createCards(inputs: FlashcardInput[]): Promise<void> {
    if (!inputs.length) {
      throw new Error('Selecione pelo menos um cartão para salvar.');
    }

    const client = this.access.getClient();
    const user = this.access.getCurrentUser();
    const createdAt = new Date().toISOString();
    const payload = inputs.map((input) => ({
      user_id: user.id,
      english_text: input.english_text.trim(),
      portuguese_text: input.portuguese_text.trim(),
      focus_word: input.focus_word?.trim() || null,
      category: this.normalizeCategory(input.category),
      source: input.source?.trim() || null,
      audio_info: input.audio_info?.trim() || null,
      level: input.level?.trim() || null,
      next_review_at: input.next_review_at ?? createdAt,
      review_count: input.review_count ?? 0,
      mistake_count: input.mistake_count ?? 0,
      last_reviewed_at: input.last_reviewed_at ?? null,
      created_at: createdAt,
    }));

    const { error } = await client.from('flashcards').insert(payload);
    if (error) {
      throw new Error(error.message || 'Não foi possível salvar os cartões selecionados.');
    }
  }

  async getDueCards(): Promise<FlashcardRecord[]> {
    const client = this.access.getClient();
    const user = this.access.getCurrentUser();

    const now = new Date().toISOString();

    const { data, error } = await client
      .from('flashcards')
      .select('*')
      .eq('user_id', user.id)
      .lte('next_review_at', now)
      .order('next_review_at', { ascending: true });

    if (error) {
      throw new Error(error.message || 'Não foi possível carregar os cartões para revisão.');
    }

    return (data ?? []) as FlashcardRecord[];
  }

  async getDailyStudyCards(
    limit = 30,
    maxNewCards = 10,
    difficultOnly = false,
  ): Promise<DailyStudyDeck> {
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      !Number.isInteger(maxNewCards) ||
      maxNewCards < 0 ||
      maxNewCards > limit
    ) {
      throw new Error('A meta diária de cartões informada é inválida.');
    }

    const client = this.access.getClient();
    const user = this.access.getCurrentUser();
    const appDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
    }).format(new Date());
    const dayStart = new Date(`${appDate}T00:00:00-03:00`);
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
    const { data: activityData, error: activityError } = await client
      .from('flashcard_activity')
      .select('card_id')
      .eq('user_id', user.id)
      .eq('activity_type', 'card_reviewed')
      .gte('occurred_at', dayStart.toISOString())
      .lt('occurred_at', dayEnd.toISOString())
      .order('occurred_at', { ascending: true })
      .limit(limit);

    if (activityError) {
      throw new Error(activityError.message || 'Não foi possível verificar seus estudos de hoje.');
    }

    const activities = (activityData ?? []) as Array<{ card_id: string | null }>;
    const studiedToday = activities.length;
    const reviewSlots = Math.max(0, limit - studiedToday);
    const cardReviewCounts = new Map<string, number>();
    for (const activity of activities) {
      if (activity.card_id) {
        cardReviewCounts.set(
          activity.card_id,
          (cardReviewCounts.get(activity.card_id) ?? 0) + 1,
        );
      }
    }

    const reviewedCardIds = [...cardReviewCounts.keys()];
    let newCardsStudiedToday = 0;
    if (reviewedCardIds.length) {
      const { data: reviewedCards, error: reviewedCardsError } = await client
        .from('flashcards')
        .select('id, review_count')
        .eq('user_id', user.id)
        .in('id', reviewedCardIds);
      if (reviewedCardsError) {
        throw new Error(
          reviewedCardsError.message || 'Não foi possível verificar os novos cartões estudados.',
        );
      }
      const reviewCounts = new Map(
        ((reviewedCards ?? []) as Array<{ id: string; review_count: number | null }>).map(
          (card) => [card.id, card.review_count ?? 0],
        ),
      );
      // Matching counts show the card had no reviews before today.
      newCardsStudiedToday = [...cardReviewCounts].filter(
        ([cardId, count]) => reviewCounts.get(cardId) === count,
      ).length;
    }

    const dueCards = reviewSlots && !difficultOnly ? await this.getDueCards() : [];
    const dueReviews = dueCards.filter(
      (card) => (card.review_count ?? 0) > 0 || Boolean(card.last_reviewed_at),
    );
    const selectedReviews = difficultOnly
      ? reviewSlots
        ? (await this.analytics.getDifficultCards(limit))
            .filter((card) => !cardReviewCounts.has(card.id))
            .slice(0, reviewSlots)
        : []
      : dueReviews.slice(0, reviewSlots);
    const remainingSlots = reviewSlots - selectedReviews.length;
    const remainingNewCards = difficultOnly
      ? 0
      : Math.max(0, maxNewCards - newCardsStudiedToday);
    const newCardLimit = Math.min(remainingNewCards, remainingSlots);

    if (!newCardLimit) {
      return {
        cards: selectedReviews,
        studiedToday,
        newCardsStudiedToday,
        dailyLimit: limit,
      };
    }

    const { data, error } = await client
      .from('flashcards')
      .select('*')
      .eq('user_id', user.id)
      .or('review_count.eq.0,review_count.is.null')
      .is('last_reviewed_at', null)
      .order('created_at', { ascending: true })
      .limit(newCardLimit);

    if (error) {
      throw new Error(error.message || 'Não foi possível carregar cartões novos para hoje.');
    }

    return {
      cards: [...selectedReviews, ...((data ?? []) as FlashcardRecord[])],
      studiedToday,
      newCardsStudiedToday,
      dailyLimit: limit,
    };
  }

  async getAllCards(): Promise<FlashcardRecord[]> {
    const client = this.access.getClient();
    const user = this.access.getCurrentUser();

    const { data, error } = await client
      .from('flashcards')
      .select('*')
      .eq('user_id', user.id)
      .order('next_review_at', { ascending: true })
      .limit(100);

    if (error) {
      throw new Error(
        error.message || 'Não foi possível carregar os cartões para uma nova revisão.',
      );
    }

    return (data ?? []) as FlashcardRecord[];
  }

  async getDifficultCards(limit = 5): Promise<FlashcardRecord[]> {
    return this.analytics.getDifficultCards(limit);
  }

  async getDashboardStats() {
    return this.analytics.getDashboardStats();
  }

  async getLearningInsights(): Promise<LearningInsights> {
    return this.analytics.getLearningInsights();
  }

  async getActivityCalendar(
    startDate: string,
    endDate: string,
    timeZone: string,
  ): Promise<DailyActivity[]> {
    return this.analytics.getActivityCalendar(startDate, endDate, timeZone);
  }

  async listCards(filters?: { search?: string; category?: string }): Promise<FlashcardRecord[]> {
    const client = this.access.getClient();
    const user = this.access.getCurrentUser();
    const pageSize = 1000;
    const cards: FlashcardRecord[] = [];

    for (let offset = 0; ; offset += pageSize) {
      let query = client
        .from('flashcards')
        .select('*')
        .eq('user_id', user.id)
        .order('next_review_at', { ascending: true })
        .order('id', { ascending: true });

      if (filters?.search) {
        const term = filters.search.trim();
        if (term) {
          const pattern = `%${term.replace(/[\\%_]/g, '\\$&')}%`;
          const filterValue = `"${pattern.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
          query = query.or(
            `english_text.ilike.${filterValue},portuguese_text.ilike.${filterValue}`,
          );
        }
      }

      if (filters?.category) {
        query = query.eq('category', filters.category);
      }

      const { data, error } = await query.range(offset, offset + pageSize - 1);

      if (error) {
        throw new Error(error.message || 'Não foi possível carregar a coleção.');
      }

      const page = (data ?? []) as FlashcardRecord[];
      cards.push(...page);
      if (page.length < pageSize) {
        return cards;
      }
    }
  }

  async deleteCard(cardId: string) {
    const client = this.access.getClient();
    const user = this.access.getCurrentUser();

    const { error } = await client
      .from('flashcards')
      .delete()
      .eq('id', cardId)
      .eq('user_id', user.id);

    if (error) {
      throw new Error(error.message || 'Não foi possível excluir o cartão.');
    }
  }

  async updateCard(cardId: string, input: Partial<FlashcardInput>) {
    const client = this.access.getClient();
    const user = this.access.getCurrentUser();

    const payload: Partial<FlashcardInput> = {
      ...input,
      english_text: input.english_text?.trim() ?? undefined,
      portuguese_text: input.portuguese_text?.trim() ?? undefined,
      focus_word: input.focus_word?.trim() || null,
      category: this.normalizeCategory(input.category),
      source: input.source?.trim() || null,
      audio_info: input.audio_info?.trim() || null,
      level: input.level?.trim() || null,
    };

    const { error } = await client
      .from('flashcards')
      .update(payload)
      .eq('id', cardId)
      .eq('user_id', user.id);

    if (error) {
      throw new Error(error.message || 'Não foi possível atualizar o cartão.');
    }
  }

  async exportJson(): Promise<string> {
    return this.backup.exportJson();
  }

  async importJson(file: File, mode: 'merge' | 'replace') {
    return this.backup.importJson(file, mode);
  }
  async updateReview(cardId: string, result: 'miss' | 'hard' | 'remembered' | 'easy') {
    const client = this.access.getClient();
    this.access.getCurrentUser();

    const { error } = await client.rpc('record_flashcard_review', {
      p_card_id: cardId,
      p_result: result,
    });

    if (error) {
      throw new Error(error.message || 'Não foi possível atualizar o progresso do cartão.');
    }
  }

  private normalizeCategory(category?: string | null) {
    return category?.trim().toLocaleLowerCase() || null;
  }
}
