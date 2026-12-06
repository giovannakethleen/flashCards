import { Injectable } from '@angular/core';
import { AuthService } from '../core/auth.service';
import { getSupabaseClient } from '../core/supabase';

export interface CourseLesson { id: string; level: number; unit: number; lesson: number; kind: 'lesson'|'progress_test'; completed_at: string|null; }
export interface Goal {
  id: string;
  name: string;
  target_date: string;
  departure_date: string;
  departure_date_confirmed: boolean;
  daily_minutes_goal: number;
  weekly_minutes_goal: number;
  weekly_lesson_goal: number;
  weekly_conversation_goal: number;
}
export interface TimeLog { id: string; log_date: string; category: string; minutes: number; note: string|null; }
export interface SpeakingSession { id: string; session_date: string; kind: 'group'|'individual'|'ai'; minutes: number; notes: string|null; }
export interface StudyTimerState { startedAt: number; category: string; kind: 'group'|'individual'|'ai'; notes: string; }

export const COURSE_GOAL_NAME = 'Curso EF: níveis 2 a 6';
export const COURSE_GOAL_LESSON_COUNT = 120;

export interface CourseProgressSummary {
  completedLessons: number;
  currentLevel: number | null;
  hasLessonData: boolean;
  isComplete: boolean;
  nextLesson: CourseLesson | null;
}

export function summarizeCourseProgress(lessons: CourseLesson[]): CourseProgressSummary {
  const goalLessons = lessons.filter(
    (item) => item.kind === 'lesson' && item.level >= 2 && item.level <= 6,
  );
  const completedLessons = goalLessons.filter((item) => item.completed_at).length;
  const nextLesson = goalLessons.find((item) => !item.completed_at) ?? null;
  const isComplete = completedLessons >= COURSE_GOAL_LESSON_COUNT;

  return {
    completedLessons,
    currentLevel: nextLesson?.level ?? (isComplete ? 7 : null),
    hasLessonData: goalLessons.length > 0,
    isComplete,
    nextLesson,
  };
}

