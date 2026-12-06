import { Injectable } from '@angular/core';

import { AuthService } from '../core/auth.service';
import { getSupabaseClient } from '../core/supabase';

export type WeeklyEvidenceKind = 'short_text' | 'travel_scenario';
export type TravelMissionKey = 'airport' | 'lodging' | 'restaurant' | 'directions';

export interface WeeklyLearningEvidence {
  id: string;
  week_start: string;
  evidence_kind: WeeklyEvidenceKind;
  content: string;
  updated_at: string;
}

export interface TravelMissionAttempt {
  id: string;
  mission_key: TravelMissionKey;
  response: string;
  created_at: string;
}

@Injectable({ providedIn: 'root' })
export class LearningEvidenceService {
  constructor(private readonly auth: AuthService) {}

  async getWeeklyEvidence(weekStart: string): Promise<WeeklyLearningEvidence | null> {
    const { data, error } = await this.client()
      .from('weekly_learning_evidence')
      .select('id,week_start,evidence_kind,content,updated_at')
      .eq('user_id', this.userId())
      .eq('week_start', weekStart)
      .maybeSingle();
    if (error) throw this.error(error, 'Não foi possível carregar a evidência semanal.');
    return data as WeeklyLearningEvidence | null;
  }

  async saveWeeklyEvidence(
    weekStart: string,
    kind: WeeklyEvidenceKind,
    content: string,
  ): Promise<WeeklyLearningEvidence> {
    const normalized = content.trim();
    if (!normalized || normalized.length > 5000) {
      throw new Error('A evidência deve ter entre 1 e 5.000 caracteres.');
    }
    const { data, error } = await this.client()
      .from('weekly_learning_evidence')
      .upsert(
        {
          user_id: this.userId(),
          week_start: weekStart,
          evidence_kind: kind,
          content: normalized,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,week_start' },
      )
      .select('id,week_start,evidence_kind,content,updated_at')
      .single();
    if (error || !data) {
      throw error
        ? this.error(error, 'Não foi possível salvar a evidência semanal.')
        : new Error('Não foi possível salvar a evidência semanal.');
    }
    return data as WeeklyLearningEvidence;
  }

  async listTravelAttempts(): Promise<TravelMissionAttempt[]> {
    const { data, error } = await this.client()
      .from('travel_mission_attempts')
      .select('id,mission_key,response,created_at')
      .eq('user_id', this.userId())
      .order('created_at', { ascending: false });
    if (error) throw this.error(error, 'Não foi possível carregar as respostas das missões.');
    return (data ?? []) as TravelMissionAttempt[];
  }

  async saveTravelAttempt(
    missionKey: TravelMissionKey,
    response: string,
  ): Promise<TravelMissionAttempt> {
    const normalized = response.trim();
    if (!normalized || normalized.length > 5000) {
      throw new Error('A resposta deve ter entre 1 e 5.000 caracteres.');
    }
    const { data, error } = await this.client()
      .from('travel_mission_attempts')
      .insert({
        user_id: this.userId(),
        mission_key: missionKey,
        response: normalized,
      })
      .select('id,mission_key,response,created_at')
      .single();
    if (error || !data) {
      throw error
        ? this.error(error, 'Não foi possível salvar a resposta da missão.')
        : new Error('Não foi possível salvar a resposta da missão.');
    }
    return data as TravelMissionAttempt;
  }

  private client() {
    const client = getSupabaseClient();
    if (!client) throw new Error('Configure o Supabase para salvar evidências de estudo.');
    return client;
  }

  private userId() {
    const user = this.auth.currentUser();
    if (!user) throw new Error('Entre na sua conta para salvar evidências.');
    return user.id;
  }

  private error(error: { code?: string; message?: string }, fallback: string) {
    if (['PGRST205', '42P01'].includes(error.code ?? '')) {
      return new Error('Execute supabase/study-evidence.sql no SQL Editor do Supabase para habilitar evidências.');
    }
    return new Error(error.message || fallback);
  }
}
