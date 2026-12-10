import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import {
  CourseProgressService,
  COURSE_GOAL_LESSON_COUNT,
  summarizeCourseProgress,
  type CourseLesson,
  type Goal,
  type SpeakingSession,
  type TimeLog,
} from './course-progress.service';

@Component({
  selector: 'app-course-dashboard',
  standalone: true,
  imports: [RouterLink],
  template: `
    <section class="course-dash">
      @if (error) {
        <p class="error" role="alert">{{ error }}</p>
      } @else if (loading) {
        <p>Carregando seu resumo...</p>
      } @else if (goal) {
        <article class="time-summary">
          <div class="summary-top">
            <div>
              <span class="eyebrow">TEMPO DE ESTUDO</span>
              <h3>{{ hours(todayMinutes) }} h hoje</h3>
              <small>de {{ hours(dailyGoal) }} h da meta diária</small>
            </div>
            <div
              class="day-ring"
              [style.--progress]="todayPercent + '%'"
              role="img"
              [attr.aria-label]="todayPercent + '% da meta diária concluída'"
            >
              <b>{{ todayPercent }}%</b>
            </div>
          </div>
          <div class="wide-bar"><i [style.width.%]="todayPercent"></i></div>
          <div class="metric-head"><span>Esta semana</span><b>{{ hours(weekMinutes) }} / {{ hours(weeklyGoal) }} h</b></div>
          <div class="wide-bar"><i class="week-fill" [style.width.%]="weekPercent"></i></div>
          <div class="summary-details" aria-label="Resumo das metas e atividades">
            <div class="detail-item">
              <span class="detail-label">Total registrado</span>
              <strong>{{ hours(totalMinutes) }} h</strong>
            </div>
            <div class="detail-item">
              <span class="detail-label">Projeção até o embarque</span>
              <strong>{{ goal.departure_date_confirmed ? projectedHours === null ? 'Sem dados suficientes' : projectedHours + ' h' : 'Data não confirmada' }}</strong>
              @if (goal.departure_date_confirmed && projectedHours !== null) { <small>Com base no seu histórico</small> }
            </div>
            <div class="detail-item">
              <span class="detail-label">Meta semanal</span>
              <strong>{{ hours(weeklyGoal) }} h</strong>
              <a routerLink="/settings">Alterar em Configurações</a>
            </div>
            <div class="detail-item">
              <span class="detail-label">Conversação nesta semana</span>
              <strong>{{ sessionsThisWeek }} / {{ weeklySessionsGoal }} aulas</strong>
            </div>
            <div class="detail-item">
              <span class="detail-label">Sequência</span>
              <strong>{{ streak }} dias</strong>
              <small>Com uma folga por semana</small>
            </div>
            <div class="detail-item departure-detail">
              <span class="detail-label">Até o embarque</span>
              <strong>{{ goal.departure_date_confirmed ? daysToDeparture + ' dias' : '—' }}</strong>
              @if (!goal.departure_date_confirmed) { <small>Defina a data em Configurações</small> }
            </div>
          </div>
        </article>
        @if (categoryAlerts.length) { <p class="category-alert">Categorias abaixo da metade do recomendado nos últimos 3 dias com estudo registrado: {{ categoryAlerts.join(', ') }}.</p> }

        <div class="course-progress-grid">
          @if (!courseProgress.hasLessonData) {
            <article class="course-empty">
              <div class="metric-head"><span>Progresso do curso</span><b>Sem lições cadastradas</b></div>
              <small>Não há dados de lições para calcular o progresso. Atualize o acompanhamento no banco.</small>
            </article>
          } @else {
          <article>
            @if (courseProgress.isComplete) {
              <div class="metric-head"><span>Meta de lições</span><b>Concluída</b></div>
              <div class="bar"><i [style.width.%]="100"></i></div>
              <small>{{ doneItems }} de {{ courseGoalCount }} lições concluídas · próximo marco: nível 7 (B1)</small>
            } @else if (courseProgress.currentLevel !== null) {
              <div class="metric-head"><span>Nível atual</span><b>Nível {{ currentLevel }}</b></div>
              <div class="bar"><i [style.width.%]="currentProgress"></i></div>
              <small>{{ currentDone }} de 24 lições no nível {{ currentLevel }}</small>
            }
          </article>
          <article>
            <div class="metric-head"><span>Rumo ao nível 7</span><b>{{ doneItems }} / {{ courseGoalCount }}</b></div>
            <div class="bar"><i [style.width.%]="doneItems / courseGoalCount * 100"></i></div>
            <small>Lições dos níveis 2 a 6 concluídas</small>
          </article>
          }
        </div>

        @if (!courseProgress.hasLessonData) {
          <article class="rhythm"><p>Ritmo e previsões indisponíveis até que as lições do curso sejam cadastradas.</p></article>
        } @else if (goal.departure_date_confirmed) {
        <article class="rhythm">
          <h3>Ritmo até {{ departureDateLabel }}</h3>
          <div class="rhythm-metrics">
            <div><small>Necessário</small><strong>{{ neededPerWeek === null ? 'Prazo encerrado' : neededPerWeek + '/semana' }}</strong></div>
            <div><small>Ritmo atual</small><strong>{{ actualPerWeekLabel }}/semana</strong><small>{{ actualFortnight }} lições nas últimas 2 semanas</small></div>
          </div>
          <p>Previsão: <b>{{ projectedDate }}</b> <span class="status" [attr.data-state]="pace">{{ paceLabel }}</span></p>
          <small>{{ remaining }} lições · {{ weeksRemaining }} semanas até a meta</small>
        </article>
        } @else {
          <article class="rhythm">
            <p>Defina a data da viagem em Configurações para ver o ritmo necessário e a previsão.</p>
            <a routerLink="/settings" class="details-link">Configurar data de viagem <span aria-hidden="true">→</span></a>
          </article>
        }
      }
    </section>
  `,
  styles: [
    `
      .category-alert { display: none; }
      .course-dash { display: grid; gap: 12px; color: #e5efff; }
      .time-summary, .course-progress-grid article, .rhythm { background: #111b2d; border: 1px solid #263754; border-radius: 14px; padding: 16px; }
      .summary-top { display: flex; justify-content: space-between; align-items: center; }
      .time-summary h3 { margin: 6px 0; font-size: 1.5rem; }
      .eyebrow, .course-dash small { color: #9fb2cb; }
      .day-ring { width: 76px; height: 76px; flex: none; border-radius: 50%; background: conic-gradient(#16bfe3 var(--progress), #263754 0); display: grid; place-content: center; text-align: center; position: relative; }
      .day-ring::before { content: ''; position: absolute; inset: 7px; background: #111b2d; border-radius: 50%; }
      .day-ring b { z-index: 1; }
      .wide-bar, .bar { height: 10px; background: #263754; border-radius: 8px; overflow: hidden; margin: 10px 0; }
      .wide-bar i, .bar i { display: block; height: 100%; background: #16bfe3; border-radius: 8px; }
      .wide-bar i.week-fill { background: #6185ff; }
      .metric-head { display: flex; justify-content: space-between; gap: 8px; margin-top: 12px; }
      .summary-details { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-top: 18px; }
      .detail-item { display: grid; align-content: start; gap: 5px; min-width: 0; padding: 12px; border: 1px solid #263754; border-radius: 10px; background: #15243a; }
      .detail-label { color: #9fb2cb; font-size: .76rem; }
      .detail-item strong { color: #e5efff; font-size: .98rem; line-height: 1.3; overflow-wrap: anywhere; }
      .detail-item small { color: #8398b5; line-height: 1.35; }
      .detail-item a { width: fit-content; color: #75ddf4; font-size: .8rem; text-decoration: none; }
      .detail-item a:hover { text-decoration: underline; }
      .course-progress-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
      .course-progress-grid article { min-width: 0; }
      .bar { height: 8px; }
      .rhythm h3 { margin: 0 0 10px; }
      .rhythm p { margin: 8px 0; }
      .status { margin-left: 7px; padding: 3px 8px; border-radius: 10px; font-size: .8rem; }
      .status[data-state='on'], .status[data-state='grace'] { background: #153e5a; color: #9ce4ff; }
      .status[data-state='behind'] { background: #58312c; color: #ffb7a8; }
      .status[data-state='ahead'] { background: #153e5a; color: #9ce4ff; }
      .category-alert { margin: 0; padding: 12px; border-radius: 10px; background: #4a3320; color: #ffd6a2; }
      .rhythm-metrics { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin: 12px 0; }
      .rhythm-metrics > div { display: grid; gap: 4px; padding: 10px; border-radius: 10px; background: #15243a; }
      .rhythm-metrics strong { color: #75ddf4; font-size: 1.1rem; }
      .details-link { color: #75ddf4; text-decoration: none; }
      @media (max-width: 650px) { .course-progress-grid { grid-template-columns: 1fr; } .summary-details { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      @media (max-width: 380px) { .summary-details { grid-template-columns: 1fr; } }
    `,
  ],
})
export class CourseDashboardComponent implements OnInit {
  private readonly service = inject(CourseProgressService);
  private readonly cdr = inject(ChangeDetectorRef);

