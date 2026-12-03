import { ChangeDetectorRef, Component, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { CourseProgressService, type CourseLesson, type Goal, type TimeLog, type SpeakingSession } from './course-progress.service';
import { StudyPlanService } from './study-plan.service';
import { features } from '../core/features';

@Component({selector:'app-my-course',standalone:true,imports:[FormsModule],template:`
<section class="course-wrap">
  @if(error){<p class="course-error" role="alert">{{error}}</p>}
  @if(loading){<p>Carregando seu curso...</p>} @else {
    <header class="course-heading"><label>Data de embarque <input type="date" [(ngModel)]="departureDate" (change)="saveGoal()"></label><span>{{daysToDeparture}} dias até o embarque</span></header>

    <section class="time-card" [hidden]="!showTimeTracking" aria-labelledby="time-title">
      <header class="time-card-heading"><div><p class="eyebrow">ROTINA DE ESTUDO</p><h2 id="time-title">Tempo de estudo</h2></div></header>
      <p class="departure-countdown">{{daysToDeparture}} dias at&#233; o embarque</p>
      <div class="time-metrics"><article><div class="metric-label"><span>Hoje</span><strong>{{hours(todayMinutes)}} h / {{hours(dailyGoal)}} h</strong></div><div class="full-bar"><i [attr.data-state]="todayPercent>=100?'complete':todayPercent<50?'low':'normal'" [style.width.%]="todayPercent"></i></div><small>{{todayPercent}}% da meta diária</small></article><article><div class="metric-label"><span>Esta semana</span><strong>{{hours(weeklyMinutes)}} h / {{hours(weeklyGoal)}} h</strong></div><div class="full-bar"><i class="weekly-fill" [style.width.%]="weeklyPercent"></i></div><small>{{weeklyPercent}}% da meta semanal</small></article></div>
      <div class="time-totals"><span>{{hours(totalMinutes)}} h acumuladas</span><span>Aulas de conversação: {{sessionsThisWeek}} / {{weeklySessionsGoal}} nesta semana</span></div>
      <aside class="practice-tip"><strong>Rotina de vídeo (45 min)</strong><span>Assista 30 min a um vídeo em inglês. Depois, escreva por 10–15 min um resumo em inglês, confira vocabulário e gramática e reescreva a versão corrigida. Registre o vídeo como “Escuta” e o resumo como “Escrita”; anote o tema no campo de observações.</span></aside>
      <div class="category-list">@for(cat of categories;track cat.key){<article class="category-item"><div class="metric-label"><span>{{cat.label}} · hoje</span><strong>{{hours(categoryTodayMinutes(cat.key))}} h / {{hours(cat.recommended)}} h</strong></div><div class="full-bar"><i [attr.data-state]="categoryPercent(cat.key)>=100?'complete':categoryPercent(cat.key)<50?'low':'normal'" [style.width.%]="categoryPercent(cat.key)"></i></div><small>{{categoryPercent(cat.key)}}% do recomendado no dia</small></article>}</div>
    </section>
    <div class="goal-content" [hidden]="showTimeTracking"><section class="goal-card"><p class="eyebrow">SUA META ATÉ {{ goalDateLabel }}</p><h2>Concluir os níveis 2 a 6 e começar o nível 7 (B1)</h2><p>Faltam <strong>{{remainingLessons}}</strong> lições em <strong>{{daysUntilTarget}}</strong> dias. Para chegar lá no prazo, mantenha uma média de <strong>{{requiredLessonsPerWeek}} lições por semana</strong> — cerca de 2 por dia, em 4 a 5 dias da semana.</p><small>Plano semanal sugerido: 8–9 lições EF, 3 conversas, 2 sessões de vídeo com resumo escrito e revisões de flashcards. A meta é ambiciosa, mas possível com constância; revise o ritmo semanalmente.</small></section>
    <div class="course-summary"><article><strong>{{daysToDeparture}}</strong><span>dias até o embarque</span></article><article><strong>{{doneItemsBeforeSeven}} / 125</strong><span>itens concluídos nos níveis 2 a 6, incluindo testes</span></article><article><strong>{{courseProgressPercent}}%</strong><span>progresso da meta até o nível 7</span></article></div>
    <div class="next-lesson-action">@if(nextLesson){<span>Próxima: nível {{nextLesson.level}}, {{unitName(nextLesson.unit)}}, lição {{nextLesson.lesson}}</span><button type="button" (click)="completeNextLesson()">Concluir próxima lição</button>}</div>
    @for(level of levels; track level){<section class="level-card"><button type="button" class="level-toggle" [attr.aria-expanded]="expandedLevel===level" (click)="toggleLevel(level)"><span><strong>Nível {{level}}</strong><small>{{levelDone(level)}} de 25 itens concluídos</small></span><span>{{expandedLevel===level?'−':'+'}}</span></button>@if(expandedLevel===level){
      <div class="progress-track"><span [style.width.%]="levelDone(level)/25*100"></span></div>
      @for(unit of units;track unit){<section class="unit-section"><h3>{{unitName(unit)}}</h3>@for(item of items(level,unit);track item.id){<div class="lesson-row" [class.next-lesson]="nextLesson?.id===item.id"><label class="lesson-check"><input type="checkbox" [checked]="!!item.completed_at" (change)="toggle(item)"><span>Lição {{item.lesson}} @if(nextLesson?.id===item.id){<em>Próxima lição</em>}</span></label>@if(item.completed_at && features.ai){<button type="button" class="ai-cards-button" (click)="createCards(item)">Criar cartões desta lição</button>}</div>}</section>}
      <section class="unit-section"><h3>Teste de progresso</h3>@for(item of tests(level);track item.id){<label class="lesson-check"><input type="checkbox" [checked]="!!item.completed_at" (change)="toggle(item)"><span>Teste do nível {{level}}</span></label>}</section>
    }</section>}
    </div>
  }
</section>
`,styleUrls:['./my-course.scss']
})
export class MyCourseComponent implements OnInit {
  @Output() readonly lessonChanged = new EventEmitter<void>();
  @Input() showTimeTracking = false;
  readonly features = features;
  private readonly service = inject(CourseProgressService);
  private readonly planService = inject(StudyPlanService);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);
  readonly levels = [2, 3, 4, 5, 6, 7];
  readonly units = [1, 2, 3, 4, 5, 6];
  readonly categories = [
    { key: 'lesson', label: 'Lição', recommended: 65 },
    { key: 'flashcards', label: 'Flashcards', recommended: 20 },
    { key: 'listening', label: 'Escuta', recommended: 35 },
    { key: 'speaking', label: 'Conversação', recommended: 30 },
    { key: 'reading', label: 'Leitura', recommended: 20 },
    { key: 'writing', label: 'Escrita', recommended: 15 },
    { key: 'notes', label: 'Notas', recommended: 10 },
  ];

  loading = true;
  error = '';
  goal: Goal | null = null;
  lessons: CourseLesson[] = [];
  logs: TimeLog[] = [];
  sessions: SpeakingSession[] = [];
  expandedLevel: number | null = 2;
  schedulingDebt = false;
  scheduleMessage = '';
  dailyGoal = Number(localStorage.getItem('ef-daily-goal')) || 90;
  weeklyGoal = Number(localStorage.getItem('ef-weekly-goal')) || 600;
  weeklySessionsGoal = Number(localStorage.getItem('ef-weekly-sessions')) || 3;

  async ngOnInit() { await this.reload(); }

  async reload() {
    try {
      const data = await this.service.load();
      this.goal = data.goal;
      this.lessons = data.lessons;
      this.logs = data.logs;
      this.sessions = data.sessions;
      if (!this.goal) throw new Error('Rode supabase/course-progress.sql para preparar o acompanhamento.');
      this.expandedLevel = this.currentLevel;
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Não foi possível carregar seus dados.';
    } finally {
      this.loading = false;
      this.cdr.markForCheck();
    }
  }

  async toggle(item: CourseLesson) {
    try {
      await this.service.toggleLesson(item);
      item.completed_at = item.completed_at ? null : new Date().toISOString();
      this.expandedLevel = this.currentLevel;
      this.lessonChanged.emit();
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Não foi possível atualizar o item.';
    }
  }

  async completeNextLesson() { const item = this.nextLesson; if (item) await this.toggle(item); }
  toggleLevel(level: number) { this.expandedLevel = this.expandedLevel === level ? null : level; }
  unitName(unit: number) { return `Unidade ${unit}`; }

  async createCards(item: CourseLesson) {
    const source = `EF · Nível ${item.level} · ${this.unitName(item.unit)} · Lição ${item.lesson}`;
    await this.router.navigate(['/generate-cards'], { queryParams: { source } });
  }

  async scheduleDebt() {
    this.schedulingDebt = true;
    this.scheduleMessage = '';
    try {
      const todo = this.debtSuggestions;
      const start = new Date(this.service.today() + 'T12:00:00');
      for (let i = 0; i < todo.length; i++) {
        const date = new Date(start);
        date.setDate(date.getDate() + i + 1);
        const lesson = todo[i];
        await this.planService.saveActivity({
          title: `Nível ${lesson.level} · Unidade ${lesson.unit} · Lição ${lesson.lesson}`,
          activity_type: 'study_lesson',
          starts_on: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`,
          start_time: null, duration_minutes: 45, actual_duration_minutes: null,
          lesson_reference: `EF ${lesson.level}.${lesson.unit}.${lesson.lesson}`,
          plan_name: 'Dívida do curso', status: 'planned',
        });
      }
      this.scheduleMessage = `${todo.length} ${todo.length === 1 ? 'lição adicionada' : 'lições adicionadas'} ao calendário.`;
    } catch (error) {
      this.scheduleMessage = error instanceof Error ? error.message : 'Não foi possível adicionar as sugestões.';
    } finally { this.schedulingDebt = false; }
  }

  async saveGoal() {
    if (!this.goal) return;
    try { await this.service.saveGoal(this.goal); }
    catch (error) { this.error = error instanceof Error ? error.message : 'Não foi possível salvar a data.'; }
  }

  items(level: number, unit: number) { return this.lessons.filter(item => item.level === level && item.unit === unit && item.kind === 'lesson'); }
  tests(level: number) { return this.lessons.filter(item => item.level === level && item.kind === 'progress_test'); }
  levelDone(level: number) { return this.lessons.filter(item => item.level === level && item.completed_at).length; }
  get currentLevel() { for (const level of this.levels.slice(0, 5)) if (this.levelDone(level) < 25) return level; return 7; }
  get nextLesson() { return this.lessons.find(item => item.level >= 2 && item.level <= 7 && item.kind === 'lesson' && !item.completed_at) ?? null; }
  get doneBeforeSeven() { return this.lessons.filter(item => item.level >= 2 && item.level <= 6 && item.kind === 'lesson' && item.completed_at).length; }
  get doneItemsBeforeSeven() { return this.levels.slice(0, 5).reduce((total, level) => total + this.levelDone(level), 0); }
  get courseProgressPercent() { return Math.round(this.doneItemsBeforeSeven / 125 * 100); }
  get debtCount() {
    const target = this.goal?.target_date ?? '2027-03-15';
    const start = new Date('2026-12-02T12:00:00').getTime(), end = new Date(target + 'T12:00:00').getTime();
    const now = new Date(this.service.today() + 'T12:00:00').getTime();
    return Math.max(0, Math.ceil(120 * Math.max(0, Math.min(1, (now - start) / (end - start)))) - this.doneBeforeSeven);
  }
  get debtSuggestions() { return this.lessons.filter(item => item.level >= 2 && item.level <= 6 && item.kind === 'lesson' && !item.completed_at).slice(0, Math.min(3, this.debtCount)); }
  get goalDate() { return this.goal?.departure_date ?? '2027-04-01'; }
  get remainingLessons() { return Math.max(0, 120 - this.doneBeforeSeven); }
  get daysUntilTarget() { return Math.max(1, Math.ceil((new Date(this.goalDate + 'T12:00:00').getTime() - new Date(this.service.today() + 'T12:00:00').getTime()) / 86400000)); }
  get requiredLessonsPerWeek() { return Math.ceil(this.remainingLessons * 7 / this.daysUntilTarget); }
  get departureDate() { return this.goalDate; }
  set departureDate(value: string) { if (this.goal && value) { this.goal.departure_date = value; this.goal.target_date = value; } }
  get goalDateLabel() { return new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${this.goalDate}T12:00:00Z`)); }
  get daysToDeparture() { return Math.max(0, Math.ceil((new Date(this.goalDate + 'T12:00:00').getTime() - new Date(this.service.today() + 'T12:00:00').getTime()) / 86400000)); }
  get todayMinutes() { return this.logs.filter(item => item.log_date === this.service.today() && item.category !== 'class').reduce((total, item) => total + item.minutes, 0) + this.sessions.filter(item => item.session_date === this.service.today()).reduce((total, item) => total + item.minutes, 0); }
  get weeklyMinutes() { const start = this.service.weekStart(); return this.logs.filter(item => item.log_date >= start && item.category !== 'class').reduce((total, item) => total + item.minutes, 0) + this.sessions.filter(item => item.session_date >= start).reduce((total, item) => total + item.minutes, 0); }
  get totalMinutes() { return this.logs.filter(item => item.category !== 'class').reduce((total, item) => total + item.minutes, 0) + this.sessions.reduce((total, item) => total + item.minutes, 0); }
  get sessionsThisWeek() { return this.sessions.filter(item => item.session_date >= this.service.weekStart()).length; }
  hours(minutes: number) { return (minutes / 60).toFixed(1); }
  get todayPercent() { return Math.min(100, Math.round(this.todayMinutes / this.dailyGoal * 100)); }
  get weeklyPercent() { return Math.min(100, Math.round(this.weeklyMinutes / this.weeklyGoal * 100)); }
  categoryTodayMinutes(key: string) { return this.logs.filter(item => item.category === key && item.log_date === this.service.today()).reduce((total, item) => total + item.minutes, 0) + (key === 'speaking' ? this.sessions.filter(item => item.session_date === this.service.today()).reduce((total, item) => total + item.minutes, 0) : 0); }
  categoryPercent(key: string) { const category = this.categories.find(item => item.key === key); return Math.min(100, Math.round(this.categoryTodayMinutes(key) / (category?.recommended ?? 1) * 100)); }
}
