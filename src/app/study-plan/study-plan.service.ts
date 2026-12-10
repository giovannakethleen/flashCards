import { Injectable } from '@angular/core';

import { AuthService } from '../core/auth.service';
import { getSupabaseClient } from '../core/supabase';

export type StudyActivityType =
  'study_lesson' | 'flashcard_review' | 'watch_video' | 'write_english' | 'conversation_class' | 'ef_review';

export type StudyActivityStatus = 'planned' | 'completed' | 'postponed' | 'skipped' | 'unrecorded';

export interface StudyActivity {
  id: string;
  title: string;
  activity_type: StudyActivityType;
  starts_on: string;
  start_time: string | null;
  duration_minutes: number | null;
  actual_duration_minutes: number | null;
  lesson_reference: string | null;
  plan_name: string | null;
  course_lesson_id?: string | null;
  completion_note?: string | null;
  status: StudyActivityStatus;
}

export type StudyActivityInput = Omit<StudyActivity, 'id'>;

export interface ScheduledReview {
  id: string;
  english_text: string;
  next_review_at: string;
}

export interface StudyNote {
  id: string;
  title: string;
  content: string;
  updated_at: string;
  tags: string[];
  linked_date: string | null;
  course_lesson_id: string | null;
}

export interface ActivityTimerState {
  activityId: string;
  startedAt: number;
}

@Injectable({ providedIn: 'root' })
export class StudyPlanService {
  private readonly activityTimerStorageKey = 'study-activity-timer-v1';
  constructor(private readonly auth: AuthService) {}

  private getClient() {
    const client = getSupabaseClient();
    if (!client) {
      throw new Error(
        'Configure SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY no arquivo .env ou no ambiente de build.',
      );
    }

    return client;
  }

  private getCurrentUser() {
    const user = this.auth.currentUser();
    if (!user) {
      throw new Error('Você precisa estar autenticado para acessar seu plano de estudos.');
    }

    return user;
  }

  private noteErrorMessage(
    error: { code?: string; message?: string },
    fallback: string,
  ) {
    if (
      ['PGRST204', '42703'].includes(error.code ?? '') &&
      /linked_date|course_lesson_id/i.test(error.message ?? '')
    ) {
      return 'Atualize o banco executando course-progress.sql e depois study-notes.sql no SQL Editor do Supabase.';
    }
    return error.message || fallback;
  }

  async listActivities(startDate: string, endDate: string): Promise<StudyActivity[]> {
    const client = this.getClient();
    const user = this.getCurrentUser();
    const { data, error } = await client
      .from('study_plan_activities')
      .select(
        'id, title, activity_type, starts_on, start_time, duration_minutes, actual_duration_minutes, lesson_reference, plan_name, status, course_lesson_id, completion_note',
      )
      .eq('user_id', user.id)
      .gte('starts_on', startDate)
      .lte('starts_on', endDate)
      .order('starts_on')
      .order('start_time', { nullsFirst: true });

    if (error) {
      throw new Error(error.message || 'Não foi possível carregar as atividades do plano.');
    }

    return (data ?? []) as StudyActivity[];
  }

  async listActivityTitles(): Promise<string[]> {
    const client = this.getClient();
    const user = this.getCurrentUser();
    const { data, error } = await client
      .from('study_plan_activities')
      .select('title')
      .eq('user_id', user.id)
      .order('title');

    if (error) {
      throw new Error(error.message || 'Não foi possível carregar as sugestões de atividades.');
    }

    return [...new Set((data ?? []).map((row) => row.title).filter((title): title is string => !!title?.trim()))];
  }

  async listScheduledReviews(startDate: Date, endDateExclusive: Date): Promise<ScheduledReview[]> {
    const client = this.getClient();
    const user = this.getCurrentUser();
    const { data, error } = await client
      .from('flashcards')
      .select('id, english_text, next_review_at')
      .eq('user_id', user.id)
      .gte('next_review_at', startDate.toISOString())
      .lt('next_review_at', endDateExclusive.toISOString())
      .order('next_review_at');

    if (error) {
      throw new Error(error.message || 'Não foi possível carregar as revisões previstas.');
    }

    return (data ?? []) as ScheduledReview[];
  }

  async getDayNote(date: string): Promise<string> {
    const client = this.getClient();
    const user = this.getCurrentUser();
    const { data, error } = await client
      .from('study_day_notes')
      .select('content')
      .eq('user_id', user.id)
      .eq('note_date', date)
      .maybeSingle();

    if (error) {
      throw new Error(error.message || 'Não foi possível carregar a anotação do dia.');
    }

    return data?.content ?? '';
  }