  loading = true;
  error = '';
  goal: Goal | null = null;
  lessons: CourseLesson[] = [];
  logs: TimeLog[] = [];
  sessions: SpeakingSession[] = [];
  dailyGoal = 90;
  weeklySessionsGoal = 3;
  readonly categoryNames: Record<string, string> = { lesson: 'lições', flashcards: 'flashcards', listening: 'escuta', speaking: 'conversação', reading: 'leitura', writing: 'escrita', notes: 'notas' };
  readonly recommended: Record<string, number> = { lesson: 65, flashcards: 20, listening: 35, speaking: 30, reading: 20, writing: 15, notes: 10 };
  readonly courseGoalCount = COURSE_GOAL_LESSON_COUNT;

  async ngOnInit() {
    try {
      const data = await this.service.load();
      this.goal = data.goal;
      this.lessons = data.lessons;
      this.logs = data.logs;
      this.sessions = data.sessions;
      if (!this.goal) throw new Error('Rode supabase/course-progress.sql para preparar o acompanhamento.');
      this.dailyGoal = this.goal.daily_minutes_goal;
      this.weeklySessionsGoal = this.goal.weekly_conversation_goal;
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Não foi possível carregar seu resumo.';
    } finally {
      this.loading = false;
      this.cdr.markForCheck();
    }
  }

