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
      ? `${this.boundedHistory(messages)}\n\nEncerre esta sessão e apresente agora o relatório de desempenho solicitado.`
      : this.boundedHistory(messages);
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

  async evaluate(messages: TutorMessage[], sessionGoal = ''): Promise<SpeakingEvaluation> {
    const parsedExisting = [...messages].reverse()
      .filter((message) => message.role === 'assistant')
      .map((message) => this.parseEvaluation(message.text))
      .find((evaluation): evaluation is SpeakingEvaluation => evaluation !== null);
    if (parsedExisting) return parsedExisting;

    const client = getSupabaseClient();
    if (!client) throw new Error('A configuração do Supabase não está disponível.');
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError || !sessionData.session) throw new Error('Sua sessão expirou. Entre novamente para continuar.');
    const { data, error } = await client.functions.invoke('generate-flashcards', {
      body: {
        action: 'evaluate',
        summary: `${this.boundedHistory(messages)}\n\nAvalie somente esta conversa escrita. Use exemplos curtos e literais das respostas da estudante para justificar as notas. Trate fluência como organização textual e compreensão como adequação da resposta à pergunta, ambas estimativas limitadas pela transcrição. Não afirme que avaliou fala, pronúncia, ritmo ou pausas. ${sessionGoal ? `Considere também esta meta escolhida para a sessão: ${sessionGoal}. Diga brevemente se houve oportunidade de praticá-la e cite uma evidência concreta quando possível.` : ''} Sugira até três prioridades práticas para a próxima sessão, incluindo uma próxima ação pequena e prática.`,
      },
    });
    if (error) {
      if (error instanceof Error && 'context' in error && error.context instanceof Response) {
        if (error.context.status === 401) throw new Error('Sua sessão expirou. Entre novamente para continuar.');
        if (error.context.status === 429) throw new Error('O limite gratuito da IA foi atingido. Tente novamente mais tarde.');
        if (error.context.status === 503) throw new Error('O professor com IA não está configurado no Supabase.');
        if (error.context.status === 400) {
          let legacyResult: TutorReply;
          try {
            legacyResult = await this.respond(messages, true);
          } catch {
            throw new Error('A função generate-flashcards publicada no Supabase não está atualizada para gerar o relatório final. Publique a versão atual da função e tente novamente.');
          }
          if (legacyResult.evaluation) return legacyResult.evaluation;
          throw new Error('A função generate-flashcards publicada no Supabase não retornou uma avaliação válida. Publique a versão atual da função e tente novamente.');
        }
        if (error.context.status === 502) throw new Error('O serviço de IA está temporariamente indisponível. Tente novamente.');
      }
      throw new Error('Não foi possível gerar a avaliação agora. Tente novamente.');
    }
    const evaluation = this.readEvaluation(data?.evaluation);
    if (!evaluation) throw new Error('A avaliação retornou dados incompletos. Tente novamente.');
    return evaluation;
  }

  private boundedHistory(messages: TutorMessage[]) {
    const bounded = messages.slice(-16).map((message) => ({
      role: message.role,
      text: message.text.length > 900 ? message.text.slice(-900) : message.text,
    }));
    while (bounded.length > 1 && JSON.stringify(bounded).length > 4300) bounded.shift();
    return JSON.stringify(bounded);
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

  parseEvaluation(report: string): SpeakingEvaluation | null {
    const clean = report
      .replace(/\\([*_])/g, '$1')
      .replace(/\*{1,2}/g, '')
      .replace(/^\s*[-•]\s*/gm, '')
      .trim();
    try {
      const parsed = JSON.parse(clean.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()) as Record<string, unknown>;
      const nested = (parsed['evaluation'] && typeof parsed['evaluation'] === 'object' ? parsed['evaluation'] : parsed) as Record<string, unknown>;
      const rawScores = nested['scores'] ?? nested['notas'] ?? parsed['notas'];
      if (rawScores && typeof rawScores === 'object') {
        const scores = rawScores as Record<string, unknown>;
        const readScore = (...keys: string[]) => {
          for (const key of keys) {
            const raw = scores[key];
            const value = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw.replace(',', '.')) : NaN;
            if (Number.isFinite(value) && value >= 0 && value <= 10) return value;
          }
          return null;
        };
        const fluency = readScore('fluency', 'fluencia', 'fluência');
        const grammar = readScore('grammar', 'gramatica', 'gramática');
        const vocabulary = readScore('vocabulary', 'vocabulario', 'vocabulário');
        const comprehension = readScore('comprehension', 'compreensao', 'compreensão');
        if (fluency !== null && grammar !== null && vocabulary !== null && comprehension !== null) {
          const diagnosis = nested['summary'] ?? nested['diagnosis'] ?? nested['diagnostico'] ?? nested['diagnóstico'] ?? parsed['diagnosis'] ?? parsed['diagnostico'] ?? parsed['diagnóstico'];
          const details = nested['relatorio'] ?? nested['relatório'] ?? parsed['relatorio'] ?? parsed['relatório'];
          const detailText = details && typeof details === 'object'
            ? Object.entries(details as Record<string, unknown>).map(([key, value]) => `${key}: ${String(value)}`).join('\n')
            : typeof details === 'string' ? details : '';
          const summary = [typeof diagnosis === 'string' ? diagnosis : '', detailText].filter(Boolean).join('\n\n').slice(0, 1500) || clean.slice(0, 1500);
          const rawPriorities = nested['priorities'] ?? nested['prioridades'] ?? parsed['priorities'] ?? parsed['prioridades'];
          const priorities = Array.isArray(rawPriorities) ? rawPriorities.filter((item): item is string => typeof item === 'string').slice(0, 3) : [];
          const cefrMatch = summary.match(/(?:nível\s*(?:CEFR)?\s*[:=]?\s*|\b)([ABC][12])\b/i);
          const level = cefrMatch?.[1]?.toUpperCase();
          return {
            cefrLevel: level && ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(level) ? level as SpeakingEvaluation['cefrLevel'] : null,
            summary,
            priorities,
            scores: { fluency, pronunciation: readScore('pronunciation', 'pronuncia', 'pronúncia'), grammar, vocabulary, comprehension },
          };
        }
      }
    } catch { /* Fall back to parsing a readable text report. */ }
    const score = (label: RegExp) => {
      const matches = Array.from(clean.matchAll(new RegExp(`${label.source}\\s*:\\s*(\\d+(?:[.,]\\d+)?)`, 'gi')));
      const value = matches[matches.length - 1]?.[1]?.replace(',', '.');
      return value === undefined ? null : Number(value);
    };
    const fluency = score(/flu[eê]ncia|fluency/i);
    const grammar = score(/gram[aá]tica|grammar/i);
    const vocabulary = score(/vocabul[aá]rio|vocabulary/i);
    const comprehension = score(/compreens[aã]o|comprehension/i);
    if ([fluency, grammar, vocabulary, comprehension].some((value) => value === null || value < 0 || value > 10)) {
      return null;
    }

    const cefrMatch = clean.match(/(?:estimated\s+)?CEFR(?:\s+level)?(?:\s*\([^)]*\))?\s*[:=\-]?\s*([ABC][12])|n[ií]vel(?:\s+CEFR)?\s*[:=\-]?\s*([ABC][12])/i);
    const cefrLevel = (cefrMatch?.[1] ?? cefrMatch?.[2])?.toUpperCase() as SpeakingEvaluation['cefrLevel'] | undefined;
    const prioritiesStart = clean.search(/prioridades?|priorities/i);
    const notesStart = clean.search(/(?:notas\s*\(\s*0\s*a\s*10\s*\)|scores\s*\(\s*0\s*(?:a|-|to)\s*10\s*\))/i);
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