  async saveDayNote(date: string, content: string): Promise<void> {
    const client = this.getClient();
    const user = this.getCurrentUser();
    const { error } = await client.from('study_day_notes').upsert(
      {
        user_id: user.id,
        note_date: date,
        content,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,note_date' },
    );

    if (error) {
      throw new Error(error.message || 'Não foi possível salvar a anotação do dia.');
    }
  }

  async listNotes(): Promise<StudyNote[]> {
    const client = this.getClient();
    const user = this.getCurrentUser();
    const { data, error } = await client
      .from('study_notes')
      .select('id, title, content, updated_at, tags, linked_date, course_lesson_id')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false });

    if (error) {
      throw new Error(this.noteErrorMessage(error, 'Não foi possível carregar suas notas.'));
    }

    return (data ?? []) as StudyNote[];
  }

  async createNote(
    title: string,
    content = '',
    linkedDate: string | null = null,
    courseLessonId: string | null = null,
  ): Promise<StudyNote> {
    const client = this.getClient();
    const user = this.getCurrentUser();
    const { data, error } = await client
      .from('study_notes')
      .insert({
        user_id: user.id,
        title: title.trim(),
        content,
        tags: [],
        linked_date: linkedDate,
        course_lesson_id: courseLessonId,
      })
      .select('id, title, content, updated_at, tags, linked_date, course_lesson_id')
      .single();

    if (error || !data) {
      throw new Error(
        error
          ? this.noteErrorMessage(error, 'Não foi possível criar a nota.')
          : 'Não foi possível criar a nota.',
      );
    }

    return data as StudyNote;
  }

  async updateNote(
    noteId: string,
    title: string,
    content: string,
    tags: string[],
    linkedDate: string | null,
    courseLessonId: string | null,
  ): Promise<void> {
    const client = this.getClient();
    const user = this.getCurrentUser();
    const { error } = await client
      .from('study_notes')
      .update({
        title: title.trim(),
        content,
        tags,
        linked_date: linkedDate || null,
        course_lesson_id: courseLessonId || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', noteId)
      .eq('user_id', user.id);

    if (error) {
      throw new Error(this.noteErrorMessage(error, 'Não foi possível salvar a nota.'));
    }
  }

  async deleteNote(noteId: string): Promise<void> {
    const client = this.getClient();
    const user = this.getCurrentUser();
    const { error } = await client
      .from('study_notes')
      .delete()
      .eq('id', noteId)
      .eq('user_id', user.id);

    if (error) {
      throw new Error(error.message || 'Não foi possível excluir a nota.');
    }
  }

  async saveActivity(input: StudyActivityInput, activityId?: string): Promise<void> {
    const client = this.getClient();
    const user = this.getCurrentUser();
    const payload = { ...input, user_id: user.id, updated_at: new Date().toISOString() };

    const query = activityId
      ? client
          .from('study_plan_activities')
          .update(payload)
          .eq('id', activityId)
          .eq('user_id', user.id)
      : client.from('study_plan_activities').insert(payload);
    const { error } = await query;

    if (error) {
      throw new Error(error.message || 'Não foi possível salvar a atividade.');
    }
    if (activityId && input.status === 'completed') {
      await this.syncCompletedActivity(input, activityId);
    }
  }

  async createActivity(input: StudyActivityInput): Promise<string> {
    const client = this.getClient();
    const user = this.getCurrentUser();
    const { data, error } = await client
      .from('study_plan_activities')
      .insert({ ...input, user_id: user.id, updated_at: new Date().toISOString() })
      .select('id')
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'Não foi possível salvar a atividade.');
    }
    return data.id;
  }

  async syncCompletedActivity(input: StudyActivityInput, activityId: string): Promise<void> {
    const client = this.getClient();
    const user = this.getCurrentUser();
    const minutes = input.actual_duration_minutes;
    if (minutes !== null && (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440)) {
      throw new Error('Informe um tempo real entre 1 e 1440 minutos.');
    }

    if (minutes === null) {
      const { error } = await client
        .from('study_time_logs')
        .delete()
        .eq('user_id', user.id)
        .eq('study_plan_activity_id', activityId);
      if (error) throw this.progressSyncError(error);
    } else {
      const category: Record<StudyActivityType, string> = {
        study_lesson: 'lesson',
        flashcard_review: 'flashcards',
        watch_video: 'listening',
        write_english: 'writing',
        conversation_class: 'class',
        ef_review: 'lesson',
      };
      const payload = {
        user_id: user.id,
        log_date: input.starts_on,
        category: category[input.activity_type],
        minutes,
        note: input.completion_note?.trim() || input.title,
        study_plan_activity_id: activityId,
      };
      const { data: existing, error: lookupError } = await client
        .from('study_time_logs')
        .select('id')
        .eq('user_id', user.id)
        .eq('study_plan_activity_id', activityId)
        .maybeSingle();
      if (lookupError) throw this.progressSyncError(lookupError);

      const result = existing
        ? await client
            .from('study_time_logs')
            .update(payload)
            .eq('id', existing.id)
            .eq('user_id', user.id)
        : await client.from('study_time_logs').insert(payload);
      if (result.error) throw this.progressSyncError(result.error);
    }

    if (input.activity_type === 'conversation_class') {
      if (minutes === null) {
        const { error } = await client
          .from('speaking_sessions')
          .delete()
          .eq('user_id', user.id)
          .eq('study_plan_activity_id', activityId);
        if (error) throw this.progressSyncError(error);
      } else {
        const { error } = await client.from('speaking_sessions').upsert(
          {
            user_id: user.id,
            study_plan_activity_id: activityId,
            session_date: input.starts_on,
            kind: 'individual',
            minutes,
            notes: input.title,
          },
          { onConflict: 'study_plan_activity_id' },
        );
        if (error) throw this.progressSyncError(error);
      }
    }
  }

  private progressSyncError(error: { code?: string; message?: string }) {
    if (
      error.code === '42P10' ||
      (['PGRST204', '42703'].includes(error.code ?? '') &&
        /study_plan_activity_id/i.test(error.message ?? ''))
    ) {
      return new Error('Execute supabase/study-plan-quick-log.sql no SQL Editor do Supabase para sincronizar tempo e conversações.');
    }
    return new Error(error.message || 'Não foi possível atualizar o tempo no progresso.');
  }

  async saveActivities(inputs: StudyActivityInput[]): Promise<void> {
    if (!inputs.length) return;
    const client = this.getClient();
    const user = this.getCurrentUser();
    const { error } = await client.from('study_plan_activities').insert(
      inputs.map((input) => ({
        ...input,
        user_id: user.id,
        updated_at: new Date().toISOString(),
      })),
    );

    if (error) {
      throw new Error(error.message || 'Não foi possível salvar as atividades da semana.');
    }
  }

  async replaceFutureWeeklyTemplate(
    startDate: string,
    endDate: string,
    activities: StudyActivityInput[],
  ): Promise<number> {
    const { data, error } = await this.getClient().rpc('replace_future_weekly_template', {
      p_start_date: startDate,
      p_end_date: endDate,
      p_activities: activities,
    });
    if (error) {
      if (error.code === 'PGRST202' || error.code === '42883') {
        throw new Error('Atualize o banco executando supabase/study-plan-weekly-template.sql no SQL Editor.');
      }
      throw new Error(error.message || 'Não foi possível substituir a rotina futura.');
    }
    return Number(data) || 0;
  }

  async countFutureWeeklyTemplate(startDate: string): Promise<{ pending: number; completed: number }> {
    const client = this.getClient();
    const user = this.getCurrentUser();
    const [pending, completed] = await Promise.all([
      client
        .from('study_plan_activities')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('plan_name', 'Rotina semanal')
        .gte('starts_on', startDate)
        .neq('status', 'completed'),
      client
        .from('study_plan_activities')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('plan_name', 'Rotina semanal')
        .gte('starts_on', startDate)
        .eq('status', 'completed'),
    ]);
    if (pending.error) throw new Error(pending.error.message || 'Não foi possível contar a rotina futura.');
    if (completed.error) throw new Error(completed.error.message || 'Não foi possível contar as atividades concluídas.');
    return { pending: pending.count ?? 0, completed: completed.count ?? 0 };
  }

  async createMonthlyPlan(
    planName: string,
    startDate: string,
    endDate: string,
    activities: StudyActivityInput[],
  ): Promise<boolean> {
    const client = this.getClient();
    const user = this.getCurrentUser();
    const { data: existing, error: existingError } = await client
      .from('study_plan_activities')
      .select('id')
      .eq('user_id', user.id)
      .eq('plan_name', planName)
      .gte('starts_on', startDate)
      .lte('starts_on', endDate)
      .limit(1);

    if (existingError) {
      throw new Error(existingError.message || 'Não foi possível verificar o plano existente.');
    }
    if (existing?.length) {
      return false;
    }

    const { error } = await client.from('study_plan_activities').insert(
      activities.map((activity) => ({
        ...activity,
        user_id: user.id,
        updated_at: new Date().toISOString(),
      })),
    );
    if (error) {
      throw new Error(error.message || 'Não foi possível criar o plano mensal.');
    }

    return true;
  }

  async deleteMonthlyPlan(planName: string, startDate: string, endDate: string): Promise<number> {
    const client = this.getClient();
    const user = this.getCurrentUser();
    const { count, error } = await client
      .from('study_plan_activities')
      .delete({ count: 'exact' })
      .eq('user_id', user.id)
      .eq('plan_name', planName)
      .gte('starts_on', startDate)
      .lte('starts_on', endDate);

    if (error) {
      throw new Error(error.message || 'Não foi possível excluir o plano mensal.');
    }

    return count ?? 0;
  }

  async updateStatus(activityId: string, status: StudyActivityStatus): Promise<void> {
    const client = this.getClient();
    const user = this.getCurrentUser();
    const { error } = await client
      .from('study_plan_activities')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', activityId)
      .eq('user_id', user.id);

    if (error) {
      throw new Error(error.message || 'Não foi possível atualizar o status da atividade.');
    }
    if (status === 'skipped' || status === 'postponed') this.clearActivityTimer(activityId);
  }

  async completeActivity(activityId: string, actualMinutes: number | null, note = ''): Promise<void> {
    if (actualMinutes !== null && (!Number.isInteger(actualMinutes) || actualMinutes < 1 || actualMinutes > 1440)) {
      throw new Error('Informe um tempo real entre 1 e 1440 minutos.');
    }
    if (note.length > 5000) throw new Error('A observação deve ter no máximo 5.000 caracteres.');
    const { error } = await this.getClient().rpc('complete_study_plan_activity', {
      p_activity_id: activityId,
      p_actual_minutes: actualMinutes,
      p_note: note.trim() || null,
    });
    if (error) {
      if (error.code === 'PGRST202' || error.code === '42883') {
        throw new Error('Execute novamente supabase/study-plan-course-completion.sql para habilitar o registro rápido.');
      }
      throw new Error(error.message || 'Não foi possível concluir a atividade.');
    }
    this.clearActivityTimer(activityId);
  }

  async setLessonActivityStatus(activity: StudyActivity, status: StudyActivityStatus): Promise<void> {
    if (status === 'completed') {
      if (activity.activity_type === 'study_lesson' && !activity.course_lesson_id) {
        throw new Error('Vincule esta atividade a uma lição do curso antes de concluí-la.');
      }
      await this.completeActivity(
        activity.id,
        activity.actual_duration_minutes,
        activity.completion_note ?? '',
      );
      return;
    }
    if (!activity.course_lesson_id) {
      await this.updateStatus(activity.id, status);
      return;
    }
    if (activity.status === 'completed') {
      const { error } = await this.getClient().rpc('uncomplete_lesson', { p_lesson_id: activity.course_lesson_id });
      if (error) throw new Error(error.message);
    }
    await this.updateStatus(activity.id, status);
  }

  readActivityTimer(): ActivityTimerState | null {
    const value = localStorage.getItem(this.activityTimerStorageKey);
    if (!value) return null;
    try {
      const state = JSON.parse(value) as ActivityTimerState;
      return state.activityId && Number.isFinite(state.startedAt) ? state : null;
    } catch {
      return null;
    }
  }

  startActivityTimer(activityId: string): void {
    const current = this.readActivityTimer();
    if (current && current.activityId !== activityId) {
      throw new Error('Já existe outra atividade cronometrada. Registre-a antes de iniciar uma nova.');
    }
    if (!current) {
      localStorage.setItem(
        this.activityTimerStorageKey,
        JSON.stringify({ activityId, startedAt: Date.now() }),
      );
    }
  }

  clearActivityTimer(activityId?: string): void {
    const current = this.readActivityTimer();
    if (activityId && current?.activityId !== activityId) return;
    localStorage.removeItem(this.activityTimerStorageKey);
  }

  async deleteActivity(activityId: string, activityType: StudyActivityType): Promise<void> {
    const client = this.getClient();
    const user = this.getCurrentUser();
    if (activityType === 'conversation_class') {
      const { error: sessionError } = await client
        .from('speaking_sessions')
        .delete()
        .eq('study_plan_activity_id', activityId)
        .eq('user_id', user.id);
      if (sessionError) throw this.progressSyncError(sessionError);
    }

    const { error: logError } = await client
      .from('study_time_logs')
      .delete()
      .eq('study_plan_activity_id', activityId)
      .eq('user_id', user.id);
    if (logError) throw this.progressSyncError(logError);

    const { error } = await client
      .from('study_plan_activities')
      .delete()
      .eq('id', activityId)
      .eq('user_id', user.id);

    if (error) {
      throw new Error(error.message || 'Não foi possível excluir a atividade.');
    }
    this.clearActivityTimer(activityId);
  }
}
