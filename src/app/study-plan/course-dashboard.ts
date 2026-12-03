import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import {
  CourseProgressService,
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
          <small>{{ hours(totalMinutes) }} h acumuladas desde 02/12/2026 · Projeção até o embarque: {{ projectedHours }} h</small>
          <small>{{ sessionsThisWeek }} / {{ weeklySessionsGoal }} aulas de conversação nesta semana · {{ streak }} dias de sequência, com uma folga por semana.</small>
          <small>{{ daysToDeparture }} dias até o embarque.</small>
        </article>
        @if (categoryAlerts.length) { <p class="category-alert">Categorias abaixo da metade do recomendado nos últimos 3 dias com estudo registrado: {{ categoryAlerts.join(', ') }}.</p> }

        <div class="course-progress-grid">
          <article>
            <div class="metric-head"><span>Nível atual</span><b>Nível {{ currentLevel }}</b></div>
            <div class="bar"><i [style.width.%]="currentProgress"></i></div>
            <small>{{ currentDone }} de 25 itens no nível {{ currentLevel }}</small>
          </article>
          <article>
            <div class="metric-head"><span>Rumo ao nível 7</span><b>{{ doneItems }} / 125</b></div>
            <div class="bar"><i [style.width.%]="doneItems / 125 * 100"></i></div>
            <small>Itens concluídos, incluindo os testes dos níveis 2 a 6</small>
          </article>
        </div>

        <article class="rhythm">
          <h3>Ritmo até 15 de março</h3>
          <div class="rhythm-metrics">
            <div><small>Necessário</small><strong>{{ neededPerWeek }}/semana</strong></div>
            <div><small>Ritmo atual</small><strong>{{ actualPerWeekLabel }}/semana</strong><small>{{ actualFortnight }} lições nas últimas 2 semanas</small></div>
          </div>
          <p>Previsão: <b>{{ projectedDate }}</b> <span class="status" [attr.data-state]="pace">{{ paceLabel }}</span></p>
          <small>{{ remaining }} lições · {{ weeksRemaining }} semanas até a meta</small>
        </article>
        <article class="pace-chart" aria-labelledby="pace-chart-title">
          <h3 id="pace-chart-title">Lições acumuladas até 15/03</h3>
          <svg viewBox="0 0 520 190" role="img" aria-label="Gráfico acumulado de lições planejadas e concluídas">
            <g class="chart-grid">
              @for (tick of chartYTicks; track tick) {
                <line x1="48" [attr.y1]="chartY(tick)" x2="510" [attr.y2]="chartY(tick)" />
                <text x="40" [attr.y]="chartY(tick) + 4" text-anchor="end">{{ tick }}</text>
              }
              <line x1="48" y1="18" x2="48" y2="150" />
              <line x1="48" y1="150" x2="510" y2="150" />
            </g>
            <polyline class="planned-line" [attr.points]="plannedChartPoints" />
            <polyline class="actual-line" [attr.points]="actualChartPoints" />
            @for (tick of chartXTicks; track tick.date) {
              <text class="chart-week" [attr.x]="tick.x" y="170" text-anchor="middle">{{ tick.label }}</text>
            }
          </svg>
          <div class="chart-legend"><span><i class="planned-key"></i>Planejado</span><span><i class="actual-key"></i>Realizado</span></div>
        </article>
        <a routerLink="/plano" class="details-link">Abrir Plano <span aria-hidden="true">→</span></a>
      }
    </section>
  `,
  styles: [
    `
      .time-summary, .category-alert { display: none; }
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
      .pace-chart { min-width: 0; padding: 16px; border: 1px solid #263754; border-radius: 14px; background: #111b2d; }
      .pace-chart h3 { margin: 0 0 8px; }
      .pace-chart svg { display: block; width: 100%; overflow: visible; }
      .chart-grid line { stroke: #293a55; stroke-width: 1; }
      .chart-grid text, .chart-week { fill: #9fb2cb; font-size: 11px; }
      .planned-line, .actual-line { fill: none; stroke-width: 3; stroke-linejoin: round; stroke-linecap: round; }
      .planned-line { stroke: #9b8cff; stroke-dasharray: 7 5; }
      .actual-line { stroke: #16bfe3; }
      .chart-legend { display: flex; gap: 20px; color: #b8c9dd; font-size: .82rem; }
      .chart-legend span { display: inline-flex; align-items: center; gap: 7px; }
      .chart-legend i { width: 16px; border-top: 3px solid #16bfe3; }
      .chart-legend .planned-key { border-color: #9b8cff; border-top-style: dashed; }
      .details-link { color: #75ddf4; text-decoration: none; }
      @media (max-width: 650px) { .course-progress-grid { grid-template-columns: 1fr; } }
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
  dailyGoal = Number(localStorage.getItem('ef-daily-goal')) || 90;
  weeklyGoal = Number(localStorage.getItem('ef-weekly-goal')) || 600;
  weeklySessionsGoal = Number(localStorage.getItem('ef-weekly-sessions')) || 3;
  readonly categoryNames: Record<string, string> = { lesson: 'lições', flashcards: 'flashcards', listening: 'escuta', speaking: 'conversação', reading: 'leitura', writing: 'escrita', notes: 'notas' };
  readonly recommended: Record<string, number> = { lesson: 65, flashcards: 20, listening: 35, speaking: 30, reading: 20, writing: 15, notes: 10 };
  readonly chartYTicks = [0, 30, 60, 90, 120];

  async ngOnInit() {
    try {
      const data = await this.service.load();
      this.goal = data.goal;
      this.lessons = data.lessons;
      this.logs = data.logs;
      this.sessions = data.sessions;
      if (!this.goal) throw new Error('Rode supabase/course-progress.sql para preparar o acompanhamento.');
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
  get done() { return this.lessons.filter(item => item.kind === 'lesson' && item.level >= 2 && item.level <= 6 && item.completed_at).length; }
  get doneItems() { return this.lessons.filter(item => item.level >= 2 && item.level <= 6 && item.completed_at).length; }
  get remaining() { return Math.max(0, 120 - this.done); }
  get weeksRemaining() { return Math.max(1, Math.ceil((new Date(`${this.goal?.target_date ?? '2027-03-15'}T12:00:00`).getTime() - new Date(`${this.today}T12:00:00`).getTime()) / 604800000)); }
  get neededPerWeek() { return Math.ceil(this.remaining * 7 / Math.max(1, Math.ceil((new Date(`${this.goal?.target_date ?? '2027-03-15'}T12:00:00`).getTime() - new Date(`${this.today}T12:00:00`).getTime()) / 86400000))); }
  get actualFortnight() {
    const from = this.dateAdd(this.today, -13);
    return this.lessons.filter(item => item.kind === 'lesson' && item.level >= 2 && item.level <= 6 && item.completed_at && this.completedDate(item.completed_at) >= from && this.completedDate(item.completed_at) >= '2026-12-03').length;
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
    if (this.inGracePeriod) return 'grace';
    if (this.projectedDays === null) return this.remaining ? 'behind' : 'on';
    const deadline = new Date(`${this.goal?.target_date ?? '2027-03-15'}T12:00:00`).getTime();
    const forecast = new Date(`${this.today}T12:00:00`).getTime() + this.projectedDays * 86400000;
    return forecast > deadline ? 'behind' : forecast < deadline - 7 * 86400000 ? 'ahead' : 'on';
  }
  get paceLabel() { return this.pace === 'grace' ? 'Período de início' : this.pace === 'behind' ? 'Atrasada' : this.pace === 'ahead' ? 'Adiantada' : 'Em dia'; }
  get inGracePeriod() { return this.today < this.dateAdd('2026-12-03', 7) && this.remaining > 0; }
  get currentLevel() { for (let level = 2; level <= 6; level++) if (this.lessons.filter(item => item.level === level && item.completed_at).length < 25) return level; return 7; }
  get currentDone() { return this.lessons.filter(item => item.level === this.currentLevel && item.completed_at).length; }
  get currentProgress() { return this.currentDone / 25 * 100; }
  get todayMinutes() { return this.logs.filter(item => item.log_date === this.today && item.category !== 'class').reduce((sum, item) => sum + item.minutes, 0) + this.sessions.filter(item => item.session_date === this.today).reduce((sum, item) => sum + item.minutes, 0); }
  get weekMinutes() { const start = this.service.weekStart(); return this.logs.filter(item => item.log_date >= start && item.category !== 'class').reduce((sum, item) => sum + item.minutes, 0) + this.sessions.filter(item => item.session_date >= start).reduce((sum, item) => sum + item.minutes, 0); }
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
      if (date < '2026-12-03') break;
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
    const elapsedDays = Math.max(1, Math.floor((new Date(`${this.today}T12:00:00`).getTime() - new Date('2026-12-02T12:00:00').getTime()) / 86400000) + 1);
    const observedDailyMinutes = this.totalMinutes ? this.totalMinutes / elapsedDays : this.dailyGoal;
    return this.hours(this.totalMinutes + observedDailyMinutes * Math.max(0, this.daysToDeparture));
  }
  get daysToDeparture() { return Math.max(0, Math.ceil((new Date(`${this.goal?.departure_date ?? '2027-04-01'}T12:00:00`).getTime() - new Date(`${this.today}T12:00:00`).getTime()) / 86400000)); }
  get chartDates() {
    const start = new Date('2026-12-03T12:00:00');
    const end = new Date(`${this.goal?.target_date ?? '2027-03-15'}T12:00:00`);
    const days = Math.max(0, Math.ceil((end.getTime() - start.getTime()) / 86400000));
    const dates = Array.from({ length: Math.ceil(days / 7) + 1 }, (_, index) => this.dateAdd('2026-12-03', Math.min(index * 7, days)));
    if (dates.at(-1) !== this.goal?.target_date) dates.push(this.goal?.target_date ?? '2027-03-15');
    return [...new Set(dates)];
  }
  chartY(value: number) { return 150 - Math.max(0, Math.min(120, value)) / 120 * 132; }
  private chartX(index: number) { return 48 + index / Math.max(1, this.chartDates.length - 1) * 462; }
  private lessonsCompletedBy(date: string) {
    return this.lessons.filter(item => item.kind === 'lesson' && item.level >= 2 && item.level <= 6 && item.completed_at && this.completedDate(item.completed_at) >= '2026-12-03' && this.completedDate(item.completed_at) <= date).length;
  }
  get plannedChartPoints() {
    const dates = this.chartDates;
    const totalDays = Math.max(1, Math.ceil((new Date(`${dates.at(-1)}T12:00:00`).getTime() - new Date(`${dates[0]}T12:00:00`).getTime()) / 86400000));
    return dates.map((date, index) => {
      const elapsed = Math.max(0, Math.ceil((new Date(`${date}T12:00:00`).getTime() - new Date(`${dates[0]}T12:00:00`).getTime()) / 86400000));
      return `${this.chartX(index)},${this.chartY(120 * elapsed / totalDays)}`;
    }).join(' ');
  }
  get actualChartPoints() {
    const dates = this.chartDates.filter(date => date <= this.today);
    return dates.map(date => `${this.chartX(this.chartDates.indexOf(date))},${this.chartY(this.lessonsCompletedBy(date))}`).join(' ');
  }
  get chartXTicks() {
    const dates = this.chartDates;
    const indices = [...new Set(Array.from({ length: 6 }, (_, index) => Math.round(index * (dates.length - 1) / 5)))];
    return indices.map(index => ({ date: dates[index], x: this.chartX(index), label: new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' }).format(new Date(`${dates[index]}T12:00:00`)) }));
  }
  hours(minutes: number) { return (minutes / 60).toFixed(1); }
}
