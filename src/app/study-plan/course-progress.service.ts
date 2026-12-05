import { Injectable } from '@angular/core';
import { AuthService } from '../core/auth.service';
import { getSupabaseClient } from '../core/supabase';

export interface CourseLesson { id: string; level: number; unit: number; lesson: number; kind: 'lesson'|'progress_test'; completed_at: string|null; }
export interface Goal { id: string; name: string; target_date: string; departure_date: string; }
export interface TimeLog { id: string; log_date: string; category: string; minutes: number; note: string|null; }
export interface SpeakingSession { id: string; session_date: string; kind: 'group'|'individual'|'ai'; minutes: number; notes: string|null; }
export interface StudyTimerState { startedAt: number; category: string; kind: 'group'|'individual'|'ai'; notes: string; }

@Injectable({providedIn:'root'})
export class CourseProgressService {
  private readonly timerStorageKey = 'ef-study-timer-v1';
  constructor(private readonly auth: AuthService) {}
  private client() { const c=getSupabaseClient(); if(!c) throw new Error('Configure o Supabase para usar o acompanhamento do curso.'); return c; }
  private userId() { const u=this.auth.currentUser(); if(!u) throw new Error('Entre na sua conta para acessar seus dados.'); return u.id; }
  async load() {
    const c=this.client(), uid=this.userId();
    const [goal,lessons,logs,sessions]=await Promise.all([
      c.from('goals').select('id,name,target_date,departure_date').eq('user_id',uid).maybeSingle(),
      c.from('course_lessons').select('id,level,unit,lesson,kind,completed_at').eq('user_id',uid).order('level').order('unit').order('lesson'),
      c.from('study_time_logs').select('id,log_date,category,minutes,note').eq('user_id',uid).gte('log_date','2026-12-02').order('log_date'),
      c.from('speaking_sessions').select('id,session_date,kind,minutes,notes').eq('user_id',uid).gte('session_date','2026-12-02').not('minutes','is',null).order('session_date')
    ]);
    for(const r of [goal,lessons,logs,sessions]) if(r.error) {
      if(r.error.code==='PGRST205'||r.error.code==='42P01') throw new Error('As tabelas do acompanhamento ainda não estão disponíveis. Rode supabase/course-progress.sql no SQL Editor e tente novamente.');
      throw new Error(r.error.message || 'Não foi possível carregar seus dados do curso.');
    }
    return {goal:goal.data as Goal|null, lessons:(lessons.data??[]) as CourseLesson[], logs:(logs.data??[]) as TimeLog[], sessions:(sessions.data??[]) as SpeakingSession[]};
  }
  async toggleLesson(item:CourseLesson) {
    const { error } = await this.client().rpc(item.completed_at ? 'uncomplete_lesson' : 'complete_lesson', { p_lesson_id: item.id });
    if (error) throw new Error(error.message);
  }
  async saveGoal(goal:Goal) { const {error}=await this.client().from('goals').update({target_date:goal.target_date,departure_date:goal.departure_date}).eq('id',goal.id).eq('user_id',this.userId()); if(error) throw new Error(error.message); }
  async logTime(category:string,minutes:number,note='') { this.validateMinutes(minutes); const {error}=await this.client().from('study_time_logs').insert({user_id:this.userId(),log_date:this.today(),category,minutes,note:note||null}); if(error) throw new Error(error.message); }
  async logSpeaking(kind:string,minutes:number,notes='') { this.validateMinutes(minutes); const uid=this.userId(), date=this.today(); const {error}=await this.client().from('speaking_sessions').insert({user_id:uid,session_date:date,kind,minutes,notes:notes||null}); if(error) throw new Error(error.message);
    // Aula registrada aqui também compõe o total de tempo sem duplicar: dashboard ignora categoria class e usa a sessão.
  }
  readTimer(): StudyTimerState | null { try { const value=localStorage.getItem(this.timerStorageKey); return value ? JSON.parse(value) as StudyTimerState : null; } catch { return null; } }
  startTimer(state: Omit<StudyTimerState,'startedAt'>) { localStorage.setItem(this.timerStorageKey,JSON.stringify({...state,startedAt:Date.now()})); }
  stopTimer() { const state=this.readTimer(); localStorage.removeItem(this.timerStorageKey); if(!state) return null; return {...state,minutes:Math.max(1,Math.round((Date.now()-state.startedAt)/60000))}; }
  private validateMinutes(minutes:number) { if(!Number.isInteger(minutes)||minutes<1||minutes>1440) throw new Error('Informe um tempo entre 1 minuto e 24 horas.'); }
  today() { return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()); }
  dateOffset(offset:number) { const d=new Date(`${this.today()}T12:00:00`); d.setDate(d.getDate()+offset); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
  weekStart() { const d=new Date(`${this.today()}T12:00:00`); d.setDate(d.getDate()-((d.getDay()+6)%7)); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
}
