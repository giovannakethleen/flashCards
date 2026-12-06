import { ChangeDetectorRef, Component, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { CourseProgressService, COURSE_GOAL_LESSON_COUNT, summarizeCourseProgress, type CourseLesson, type Goal, type TimeLog, type SpeakingSession } from './course-progress.service';
import { StudyPlanService } from './study-plan.service';
import { features } from '../core/features';

@Component({selector:'app-my-course',standalone:true,imports:[FormsModule],template:`
<section class="course-wrap">
  @if(error){<p class="course-error" role="alert">{{error}}</p>}
  @if(loading){<p>Carregando seu curso...</p>} @else if(!goal){<p class="course-empty">Os dados da meta do curso não estão disponíveis. Verifique a configuração do acompanhamento.</p>} @else {
    <header class="course-heading"><span>{{goal.departure_date_confirmed ? 'Viagem: ' + goalDateLabel + ' · ' + daysToDeparture + ' dias até o embarque' : 'Data da viagem não confirmada.'}}</span><button type="button" class="settings-link" (click)="openSettings()">Alterar data e metas</button></header>

    <section class="time-card" [hidden]="!showTimeTracking" aria-labelledby="time-title">
      <header class="time-card-heading"><div><p class="eyebrow">ROTINA DE ESTUDO</p><h2 id="time-title">Tempo de estudo</h2></div></header>
      <p class="departure-countdown">{{daysToDeparture}} dias at&#233; o embarque</p>
      <div class="time-metrics"><article><div class="metric-label"><span>Hoje</span><strong>{{hours(todayMinutes)}} h / {{hours(dailyGoal)}} h</strong></div><div class="full-bar"><i [attr.data-state]="todayPercent>=100?'complete':todayPercent<50?'low':'normal'" [style.width.%]="todayPercent"></i></div><small>{{todayPercent}}% da meta diária</small></article><article><div class="metric-label"><span>Esta semana</span><strong>{{hours(weeklyMinutes)}} h / {{hours(weeklyGoal)}} h</strong></div><div class="full-bar"><i class="weekly-fill" [style.width.%]="weeklyPercent"></i></div><small>{{weeklyPercent}}% da meta semanal</small></article></div>
      <div class="time-totals"><span>{{hours(totalMinutes)}} h acumuladas</span><span>Aulas de conversação: {{sessionsThisWeek}} / {{weeklySessionsGoal}} nesta semana</span></div>
      <aside class="practice-tip"><strong>Rotina de vídeo (45 min)</strong><span>Assista 30 min a um vídeo em inglês. Depois, escreva por 10–15 min um resumo em inglês, confira vocabulário e gramática e reescreva a versão corrigida. Registre o vídeo como “Escuta” e o resumo como “Escrita”; anote o tema no campo de observações.</span></aside>
      <div class="category-list">@for(cat of categories;track cat.key){<article class="category-item"><div class="metric-label"><span>{{cat.label}} · hoje</span><strong>{{hours(categoryTodayMinutes(cat.key))}} h / {{hours(cat.recommended)}} h</strong></div><div class="full-bar"><i [attr.data-state]="categoryPercent(cat.key)>=100?'complete':categoryPercent(cat.key)<50?'low':'normal'" [style.width.%]="categoryPercent(cat.key)"></i></div><small>{{categoryPercent(cat.key)}}% do recomendado no dia</small></article>}</div>
    </section>
    <div class="goal-content" [hidden]="showTimeTracking">
    @if(!goal.departure_date_confirmed){<p class="course-empty">A data de viagem ainda não foi confirmada. Informe-a em Configurações para habilitar a contagem, o ritmo e as previsões.</p>} @else if(!courseProgress.hasLessonData){<p class="course-empty">As lições do curso ainda não estão cadastradas. O progresso será exibido assim que os dados forem carregados.</p>} @else {
    <section class="goal-card"><p class="eyebrow">SUA META ATÉ {{ goalDateLabel }}</p><h2>Concluir os níveis 2 a 6 e começar o nível 7 (B1)</h2>
      @if(courseProgress.isComplete){<p>Meta de lições concluída: <strong>{{courseGoalCount}} de {{courseGoalCount}}</strong> lições registradas. O próximo marco é o nível 7 (B1).</p>} @else {<p>Faltam <strong>{{remainingLessons}}</strong> lições em <strong>{{daysToDeparture}}</strong> dias. Para chegar lá no prazo, mantenha uma média de <strong>{{requiredLessonsPerWeek === null ? 'prazo encerrado' : requiredLessonsPerWeek + ' lições por semana'}}</strong>@if(requiredLessonsPerWeek !== null && remainingLessons > 0){ — cerca de 2 por dia, em 4 a 5 dias da semana.}</p>}
      <small>Meta configurada: {{goal.weekly_lesson_goal}} lições EF e {{goal.weekly_conversation_goal}} conversas por semana. O Plano compara essa meta com as tarefas da rotina semanal.</small></section>
    <div class="course-summary"><article><strong>{{daysToDeparture}}</strong><span>dias até o embarque</span></article><article><strong>{{doneItemsBeforeSeven}} / {{courseGoalCount}}</strong><span>lições concluídas nos níveis 2 a 6</span></article><article><strong>{{courseProgressPercent}}%</strong><span>progresso da meta até o nível 7</span></article></div>
    <div class="next-lesson-action">@if(nextLesson){<span>Próxima: nível {{nextLesson.level}}, {{unitName(nextLesson.unit)}}, lição {{nextLesson.lesson}}</span><button type="button" (click)="completeNextLesson()">Concluir próxima lição</button>}</div>
    @for(level of levels; track level){<section class="level-card"><button type="button" class="level-toggle" [attr.aria-expanded]="expandedLevel===level" (click)="toggleLevel(level)"><span><strong>Nível {{level}}</strong><small>{{levelDone(level)}} de 25 itens concluídos</small></span><span>{{expandedLevel===level?'−':'+'}}</span></button>@if(expandedLevel===level){
      <div class="progress-track"><span [style.width.%]="levelDone(level)/25*100"></span></div>
      @for(unit of units;track unit){<section class="unit-section"><h3>{{unitName(unit)}}</h3>@for(item of items(level,unit);track item.id){<div class="lesson-row" [class.next-lesson]="nextLesson?.id===item.id"><label class="lesson-check"><input type="checkbox" [checked]="!!item.completed_at" (change)="toggle(item)"><span>Lição {{item.lesson}} @if(nextLesson?.id===item.id){<em>Próxima lição</em>}</span></label>@if(item.completed_at && features.ai){<button type="button" class="ai-cards-button" (click)="createCards(item)">Criar cartões desta lição</button>}</div>}</section>}
      <section class="unit-section"><h3>Teste de progresso</h3>@for(item of tests(level);track item.id){<label class="lesson-check"><input type="checkbox" [checked]="!!item.completed_at" (change)="toggle(item)"><span>Teste do nível {{level}}</span></label>}</section>
    }</section>}
    }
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
  readonly courseGoalCount = COURSE_GOAL_LESSON_COUNT;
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
  dailyGoal = 90;
  weeklySessionsGoal = 3;

  async ngOnInit() { await this.reload(); }

  async reload() {
    try {
      const data = await this.service.load();
      this.goal = data.goal;
      this.lessons = data.lessons;
      this.logs = data.logs;
      this.sessions = data.sessions;
      if (!this.goal) throw new Error('Rode supabase/course-progress.sql para preparar o acompanhamento.');
      this.dailyGoal = this.goal.daily_minutes_goal;
      this.weeklySessionsGoal = this.goal.weekly_conversation_goal;
      this.expandedLevel = this.currentLevel ?? 2;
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

  openSettings() { void this.router.navigate(['/settings']); }

  items(level: number, unit: number) { return this.lessons.filter(item => item.level === level && item.unit === unit && item.kind === 'lesson'); }
  tests(level: number) { return this.lessons.filter(item => item.level === level && item.kind === 'progress_test'); }
  levelDone(level: number) { return this.lessons.filter(item => item.level === level && item.completed_at).length; }
  get currentLevel() { return summarizeCourseProgress(this.lessons).currentLevel; }
  get courseProgress() { return summarizeCourseProgress(this.lessons); }
  get nextLesson() { return this.courseProgress.nextLesson; }
  get doneBeforeSeven() { return summarizeCourseProgress(this.lessons).completedLessons; }
  get doneItemsBeforeSeven() { return summarizeCourseProgress(this.lessons).completedLessons; }
  get courseProgressPercent() { return Math.min(100, Math.round(this.doneItemsBeforeSeven / this.courseGoalCount * 100)); }
  get debtCount() {
    if (!this.goalDate) return 0;
    const trackingStart = this.courseTrackingStartDate;
    const start = new Date(trackingStart + 'T12:00:00').getTime(), end = new Date(this.goalDate + 'T12:00:00').getTime();
    if (end <= start) return 0;
    const now = new Date(this.service.today() + 'T12:00:00').getTime();
    const alreadyDoneAtStart = this.lessons.filter(item =>
      item.kind === 'lesson' &&
      item.level >= 2 &&
      item.level <= 6 &&
      item.completed_at &&
      this.completedDate(item.completed_at) <= trackingStart,
    ).length;
    const elapsedFraction = Math.max(0, Math.min(1, (now - start) / (end - start)));
    const expectedByNow = alreadyDoneAtStart + Math.ceil(
      (this.courseGoalCount - alreadyDoneAtStart) * elapsedFraction,
    );
    return Math.max(0, expectedByNow - this.doneBeforeSeven);
  }
  get debtSuggestions() { return this.lessons.filter(item => item.level >= 2 && item.level <= 6 && item.kind === 'lesson' && !item.completed_at).slice(0, Math.min(3, this.debtCount)); }
  get goalDate() { return this.goal?.departure_date_confirmed ? this.goal.departure_date : ''; }
  get courseTrackingStartDate() {
    const dates = this.lessons.flatMap(item =>
      item.kind === 'lesson' && item.level >= 2 && item.level <= 6 && item.completed_at
        ? [this.completedDate(item.completed_at)]
        : [],
    )
      .filter(date => date <= this.service.today())
      .sort();
    return dates[0] ?? this.service.today();
  }
  private completedDate(value: string) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
  }
  get remainingLessons() { return Math.max(0, this.courseGoalCount - this.doneBeforeSeven); }
  get requiredLessonsPerWeek() { return this.daysToDeparture ? Math.ceil(this.remainingLessons * 7 / this.daysToDeparture) : this.remainingLessons ? null : 0; }
  get goalDateLabel() { return this.goalDate ? new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${this.goalDate}T12:00:00Z`)) : 'data não configurada'; }
  get daysToDeparture() { return this.goalDate ? Math.max(0, Math.ceil((new Date(this.goalDate + 'T12:00:00').getTime() - new Date(this.service.today() + 'T12:00:00').getTime()) / 86400000)) : 0; }
  get todayMinutes() { return this.logs.filter(item => item.log_date === this.service.today() && item.category !== 'class').reduce((total, item) => total + item.minutes, 0) + this.sessions.filter(item => item.session_date === this.service.today()).reduce((total, item) => total + item.minutes, 0); }
  get weeklyMinutes() { const start = this.service.weekStart(); return this.logs.filter(item => item.log_date >= start && item.category !== 'class').reduce((total, item) => total + item.minutes, 0) + this.sessions.filter(item => item.session_date >= start).reduce((total, item) => total + item.minutes, 0); }
  get weeklyGoal() { return this.goal?.weekly_minutes_goal ?? 420; }
  get totalMinutes() { return this.logs.filter(item => item.category !== 'class').reduce((total, item) => total + item.minutes, 0) + this.sessions.reduce((total, item) => total + item.minutes, 0); }
  get sessionsThisWeek() { return this.sessions.filter(item => item.session_date >= this.service.weekStart()).length; }
  hours(minutes: number) { return (minutes / 60).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
  get todayPercent() { return Math.min(100, Math.round(this.todayMinutes / this.dailyGoal * 100)); }
  get weeklyPercent() { return Math.min(100, Math.round(this.weeklyMinutes / this.weeklyGoal * 100)); }
  categoryTodayMinutes(key: string) { return this.logs.filter(item => item.category === key && item.log_date === this.service.today()).reduce((total, item) => total + item.minutes, 0) + (key === 'speaking' ? this.sessions.filter(item => item.session_date === this.service.today()).reduce((total, item) => total + item.minutes, 0) : 0); }
  categoryPercent(key: string) { const category = this.categories.find(item => item.key === key); return Math.min(100, Math.round(this.categoryTodayMinutes(key) / (category?.recommended ?? 1) * 100)); }
}
