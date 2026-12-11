import { Injectable } from '@angular/core';

import { getSupabaseClient } from './supabase';

export interface SpeakingEvaluation {
  cefrLevel: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2' | null;
  summary: string;
  priorities: string[];
  scores: {
    fluency: number;
    pronunciation: number | null;
    grammar: number;
    vocabulary: number;
    comprehension: number;
  };
}

export interface SpeakingMessage {
  id: string;
  session_id: string;
  sequence_number: number;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}

export interface SpeakingHistoryEntry {
  id: string;
  session_date: string;
  started_at: string;
  finished_at: string | null;
  kind: 'group' | 'individual' | 'ai';
  minutes: number | null;
  topic: string | null;
  cefr_level: SpeakingEvaluation['cefrLevel'];
  summary: string | null;
  evaluation: SpeakingEvaluation | null;
  messages: SpeakingMessage[];
}

function isMissingTable(error: { code?: string; message?: string }) {
  return ['PGRST204', 'PGRST205', '42P01', '42703'].includes(error.code ?? '');
}

function isRlsViolation(error: { code?: string; message?: string }) {
  return error.code === '42501' || error.message?.toLowerCase().includes('row-level security policy');
}

function isValidEvaluation(value: unknown): value is SpeakingEvaluation {
  if (!value || typeof value !== 'object') return false;
  const evaluation = value as Partial<SpeakingEvaluation>;
  const scores = evaluation.scores;
  return typeof evaluation.summary === 'string' &&
    Array.isArray(evaluation.priorities) &&
    !!scores &&
    ['fluency', 'grammar', 'vocabulary', 'comprehension'].every((key) => {
      const score = scores[key as keyof typeof scores];
      return typeof score === 'number' && Number.isFinite(score);
    }) &&
    (scores.pronunciation === null || typeof scores.pronunciation === 'number');
}

function normalizeCefrLevel(value: unknown): SpeakingEvaluation['cefrLevel'] {
  if (typeof value !== 'string') return null;
  const level = value.trim().toUpperCase();
  return ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(level)
    ? level as SpeakingEvaluation['cefrLevel']
    : null;
}

function inferCefrLevel(summary: string): SpeakingEvaluation['cefrLevel'] {
  const match = summary.match(/(?:estimated\s+)?cefr(?:\s+level)?(?:\s*\([^)]*\))?\s*[:=\-]?\s*([ABC][12])\b|n[ií]vel(?:\s+cefr)?\s*[:=\-]?\s*([ABC][12])\b/i);
  return normalizeCefrLevel(match?.[1] ?? match?.[2]);
}

