import { Injectable } from '@angular/core';

import { getSupabaseClient } from './supabase';
import type { SpeakingEvaluation } from './speaking-history.service';

export interface TutorMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface TutorReply {
  reply: string;
  evaluation: SpeakingEvaluation | null;
}

@Injectable({ providedIn: 'root' })
export class TutorService {
  async respond(messages: TutorMessage[], finish = false): Promise<TutorReply> {
    const client = getSupabaseClient();
    if (!client) {
      throw new Error('A configuração do Supabase não está disponível.');
    }

    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError || !sessionData.session) {
      throw new Error('Sua sessão expirou. Entre novamente para continuar.');
    }

    const history = finish
      ? `${JSON.stringify(messages)}\n\nEncerre esta sessão e apresente agora o relatório de desempenho solicitado.`
      : JSON.stringify(messages);
    const { data, error } = await client.functions.invoke('generate-flashcards', {
      body: { action: 'conversation', summary: history },
    });

    if (error) {
      if (error instanceof Error && 'context' in error && error.context instanceof Response) {
        if (error.context.status === 401) {
          throw new Error('Sua sessão expirou. Entre novamente para continuar.');
        }
        if (error.context.status === 400) {
          throw new Error(
            'O Supabase rejeitou o modo de conversação. Publique a versão atualizada da função generate-flashcards e tente novamente.',
          );
        }
        if (error.context.status === 429) {
          throw new Error('O limite gratuito da IA foi atingido. Tente novamente mais tarde.');
        }
        if (error.context.status === 503) {
          throw new Error('O professor com IA não está configurado no Supabase.');
        }
      }
      throw new Error('Não foi possível obter uma resposta agora. Tente novamente.');
    }

    if (typeof data?.reply !== 'string' || !data.reply.trim()) {
      throw new Error('O professor retornou uma resposta inválida.');
    }
    const reply = data.reply.trim();
    return {
      reply,
      evaluation: this.readEvaluation(data.evaluation) ?? (finish ? this.parseEvaluation(reply) : null),
    };
  }

  private readEvaluation(value: unknown): SpeakingEvaluation | null {
    if (!value || typeof value !== 'object') return null;
    const candidate = value as Partial<SpeakingEvaluation>;
    const scores = candidate.scores;
    if (!candidate.summary || !Array.isArray(candidate.priorities) || !scores) return null;
    const validScores = ['fluency', 'grammar', 'vocabulary', 'comprehension'].every((key) => {
      const score = scores[key as keyof typeof scores];
      return typeof score === 'number' && score >= 0 && score <= 10;
    });
    const validPronunciation = scores.pronunciation === null || (
      typeof scores.pronunciation === 'number' && scores.pronunciation >= 0 && scores.pronunciation <= 10
    );
    if (!validScores || !validPronunciation) return null;
    return candidate as SpeakingEvaluation;
  }

  private parseEvaluation(report: string): SpeakingEvaluation | null {
    const clean = report
      .replace(/\\([*_])/g, '$1')
      .replace(/\*{1,2}/g, '')
      .replace(/^\s*[-•]\s*/gm, '')
      .trim();
    const score = (label: RegExp) => {
      const matches = Array.from(clean.matchAll(new RegExp(`${label.source}\\s*:\\s*(\\d+(?:[.,]\\d+)?)`, 'gi')));
      const value = matches[matches.length - 1]?.[1]?.replace(',', '.');
      return value === undefined ? null : Number(value);
    };
    const fluency = score(/flu[eê]ncia/i);
    const grammar = score(/gram[aá]tica/i);
    const vocabulary = score(/vocabul[aá]rio/i);
    const comprehension = score(/compreens[aã]o/i);
    if ([fluency, grammar, vocabulary, comprehension].some((value) => value === null || value < 0 || value > 10)) {
      return null;
    }

    const cefrMatch = clean.match(/n[ií]vel\s+CEFR[^:]*:\s*([ABC][12])/i);
    const cefrLevel = cefrMatch?.[1]?.toUpperCase() as SpeakingEvaluation['cefrLevel'] | undefined;
    const prioritiesStart = clean.search(/prioridades?/i);
    const notesStart = clean.search(/notas\s*\(\s*0\s*a\s*10\s*\)/i);
    const prioritiesText = prioritiesStart >= 0
      ? clean.slice(prioritiesStart, notesStart > prioritiesStart ? notesStart : undefined)
      : '';
    const priorities = Array.from(prioritiesText.matchAll(/^\s*\d+[.)]\s*(.+)$/gm))
      .map((match) => match[1].trim())
      .filter(Boolean)
      .slice(0, 3);

    return {
      cefrLevel: cefrLevel && ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(cefrLevel) ? cefrLevel : null,
      summary: clean.slice(0, 1500),
      priorities,
      scores: {
        fluency: fluency!,
        pronunciation: null,
        grammar: grammar!,
        vocabulary: vocabulary!,
        comprehension: comprehension!,
      },
    };
  }
}