  private dateAdd(date: string, days: number) {
    const value = new Date(`${date}T12:00:00`);
    value.setDate(value.getDate() + days);
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  }

  private completedDate(value: string) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
  }

  get today() { return this.service.today(); }
  get courseProgress() { return summarizeCourseProgress(this.lessons); }
  get done() { return this.courseProgress.completedLessons; }
  get doneItems() { return this.courseProgress.completedLessons; }
  get remaining() { return Math.max(0, this.courseGoalCount - this.done); }
  get deadline() { return this.goal?.departure_date_confirmed ? this.goal.departure_date : ''; }
  get daysRemaining() {
    return this.deadline
      ? Math.max(0, Math.ceil((new Date(`${this.deadline}T12:00:00`).getTime() - new Date(`${this.today}T12:00:00`).getTime()) / 86400000))
      : 0;
  }
  get weeksRemaining() { return this.daysRemaining ? Math.ceil(this.daysRemaining / 7) : 0; }
  get neededPerWeek() { return this.daysRemaining ? Math.ceil(this.remaining * 7 / this.daysRemaining) : this.remaining ? null : 0; }
  get actualFortnight() {
    const from = this.dateAdd(this.today, -13);
    return this.lessons.filter(item => item.kind === 'lesson' && item.level >= 2 && item.level <= 6 && item.completed_at && this.completedDate(item.completed_at) >= from).length;
  }
  get actualPerWeek() { return Math.round(this.actualFortnight / 2 * 10) / 10; }
  get actualPerWeekLabel() { return this.actualPerWeek.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
  get projectedDays() { return this.actualFortnight ? Math.ceil(this.remaining / (this.actualFortnight / 14)) : null; }
  get projectedDate() {
    if (!this.remaining) return 'Concluída';
    if (this.projectedDays === null) return 'Ainda sem dados de ritmo';
    return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(new Date(`${this.today}T12:00:00`).getTime() + this.projectedDays * 86400000));
  }
  get pace() {
    if (!this.deadline) return 'behind';
    if (this.courseProgress.isComplete) return 'on';
    if (this.inGracePeriod) return 'grace';
    if (this.projectedDays === null) return this.remaining ? 'behind' : 'on';
    const deadline = new Date(`${this.deadline}T12:00:00`).getTime();
    const forecast = new Date(`${this.today}T12:00:00`).getTime() + this.projectedDays * 86400000;
    return forecast > deadline ? 'behind' : forecast < deadline - 7 * 86400000 ? 'ahead' : 'on';
  }
  get paceLabel() { return this.pace === 'grace' ? 'Período de início' : this.pace === 'behind' ? 'Atrasada' : this.pace === 'ahead' ? 'Adiantada' : 'Em dia'; }
  get inGracePeriod() {
    return this.today < this.dateAdd(this.courseTrackingStartDate, 7) && this.remaining > 0 && this.daysRemaining > 0;
  }
  get courseTrackingStartDate() {
    const dates = this.lessons.flatMap(item =>
      item.kind === 'lesson' && item.level >= 2 && item.level <= 6 && item.completed_at
        ? [this.completedDate(item.completed_at)]
        : [],
    )
      .filter(date => date <= this.today)
      .sort();
    return dates[0] ?? this.today;
  }
  get currentLevel() { return this.courseProgress.currentLevel ?? 2; }
  get currentDone() { return this.lessons.filter(item => item.kind === 'lesson' && item.level === this.currentLevel && item.completed_at).length; }
  get currentProgress() { return Math.min(100, this.currentDone / 24 * 100); }
  get todayMinutes() { return this.logs.filter(item => item.log_date === this.today && item.category !== 'class').reduce((sum, item) => sum + item.minutes, 0) + this.sessions.filter(item => item.session_date === this.today).reduce((sum, item) => sum + item.minutes, 0); }
  get weekMinutes() { const start = this.service.weekStart(); return this.logs.filter(item => item.log_date >= start && item.category !== 'class').reduce((sum, item) => sum + item.minutes, 0) + this.sessions.filter(item => item.session_date >= start).reduce((sum, item) => sum + item.minutes, 0); }
  get weeklyGoal() { return this.goal?.weekly_minutes_goal ?? 420; }
  get totalMinutes() { return this.logs.filter(item => item.category !== 'class').reduce((sum, item) => sum + item.minutes, 0) + this.sessions.reduce((sum, item) => sum + item.minutes, 0); }
  get todayHours() { return this.hours(this.todayMinutes); }
  get dailyHours() { return this.hours(this.dailyGoal); }
  get weekHours() { return this.hours(this.weekMinutes); }
  get weeklyHours() { return this.hours(this.weeklyGoal); }
  get totalHours() { return this.hours(this.totalMinutes); }
  get todayPercent() { return Math.min(100, Math.round(this.todayMinutes / this.dailyGoal * 100)); }
  get weekPercent() { return Math.min(100, Math.round(this.weekMinutes / this.weeklyGoal * 100)); }
  get sessionsThisWeek() { return this.sessions.filter(item => item.session_date >= this.service.weekStart()).length; }
  get categoryAlerts() {
    const dates = [...new Set([
      ...this.logs.map(item => item.log_date),
      ...this.sessions.map(item => item.session_date),
    ])].filter(date => date <= this.today).sort().slice(-3);
    if (dates.length < 3) return [];
    return Object.keys(this.recommended)
      .map(key => ({ key, score: dates.reduce((sum, date) => sum + this.categoryMinutesOn(key, date) / this.recommended[key], 0) }))
      .filter(item => dates.every(date => this.categoryMinutesOn(item.key, date) < this.recommended[item.key] / 2))
      .sort((left, right) => left.score - right.score)
      .slice(0, 2)
      .map(item => this.categoryNames[item.key]);
  }
  private categoryMinutesOn(category: string, date: string) {
    return this.logs.filter(item => item.log_date === date && item.category === category).reduce((sum, item) => sum + item.minutes, 0)
      + (category === 'speaking' ? this.sessions.filter(item => item.session_date === date).reduce((sum, item) => sum + item.minutes, 0) : 0);
  }
  get streak() {
    let count = 0, missesThisWeek = 0, lastWeek = '';
    const firstOffset = this.todayMinutes >= 60 ? 0 : 1;
    for (let offset = firstOffset; offset < 366; offset++) {
      const date = this.dateAdd(this.today, -offset);
      const week = this.mondayOf(date);
      if (lastWeek && week !== lastWeek) missesThisWeek = 0;
      lastWeek = week;
      const minutes = this.logs.filter(item => item.log_date === date && item.category !== 'class').reduce((sum, item) => sum + item.minutes, 0)
        + this.sessions.filter(item => item.session_date === date).reduce((sum, item) => sum + item.minutes, 0);
      if (minutes >= 60) count++;
      else if (missesThisWeek < 1) missesThisWeek++;
      else break;
    }
    return count;
  }
  private mondayOf(date: string) {
    const value = new Date(`${date}T12:00:00`);
    value.setDate(value.getDate() - ((value.getDay() + 6) % 7));
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  }
  get projectedHours() {
    const firstActivityDate = [...this.logs.map(item => item.log_date), ...this.sessions.map(item => item.session_date)]
      .filter(date => date <= this.today)
      .sort()[0];
    if (!firstActivityDate || !this.totalMinutes) return null;
    const elapsedDays = Math.max(1, Math.floor((new Date(`${this.today}T12:00:00`).getTime() - new Date(`${firstActivityDate}T12:00:00`).getTime()) / 86400000) + 1);
    const observedDailyMinutes = this.totalMinutes / elapsedDays;
    return this.hours(this.totalMinutes + observedDailyMinutes * Math.max(0, this.daysToDeparture));
  }
  get daysToDeparture() { return this.daysRemaining; }
  get departureDateLabel() {
    return this.deadline
      ? new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${this.deadline}T12:00:00Z`))
      : 'data não configurada';
  }
  get departureShortDate() {
    return this.deadline
      ? new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date(`${this.deadline}T12:00:00Z`))
      : 'data não configurada';
  }
  hours(minutes: number) { return (minutes / 60).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
}