@Injectable({ providedIn: 'root' })
export class SpeakingHistoryService {
  private async clientAndUser() {
    const client = getSupabaseClient();
    if (!client) throw new Error('A configuração do Supabase não está disponível.');
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) throw new Error('Entre na sua conta para acessar seu histórico.');
    return { client, userId: data.user.id };
  }

  async createSession(topic = 'Speaking practice'): Promise<{ id: string; startedAt: number }> {
    const { client, userId } = await this.clientAndUser();
    const startedAt = new Date();
    const sessionDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(startedAt);
    const { data, error } = await client.from('speaking_sessions').insert({
      user_id: userId,
      session_date: sessionDate,
      kind: 'ai',
      source: 'tutor',
      topic: topic.slice(0, 120),
      started_at: startedAt.toISOString(),
    }).select('id').single();
    if (error) {
      if (isMissingTable(error)) throw new Error('A tabela do histórico ainda não foi criada. Execute supabase/speaking-history.sql no SQL Editor do Supabase.');
      throw new Error(error.message || 'Não foi possível salvar a sessão no histórico.');
    }
    return { id: data.id as string, startedAt: startedAt.getTime() };
  }

  async saveMessage(sessionId: string, sequenceNumber: number, role: SpeakingMessage['role'], content: string) {
    const { client, userId } = await this.clientAndUser();
    const { error } = await client.from('speaking_session_messages').upsert({
      session_id: sessionId,
      user_id: userId,
      sequence_number: sequenceNumber,
      role,
      content: content.slice(0, 6000),
    }, { onConflict: 'session_id,sequence_number' });
    if (error) {
      if (isMissingTable(error)) throw new Error('A tabela de mensagens do histórico ainda não existe. Execute supabase/speaking-history.sql no SQL Editor do Supabase.');
      if (isRlsViolation(error)) throw new Error('O Supabase bloqueou esta mensagem pela política de segurança. Execute supabase/speaking-history-rls-fix.sql no SQL Editor do Supabase e tente novamente.');
      throw new Error(error.message || 'Não foi possível salvar uma mensagem no histórico.');
    }
  }

  async replaceMessage(sessionId: string, sequenceNumber: number, content: string) {
    const { client, userId } = await this.clientAndUser();
    const { error } = await client.from('speaking_session_messages').update({ content: content.slice(0, 6000) })
      .eq('session_id', sessionId)
      .eq('user_id', userId)
      .eq('sequence_number', sequenceNumber);
    if (error) throw new Error(error.message || 'NÃ£o foi possÃ­vel atualizar a mensagem do relatÃ³rio.');
  }

  async recordTechnicalEvent(
    sessionId: string | null,
    eventType: string,
    durationMs: number,
    succeeded: boolean,
    failureCode: string | null = null,
  ) {
    try {
      const { client, userId } = await this.clientAndUser();
      await client.from('speaking_session_events').insert({
        user_id: userId,
        session_id: sessionId,
        event_type: eventType,
        duration_ms: Math.max(0, Math.min(120_000, Math.round(durationMs))),
        succeeded,
        failure_code: failureCode?.slice(0, 80) ?? null,
      });
    } catch {
      // Diagnostics are best-effort and never block the conversation.
    }
  }

  async finishSession(sessionId: string, startedAt: number, evaluation: SpeakingEvaluation) {
    const { client } = await this.clientAndUser();
    const finishedAt = new Date();
    const { error } = await client.from('speaking_sessions').update({
      finished_at: finishedAt.toISOString(),
      minutes: Math.max(1, Math.min(1440, Math.round((finishedAt.getTime() - startedAt) / 60_000))),
      cefr_level: evaluation.cefrLevel,
      summary: evaluation.summary,
      evaluation,
    }).eq('id', sessionId);
    if (error) throw new Error(error.message || 'A conversa foi salva, mas não foi possível salvar a avaliação.');
  }

  async listHistory(): Promise<SpeakingHistoryEntry[]> {
    const { client, userId } = await this.clientAndUser();
    const { data, error } = await client.from('speaking_sessions')
      .select('id,session_date,started_at,finished_at,kind,minutes,topic,cefr_level,summary,evaluation')
      .eq('user_id', userId)
      .eq('kind', 'ai')
      .eq('source', 'tutor')
      .order('started_at', { ascending: false });
    if (error) {
      if (isMissingTable(error)) throw new Error('O histórico ainda não está configurado. Execute supabase/speaking-history.sql no SQL Editor do Supabase.');
      throw new Error(error.message || 'Não foi possível carregar o histórico.');
    }
    // A session row is created before the tutor replies. If the request fails
    // (or the user leaves immediately), that row has no useful history and
    // otherwise appears as an empty card in the history screen.
    const sessions = ((data ?? []) as Omit<SpeakingHistoryEntry, 'messages'>[])
      .filter((session) => typeof session.id === 'string' && session.id.trim().length > 0)
      .map((session) => {
        const evaluation = isValidEvaluation(session.evaluation)
          ? {
              ...session.evaluation,
              cefrLevel: normalizeCefrLevel(session.evaluation.cefrLevel) ?? inferCefrLevel(session.evaluation.summary),
            }
          : null;
        return {
          ...session,
          topic: session.topic?.trim() || null,
          cefr_level: normalizeCefrLevel(session.cefr_level) ?? evaluation?.cefrLevel ?? null,
          evaluation,
        };
      });
    if (!sessions.length) return [];
    const { data: messageData, error: messageError } = await client.from('speaking_session_messages')
      .select('id,session_id,sequence_number,role,content,created_at')
      .in('session_id', sessions.map((session) => session.id))
      .order('sequence_number');
    if (messageError) {
      if (isMissingTable(messageError)) throw new Error('A tabela de mensagens do histórico ainda não existe. Execute supabase/speaking-history.sql no SQL Editor do Supabase.');
      throw new Error(messageError.message || 'Não foi possível carregar as mensagens.');
    }
    const messagesBySession = new Map<string, SpeakingMessage[]>();
    for (const message of (messageData ?? []) as SpeakingMessage[]) {
      if (!message.content.trim()) continue;
      const list = messagesBySession.get(message.session_id) ?? [];
      list.push(message);
      messagesBySession.set(message.session_id, list);
    }
    return sessions
      .map((session) => ({ ...session, messages: messagesBySession.get(session.id) ?? [] }))
      .filter((session) => session.messages.length > 0 || Boolean(session.evaluation));
  }

  async getSession(sessionId: string): Promise<SpeakingHistoryEntry | null> {
    const sessions = await this.listHistory();
    return sessions.find((session) => session.id === sessionId) ?? null;
  }

  async deleteSession(sessionId: string) {
    const { client, userId } = await this.clientAndUser();
    const { data, error } = await client.from('speaking_sessions')
      .delete()
      .eq('id', sessionId)
      .eq('user_id', userId)
      .select('id')
      .maybeSingle();
    if (error) throw new Error(error.message || 'Não foi possível excluir esta conversa.');
    if (!data) throw new Error('A conversa não foi encontrada ou você não tem acesso para excluí-la.');
  }

  async recentReports(limit = 5): Promise<SpeakingEvaluation[]> {
    const { client, userId } = await this.clientAndUser();
    const { data, error } = await client.from('speaking_sessions')
      .select('evaluation')
      .eq('user_id', userId)
      .eq('kind', 'ai')
      .eq('source', 'tutor')
      .not('finished_at', 'is', null)
      .not('evaluation', 'is', null)
      .order('started_at', { ascending: false })
      .limit(limit);
    if (error) {
      if (isMissingTable(error)) throw new Error('O histórico ainda não está configurado. Execute supabase/speaking-history.sql no SQL Editor do Supabase.');
      throw new Error(error.message || 'Não foi possível recuperar as avaliações anteriores.');
    }
    return (data ?? []).map((row) => {
      const evaluation = row.evaluation as SpeakingEvaluation;
      return {
        ...evaluation,
        cefrLevel: normalizeCefrLevel(evaluation.cefrLevel) ?? inferCefrLevel(evaluation.summary),
      };
    }).reverse();
  }

  async completedSessionCount(): Promise<number> {
    const { client, userId } = await this.clientAndUser();
    const { count, error } = await client.from('speaking_sessions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('kind', 'ai')
      .eq('source', 'tutor')
      .not('finished_at', 'is', null);
    if (error) {
      if (isMissingTable(error)) throw new Error('O histórico ainda não está configurado. Execute supabase/speaking-history.sql no SQL Editor do Supabase.');
      throw new Error(error.message || 'Não foi possível contar as sessões anteriores.');
    }
    return count ?? 0;
  }

}