@Injectable({providedIn:'root'})
export class CourseProgressService {
  private readonly timerStorageKey = 'ef-study-timer-v1';
  constructor(private readonly auth: AuthService) {}
  private client() { const c=getSupabaseClient(); if(!c) throw new Error('Configure o Supabase para usar o acompanhamento do curso.'); return c; }
  private userId() { const u=this.auth.currentUser(); if(!u) throw new Error('Entre na sua conta para acessar seus dados.'); return u.id; }
  async load() {
    const c=this.client(), uid=this.userId();
    const [goal,lessons,logs,sessions]=await Promise.all([
      c.from('goals').select('id,name,target_date,departure_date,departure_date_confirmed,daily_minutes_goal,weekly_minutes_goal,weekly_lesson_goal,weekly_conversation_goal').eq('user_id',uid).eq('name',COURSE_GOAL_NAME).maybeSingle(),
      c.from('course_lessons').select('id,level,unit,lesson,kind,completed_at').eq('user_id',uid).order('level').order('unit').order('lesson'),
      c.from('study_time_logs').select('id,log_date,category,minutes,note').eq('user_id',uid).order('log_date'),
      c.from('speaking_sessions').select('id,session_date,kind,minutes,notes').eq('user_id',uid).not('minutes','is',null).order('session_date')
    ]);
    for(const r of [goal,lessons,logs,sessions]) if(r.error) {
      if(r.error.code==='PGRST205'||r.error.code==='42P01'||r.error.code==='42703'||r.error.code==='PGRST204') throw new Error(`O banco do acompanhamento precisa ser atualizado (${r.error.message}). Rode novamente supabase/course-progress.sql no SQL Editor.`);
      throw new Error(r.error.message || 'Não foi possível carregar seus dados do curso.');
    }
    return {goal:goal.data as Goal|null, lessons:(lessons.data??[]) as CourseLesson[], logs:(logs.data??[]) as TimeLog[], sessions:(sessions.data??[]) as SpeakingSession[]};
  }
  async loadGoal(): Promise<Goal | null> {
    const { data, error } = await this.client()
      .from('goals')
      .select('id,name,target_date,departure_date,departure_date_confirmed,daily_minutes_goal,weekly_minutes_goal,weekly_lesson_goal,weekly_conversation_goal')
      .eq('user_id', this.userId())
      .eq('name', COURSE_GOAL_NAME)
      .maybeSingle();
    if (error) {
      if (error.code === 'PGRST205' || error.code === '42P01' || error.code === '42703' || error.code === 'PGRST204') {
        throw new Error(`O banco do acompanhamento precisa ser atualizado (${error.message}). Rode novamente supabase/course-progress.sql no SQL Editor.`);
      }
      throw new Error(error.message || 'Não foi possível carregar as configurações de estudo.');
    }
    return data as Goal | null;
  }
  async listLessons(): Promise<CourseLesson[]> {
    const { data, error } = await this.client()
      .from('course_lessons')
      .select('id,level,unit,lesson,kind,completed_at')
      .eq('user_id', this.userId())
      .order('level')
      .order('unit')
      .order('lesson');
    if (error) {
      if (error.code === 'PGRST205' || error.code === '42P01' || error.code === '42703') {
        throw new Error('Atualize o acompanhamento executando supabase/course-progress.sql no SQL Editor.');
      }
      throw new Error(error.message || 'Não foi possível carregar as lições do curso.');
    }
    return (data ?? []) as CourseLesson[];
  }
  async toggleLesson(item:CourseLesson) {
    const { error } = await this.client().rpc(item.completed_at ? 'uncomplete_lesson' : 'complete_lesson', { p_lesson_id: item.id });
    if (error) throw new Error(error.message);
  }
  async saveStudySettings(
    goalId: string,
    settings: {
      departureDate: string;
      dailyMinutes: number;
      weeklyMinutes: number;
      weeklyLessons: number;
      weeklyConversations: number;
    },
  ) {
    if (settings.departureDate && !/^\d{4}-\d{2}-\d{2}$/.test(settings.departureDate)) {
      throw new Error('Informe uma data de viagem válida.');
    }
    if (!Number.isInteger(settings.dailyMinutes) || settings.dailyMinutes < 15 || settings.dailyMinutes > 1440) {
      throw new Error('A meta diária deve ficar entre 15 e 1.440 minutos.');
    }
    if (!Number.isInteger(settings.weeklyMinutes) || settings.weeklyMinutes < 60 || settings.weeklyMinutes > 1680) {
      throw new Error('A meta semanal deve ficar entre 1 e 28 horas.');
    }
    if (!Number.isInteger(settings.weeklyLessons) || settings.weeklyLessons < 0 || settings.weeklyLessons > 50) {
      throw new Error('A meta semanal de lições deve ficar entre 0 e 50.');
    }
    if (!Number.isInteger(settings.weeklyConversations) || settings.weeklyConversations < 0 || settings.weeklyConversations > 14) {
      throw new Error('A meta semanal de conversação deve ficar entre 0 e 14.');
    }
    const { error } = await this.client()
      .from('goals')
      .update({
        ...(settings.departureDate
          ? {
              target_date: settings.departureDate,
              departure_date: settings.departureDate,
              departure_date_confirmed: true,
            }
          : { departure_date_confirmed: false }),
        daily_minutes_goal: settings.dailyMinutes,
        weekly_minutes_goal: settings.weeklyMinutes,
        weekly_lesson_goal: settings.weeklyLessons,
        weekly_conversation_goal: settings.weeklyConversations,
      })
      .eq('id', goalId)
      .eq('user_id', this.userId());
    if (error) throw new Error(error.message || 'Não foi possível salvar as configurações de estudo.');
  }
  async logTime(category: string, minutes: number, note = '') {
    this.validateMinutes(minutes);
    const { error } = await this.client()
      .from('study_time_logs')
      .insert({
        user_id: this.userId(),
        log_date: this.today(),
        category,
        minutes,
        note: note || null,
      });
    if (error?.code === '23514' && category === 'minimum_day') {
      throw new Error('Execute novamente supabase/course-progress.sql para habilitar o registro do dia mínimo.');
    }
    if (error) throw new Error(error.message);
  }
  async logSpeaking(kind:string,minutes:number,notes='') { this.validateMinutes(minutes); const uid=this.userId(), date=this.today(); const {error}=await this.client().from('speaking_sessions').insert({user_id:uid,session_date:date,kind,minutes,notes:notes||null}); if(error) throw new Error(error.message);
    // Aula registrada aqui também compõe o total de tempo sem duplicar: dashboard ignora categoria class e usa a sessão.
  }
  readTimer(): StudyTimerState | null { try { const value=localStorage.getItem(this.timerStorageKey); return value ? JSON.parse(value) as StudyTimerState : null; } catch { return null; } }
  startTimer(state: Omit<StudyTimerState,'startedAt'>) { localStorage.setItem(this.timerStorageKey,JSON.stringify({...state,startedAt:Date.now()})); }
  stopTimer() { const state=this.readTimer(); localStorage.removeItem(this.timerStorageKey); if(!state) return null; return {...state,minutes:Math.max(1,Math.round((Date.now()-state.startedAt)/60000))}; }
  clearTimer() { localStorage.removeItem(this.timerStorageKey); }
  private validateMinutes(minutes:number) { if(!Number.isInteger(minutes)||minutes<1||minutes>1440) throw new Error('Informe um tempo entre 1 minuto e 24 horas.'); }
  today() { return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()); }
  dateOffset(offset:number) { const d=new Date(`${this.today()}T12:00:00`); d.setDate(d.getDate()+offset); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
  weekStart() { const d=new Date(`${this.today()}T12:00:00`); d.setDate(d.getDate()-((d.getDay()+6)%7)); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
}
