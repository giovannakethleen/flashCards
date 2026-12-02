import { Injectable } from '@angular/core';

import { CardAccessService } from './card-access.service';
import type { FlashcardRecord } from './card.models';

@Injectable({ providedIn: 'root' })
export class CardBackupService {
  constructor(private readonly access: CardAccessService) {}

  async exportJson(): Promise<string> {
    const client = this.access.getClient();
    const user = this.access.getCurrentUser();
    const pageSize = 1000;
    const cards: FlashcardRecord[] = [];

    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await client
        .from('flashcards')
        .select('*')
        .eq('user_id', user.id)
        .order('id', { ascending: true })
        .range(offset, offset + pageSize - 1);

      if (error) {
        throw new Error(error.message || 'Não foi possível exportar os cartões.');
      }

      cards.push(...(data ?? []));
      if ((data ?? []).length < pageSize) {
        break;
      }
    }

    return JSON.stringify(
      cards.map((item) => ({
        english_text: item.english_text,
        portuguese_text: item.portuguese_text,
        focus_word: item.focus_word ?? '',
        category: item.category ?? '',
        source: item.source ?? '',
        audio_info: item.audio_info ?? '',
        level: item.level ?? '',
        next_review_at: item.next_review_at,
        review_count: item.review_count ?? 0,
        mistake_count: item.mistake_count ?? 0,
        last_reviewed_at: item.last_reviewed_at ?? null,
      })),
      null,
      2,
    );
  }

  async importJson(file: File, mode: 'merge' | 'replace') {
    const client = this.access.getClient();
    const user = this.access.getCurrentUser();

    const text = await file.text();
    const parsed = JSON.parse(text);

    if (!Array.isArray(parsed)) {
      throw new Error('Arquivo JSON inválido: a estrutura precisa ser uma lista de cartões.');
    }

    const maxCounterValue = 2_147_483_647;
    const validCards = parsed.map((item, index) => {
      if (!item || typeof item !== 'object') {
        throw new Error(`Item ${index + 1} inválido.`);
      }

      const englishText = typeof item.english_text === 'string' ? item.english_text.trim() : '';
      const portugueseText =
        typeof item.portuguese_text === 'string' ? item.portuguese_text.trim() : '';
      const level = typeof item.level === 'string' ? item.level.trim() || null : null;

      if (!englishText || !portugueseText) {
        throw new Error(`Cartão ${index + 1} está sem frase ou tradução válidas.`);
      }
      if (level && !['beginner', 'intermediate', 'advanced'].includes(level)) {
        throw new Error(`Cartão ${index + 1} tem um nível de inglês inválido.`);
      }

      const reviewCount = item.review_count ?? 0;
      const mistakeCount = item.mistake_count ?? 0;
      if (
        typeof reviewCount !== 'number' ||
        !Number.isInteger(reviewCount) ||
        reviewCount < 0 ||
        reviewCount > maxCounterValue
      ) {
        throw new Error(`Cartão ${index + 1} tem uma quantidade de revisões inválida.`);
      }
      if (
        typeof mistakeCount !== 'number' ||
        !Number.isInteger(mistakeCount) ||
        mistakeCount < 0 ||
        mistakeCount > maxCounterValue ||
        mistakeCount > reviewCount
      ) {
        throw new Error(`Cartão ${index + 1} tem uma quantidade de erros inválida.`);
      }

      const nextReviewAt =
        typeof item.next_review_at === 'string' ? item.next_review_at : new Date().toISOString();
      if (Number.isNaN(Date.parse(nextReviewAt))) {
        throw new Error(`Cartão ${index + 1} tem uma data de revisão inválida.`);
      }

      const lastReviewedAt =
        typeof item.last_reviewed_at === 'string' && item.last_reviewed_at.trim()
          ? item.last_reviewed_at
          : null;
      if (lastReviewedAt && Number.isNaN(Date.parse(lastReviewedAt))) {
        throw new Error(`Cartão ${index + 1} tem uma data de revisão anterior inválida.`);
      }

      return {
        user_id: user.id,
        english_text: englishText,
        portuguese_text: portugueseText,
        focus_word: typeof item.focus_word === 'string' ? item.focus_word.trim() : null,
        category: typeof item.category === 'string' ? item.category.trim() : null,
        source: typeof item.source === 'string' ? item.source.trim() : null,
        audio_info: typeof item.audio_info === 'string' ? item.audio_info.trim() : null,
        level,
        next_review_at: nextReviewAt,
        review_count: reviewCount,
        mistake_count: mistakeCount,
        last_reviewed_at: lastReviewedAt,
      };
    });

    if (mode === 'replace') {
      const { data, error } = await client.rpc('replace_flashcards', {
        p_cards: validCards,
      });

      if (error) {
        throw new Error(error.message || 'Não foi possível substituir os cartões.');
      }

      return Number(data ?? validCards.length);
    }

    if (validCards.length) {
      const { error } = await client.from('flashcards').insert(validCards);

      if (error) {
        throw new Error(error.message || 'Não foi possível importar os cartões.');
      }
    }

    return validCards.length;
  }

}
