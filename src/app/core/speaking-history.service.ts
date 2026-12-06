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

@Injectable({ providedIn: 'root' })
export class SpeakingHistoryService {
  private async clientAndUser() {
    const client = getSupabaseClient();
    if (!client) throw new Error('A configuração do Supabase não está disponível.');
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) throw new Error('Entre na sua conta para acessar seu histórico.');
    return { client, userId: data.user.id };
  }

  async createSession(): Promise<{ id: string; startedAt: number }> {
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
      topic: 'Avaliação e conversação em inglês',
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
    const { error } = await client.from('speaking_session_messages').insert({
      session_id: sessionId,
      user_id: userId,
      sequence_number: sequenceNumber,
      role,
      content: content.slice(0, 6000),
    });
    if (error) {
      if (isMissingTable(error)) throw new Error('A tabela de mensagens do histórico ainda não existe. Execute supabase/speaking-history.sql no SQL Editor do Supabase.');
      throw new Error(error.message || 'Não foi possível salvar uma mensagem no histórico.');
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
    const sessions = (data ?? []) as Omit<SpeakingHistoryEntry, 'messages'>[];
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
    return sessions.map((session) => ({ ...session, messages: messagesBySession.get(session.id) ?? [] }));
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
    return (data ?? []).map((row) => row.evaluation as SpeakingEvaluation).reverse();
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
