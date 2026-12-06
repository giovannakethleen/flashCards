import { ChangeDetectorRef, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import {
  CourseProgressService,
  COURSE_GOAL_LESSON_COUNT,
  summarizeCourseProgress,
  type CourseLesson,
  type SpeakingSession,
  type TimeLog,
} from '../study-plan/course-progress.service';
import { StudyPlanService, type ActivityTimerState, type StudyActivity } from '../study-plan/study-plan.service';

type ActivityKey =
  | 'ef'
  | 'conversation'
  | 'video'
  | 'flashcards'
  | 'review'
  | 'reading'
  | 'minimum';

interface ActivityFront {
  key: ActivityKey;
  types: StudyActivity['activity_type'][];
  categories: string[];
}

const MINIMUM_DAY_NOTE = 'Dia mínimo de estudo (meta de 30 minutos)';

@Component({
  selector: 'app-dashboard-focus',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    @if (progressError) {
      <p class="error" role="alert">{{ progressError }}</p>
    }

    <section class="summary" aria-label="Resumo de estudo">
      <article>
        <span class="eyebrow">VIAGEM</span>
        <strong>{{ daysToDeparture === null ? '—' : daysToDeparture }}</strong>
        @if (daysToDeparture === null) {
          <a routerLink="/settings">Configurar data em Configurações</a>
        } @else {
          <span>dias até o embarque</span>
        }
      </article>
      <article>
        <span class="eyebrow">TEMPO NESTA SEMANA</span>
        <strong>{{ progressLoaded && !activitiesLoading && !activitiesError ? hours(weekMinutes) + ' h' : '—' }}</strong>
        <span>Tempo registrado de segunda a domingo</span>
      </article>
      <article class="lesson-pace">
        <span class="eyebrow">RITMO DAS LIÇÕES</span>
        @if (progressLoaded && courseProgress.hasLessonData) {
          <strong>{{ courseProgress.completedLessons }} / {{ courseGoalCount }}</strong>
          <span>
            @if (courseProgress.isComplete) {
              Próximo marco: nível 7 ·
            } @else if (courseProgress.currentLevel !== null) {
              Nível {{ courseProgress.currentLevel }} ·
            } @else {
              nível atual indisponível ·
            }
            @if (daysToDeparture === null) {
              <a routerLink="/settings">configure a viagem para calcular o ritmo</a>
            } @else if (neededPerWeek === null) {
              prazo da viagem encerrado
            } @else {
              {{ neededPerWeek }} lições por semana para a meta
            }
          </span>
          <small>Ritmo recente: {{ actualPerWeekLabel }} lições por semana</small>
        } @else if (progressLoaded) {
          <strong>Sem dados</strong>
          <span>As lições do curso ainda não estão carregadas.</span>
        } @else {
          <strong>—</strong>
          <span>Progresso indisponível.</span>
        }
      </article>
    </section>

    <section class="panel tasks" aria-labelledby="today-tasks-title">
      <header>
        <div>
          <p class="eyebrow">PLANO DE HOJE</p>
          <h2 id="today-tasks-title">Tarefas do dia</h2>
        </div>
        <a routerLink="/plano">Abrir Plano</a>
      </header>
      @if (completionError && !completionActivityId) { <p class="error" role="alert">{{ completionError }}</p> }
      @if (!activitiesLoading && activityTimer && !activeTimerActivity) {
        <p class="error" role="alert">
          Há um cronômetro salvo sem uma tarefa ativa correspondente.
          <button type="button" class="secondary-button" (click)="discardSavedActivityTimer()">Descartar sem registrar</button>
        </p>
      }
      @if (activitiesError) {
        <p class="error" role="alert">{{ activitiesError }}</p>
      } @else if (activitiesLoading) {
        <p class="muted" role="status">Carregando tarefas...</p>
      } @else if (todayActivities.length) {
        <div class="task-list">
          @for (activity of todayActivities; track activity.id) {
            <article class="task-row">
              <div class="task-copy">
                <strong>{{ activity.title }}</strong>
                <span>
                  {{ activityTypeLabel(activity.activity_type) }}
                  @if (activity.duration_minutes) { · {{ activity.duration_minutes }} min }
                  @if (activity.lesson_reference) { · {{ activity.lesson_reference }} }
                </span>
              </div>
              @if (activity.status === 'completed') {
                <span class="status done">
                  Concluída@if (activity.actual_duration_minutes) { · {{ activity.actual_duration_minutes }} min}
                  @if (activity.completion_note) { · {{ activity.completion_note }} }
                </span>
              } @else if (activity.status === 'skipped') {
                <span class="status">Pausada</span>
              } @else {
                <div class="task-actions">
                  @if (activityTimer?.activityId === activity.id) {
                    <span class="timer-running" role="status">{{ activityTimerLabel }}</span>
                    <button type="button" class="start-button" (click)="openCompletion(activity)">Encerrar e registrar</button>
                    <button type="button" class="secondary-button" (click)="discardActivityTimer(activity)">Descartar</button>
                  } @else {
                    <button type="button" class="start-button" (click)="startActivity(activity)">Começar</button>
                    <button type="button" class="secondary-button" (click)="openCompletion(activity)">Registrar</button>
                  }
                </div>
                @if (completionActivityId === activity.id) {
                  <form class="completion-form" (ngSubmit)="completeActivity(activity)">
                    <label>Tempo real (min)
                      <input type="number" name="completion-minutes" min="1" max="1440" required [readonly]="activityTimer?.activityId === activity.id && activityTimerCanMeasure" [(ngModel)]="completionMinutes">
                    </label>
                    <label>O que você praticou ou aprendeu? (opcional)
                      <textarea name="completion-note" maxlength="5000" rows="2" [(ngModel)]="completionNote"></textarea>
                    </label>
                    @if (completionError) { <p class="error" role="alert">{{ completionError }}</p> }
                    <div class="completion-actions">
                      <button type="submit" class="start-button" [disabled]="completionSaving">
                        {{ completionSaving ? 'Salvando...' : 'Concluir atividade' }}
                      </button>
                      <button type="button" class="secondary-button" (click)="cancelCompletion()">Cancelar</button>
                    </div>
                  </form>
                }
              }
            </article>
          }
        </div>
      } @else {
        <p class="empty-state">Nenhuma tarefa planejada para hoje. Adicione uma atividade no Plano.</p>
      }
    </section>

    <section class="panel minimum-day" aria-labelledby="minimum-day-title">
      <div>
        <p class="eyebrow">ROTINA SUSTENTÁVEL</p>
        <h2 id="minimum-day-title">Dia mínimo · 30 minutos</h2>
        <p class="muted">
          Faça uma sessão curta para manter o hábito. O tempo será registrado no seu progresso.
        </p>
        <div class="minimum-progress" role="progressbar"
          [attr.aria-valuenow]="minimumDayProgressMinutes"
          aria-valuemin="0"
          aria-valuemax="30"
          aria-label="Progresso do dia mínimo">
          <span [style.width.%]="minimumDayPercent"></span>
        </div>
        <small>{{ minimumDayProgressMinutes }} / 30 min registrados hoje</small>
      </div>
      <div class="minimum-actions">
        @if (minimumTimerActive) {
          @if (timerCannotBeRecorded) {
            <p class="error" role="alert">
              O cronômetro atravessou um dia ou passou de 24 horas. Descarte-o para evitar registrar tempo incorreto.
            </p>
            <button type="button" class="secondary-button" (click)="discardMinimumTimer()">
              Descartar sem registrar
            </button>
          } @else {
            <p role="status">{{ timerLabel }} em andamento</p>
            <button type="button" class="start-button" (click)="finishMinimumDay()" [disabled]="savingMinimumDay">
              {{ savingMinimumDay ? 'Registrando...' : 'Parar e registrar' }}
            </button>
          }
        } @else if (otherTimerActive) {
          <p class="error" role="alert">
            Há outro cronômetro salvo. Descarte-o antes de iniciar o dia mínimo.
          </p>
          <button type="button" class="secondary-button" (click)="discardMinimumTimer()">
            Descartar cronômetro salvo
          </button>
        } @else if (minimumDayProgressMinutes >= 30) {
          <strong class="done-message">Dia mínimo cumprido</strong>
        } @else {
          <button type="button" class="start-button" (click)="startMinimumDay()" [disabled]="!progressLoaded">
            Começar dia mínimo
          </button>
        }
      </div>
      @if (minimumMessage) { <p class="status-message" role="status">{{ minimumMessage }}</p> }
      @if (minimumError) { <p class="error" role="alert">{{ minimumError }}</p> }
    </section>
  `,
  styles: [
    `
      :host { display: grid; gap: 14px; color: #e5e7eb; }
      h2, p { margin-top: 0; }
      .eyebrow { margin: 0; color: #8da3bc; font-size: .68rem; font-weight: 800; letter-spacing: .12em; }
      .summary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
      .summary article, .panel {
        min-width: 0; padding: 16px; border: 1px solid #263754; border-radius: 14px;
        background: #111b2d;
      }
      .summary article { display: grid; gap: 8px; align-content: start; }
      .summary strong { font-size: 1.65rem; }
      .summary article > span:last-of-type, .muted, .task-copy span, .summary small { color: #9fb2cb; }
      .summary a { color: #75ddf4; font-size: .82rem; }
      .lesson-pace strong { font-size: 1.35rem; }
      .lesson-pace small { font-size: .75rem; }
      .panel > header { display: flex; justify-content: space-between; gap: 12px; align-items: center; }
      .panel > header h2, .minimum-day h2 { margin: 4px 0 0; font-size: 1.1rem; }
      a { color: #7dd3fc; text-decoration: none; }
      a:hover { color: #bae6fd; }
      .task-list { display: grid; gap: 8px; margin-top: 12px; }
      .task-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 12px; padding: 10px 0; border-top: 1px solid #263754; }
      .task-copy { display: grid; min-width: 0; gap: 4px; }
      .task-copy strong, .task-copy span { overflow-wrap: anywhere; }
      .task-copy span { font-size: .8rem; }
      .start-button {
        display: inline-flex; min-height: 38px; flex: none; align-items: center; justify-content: center;
        padding: 0 14px; border: 1px solid #0e7490; border-radius: 9px; background: #0e7490;
        color: #ecfeff; font: inherit; font-size: .82rem; font-weight: 750; cursor: pointer;
      }
      .start-button:hover:not(:disabled) { background: #0891b2; }
      .start-button:disabled { opacity: .6; cursor: wait; }
      .task-actions, .completion-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
      .completion-form { grid-column: 1 / -1; min-width: 0; }
      .secondary-button { min-height: 38px; padding: 0 12px; border: 1px solid #36506e; border-radius: 9px; background: #182438; color: #dbeafe; font: inherit; font-size: .8rem; cursor: pointer; }
      .timer-running { color: #a7f3d0; font-size: .8rem; font-variant-numeric: tabular-nums; }
      .completion-form { display: grid; flex: 1 0 100%; gap: 10px; padding: 12px; border-radius: 10px; background: #15243a; }
      .completion-form label { display: grid; gap: 5px; color: #b8c9dd; font-size: .8rem; }
      .completion-form input, .completion-form textarea { width: 100%; box-sizing: border-box; padding: 9px; border: 1px solid #36506e; border-radius: 8px; background: #0b1423; color: #e5e7eb; font: inherit; }
      .completion-form textarea { resize: vertical; }
      .completion-form .error { margin: 0; }
      .status { color: #cbd5e1; font-size: .8rem; }
      .status.done, .done-message { color: #6ee7b7; }
      .empty-state { margin: 12px 0 0; color: #9fb2cb; }
      .minimum-day { display: flex; align-items: center; justify-content: space-between; gap: 18px; }
      .minimum-day > div:first-child { flex: 1; }
      .minimum-day .muted { margin: 8px 0; }
      .minimum-progress { height: 8px; overflow: hidden; margin: 12px 0 6px; border-radius: 8px; background: #263754; }
      .minimum-progress span { display: block; height: 100%; border-radius: inherit; background: #34d399; transition: width .2s ease; }
      .minimum-day small, .minimum-actions p { color: #9fb2cb; }
      .minimum-actions { display: grid; justify-items: end; gap: 8px; }
      .minimum-actions p { margin: 0; }
      .status-message { margin: 10px 0 0; color: #a7f3d0; font-size: .85rem; }
      .error { margin: 0; padding: 10px 12px; border-radius: 9px; background: #3b2028; color: #fecaca; }
      @media (max-width: 700px) {
        .summary { grid-template-columns: 1fr; }
        .summary article { grid-template-columns: 1fr; }
        .minimum-day { align-items: stretch; flex-direction: column; }
        .minimum-actions { justify-items: stretch; }
      }
      @media (max-width: 420px) {
        .task-row { grid-template-columns: minmax(0, 1fr); align-items: start; }
        .task-actions, .completion-actions { width: 100%; }
        .task-actions > button, .completion-actions > button { flex: 1 1 auto; }
      }
    `,
  ],
})
export class DashboardFocusComponent implements OnInit, OnDestroy {
  private readonly progress = inject(CourseProgressService);
  private readonly plan = inject(StudyPlanService);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);
  readonly courseGoalCount = COURSE_GOAL_LESSON_COUNT;

  today = '';
  daysToDeparture: number | null = null;
  lessons: CourseLesson[] = [];
  logs: TimeLog[] = [];
  sessions: SpeakingSession[] = [];
  activities: StudyActivity[] = [];
  progressError = '';
  activitiesError = '';
  minimumError = '';
  minimumMessage = '';
  activitiesLoading = true;
  progressLoaded = false;
  savingMinimumDay = false;
  minimumTimerActive = false;
  otherTimerActive = false;
  timerStartedAt = 0;
  activityTimer: ActivityTimerState | null = null;
  completionActivityId = '';
  completionMinutes: number | null = null;
  completionNote = '';
  completionError = '';
  completionSaving = false;
  private timerInterval: ReturnType<typeof setInterval> | null = null;

  private readonly fronts: ActivityFront[] = [
    { key: 'ef', types: ['study_lesson'], categories: ['lesson'] },
    { key: 'conversation', types: ['conversation_class'], categories: ['speaking'] },
    { key: 'video', types: ['watch_video', 'write_english'], categories: ['listening', 'writing'] },
    { key: 'flashcards', types: ['flashcard_review'], categories: ['flashcards'] },
    { key: 'review', types: ['ef_review'], categories: [] },
    { key: 'reading', types: [], categories: ['reading', 'notes'] },
    { key: 'minimum', types: [], categories: ['minimum_day'] },
  ];

  async ngOnInit() {
    this.today = this.progress.today();
    this.refreshMinimumTimer();
    this.refreshActivityTimer();
    this.timerInterval = setInterval(() => {
      this.refreshMinimumTimer();
      this.refreshActivityTimer();
      this.cdr.markForCheck();
    }, 1000);
    await Promise.all([this.loadProgress(), this.loadActivities()]);
  }

  ngOnDestroy() {
    if (this.timerInterval) clearInterval(this.timerInterval);
  }

  get courseProgress() {
    return summarizeCourseProgress(this.lessons);
  }

  get weekMinutes() {
    const start = this.weekStart(this.today);
    return Array.from({ length: 7 }, (_, index) =>
      this.actualOn(this.dateOffset(start, index)),
    ).reduce((sum, minutes) => sum + minutes, 0);
  }

  get todayActivities() {
    return this.activities.filter((activity) => activity.starts_on === this.today);
  }

  get activeTimerActivity() {
    const activity = this.activities.find((item) => item.id === this.activityTimer?.activityId);
    return activity && !['completed', 'skipped'].includes(activity.status) ? activity : null;
  }

  get neededPerWeek(): number | null {
    if (this.daysToDeparture === null || this.daysToDeparture === 0) return null;
    const remaining = Math.max(0, this.courseGoalCount - this.courseProgress.completedLessons);
    return Math.ceil(remaining / (this.daysToDeparture / 7));
  }

  get actualPerWeekLabel() {
    if (!this.courseProgress.hasLessonData) return '—';
    const since = Date.now() - 14 * 24 * 60 * 60 * 1000;
    const recent = this.lessons.filter(
      (lesson) =>
        lesson.kind === 'lesson' &&
        lesson.level >= 2 &&
        lesson.level <= 6 &&
        lesson.completed_at !== null &&
        Date.parse(lesson.completed_at) >= since,
    ).length;
    return (recent / 2).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  }

  get minimumDayProgressMinutes() {
    const timerMinutes = this.minimumTimerActive
      ? Math.floor(Math.max(0, Date.now() - this.timerStartedAt) / 60000)
      : 0;
    return Math.min(30, this.actualOn(this.today) + timerMinutes);
  }

  get minimumDayPercent() {
    return Math.min(100, Math.round((this.minimumDayProgressMinutes / 30) * 100));
  }

  get timerLabel() {
    const seconds = Math.max(0, Math.floor((Date.now() - this.timerStartedAt) / 1000));
    return `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, '0')} s`;
  }

  get activityTimerLabel() {
    if (!this.activityTimer) return '';
    const seconds = Math.max(0, Math.floor((Date.now() - this.activityTimer.startedAt) / 1000));
    return `Em andamento · ${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, '0')} s`;
  }

  get activityTimerCanMeasure() {
    if (!this.activityTimer) return false;
    const timerDate = this.timerDate(this.activityTimer.startedAt);
    const elapsed = Date.now() - this.activityTimer.startedAt;
    return timerDate === this.today && elapsed >= 0 && elapsed <= 1440 * 60000;
  }

  get timerCannotBeRecorded() {
    if (!this.minimumTimerActive) return false;
    const timerDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
    }).format(new Date(this.timerStartedAt));
    const elapsedMinutes = (Date.now() - this.timerStartedAt) / 60000;
    return timerDate !== this.today || elapsedMinutes > 1440;
  }

  hours(minutes: number) {
    return (minutes / 60).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  }

  activityTypeLabel(type: StudyActivity['activity_type']) {
    const labels: Record<StudyActivity['activity_type'], string> = {
      study_lesson: 'Lição do curso',
      flashcard_review: 'Revisão de cartões',
      watch_video: 'Vídeo em inglês',
      write_english: 'Escrita em inglês',
      conversation_class: 'Conversação',
      ef_review: 'Revisão EF',
    };
    return labels[type];
  }

  activityRoute(activity: StudyActivity): string[] {
    switch (activity.activity_type) {
      case 'flashcard_review':
        return ['/review'];
      case 'conversation_class':
        return ['/speaking'];
      case 'study_lesson':
        return ['/plano'];
      case 'ef_review':
        return ['/quiz'];
      case 'watch_video':
      case 'write_english':
        return ['/plano'];
    }
  }

  startActivity(activity: StudyActivity) {
    this.completionError = '';
    if (this.progress.readTimer()) {
      this.completionError = 'Encerre ou descarte o cronômetro atual antes de iniciar esta tarefa.';
      return;
    }
    try {
      this.plan.startActivityTimer(activity.id);
      this.refreshActivityTimer();
      void this.router.navigate(this.activityRoute(activity));
    } catch (error) {
      this.completionError = error instanceof Error ? error.message : 'Não foi possível iniciar o cronômetro.';
    }
  }

  openCompletion(activity: StudyActivity) {
    this.completionActivityId = activity.id;
    this.completionError = '';
    this.completionNote = activity.completion_note ?? '';
    const timer = this.plan.readActivityTimer();
    if (timer?.activityId === activity.id) {
      const startedDate = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date(timer.startedAt));
      const elapsedMinutes = Math.round((Date.now() - timer.startedAt) / 60000);
      if (startedDate !== this.today || elapsedMinutes > 1440 || elapsedMinutes < 0) {
        this.completionMinutes = null;
        this.completionError = 'O cronômetro atravessou um dia ou passou de 24 horas. Informe o tempo real manualmente.';
      } else {
        this.completionMinutes = Math.max(1, elapsedMinutes);
      }
    } else {
      this.completionMinutes = activity.actual_duration_minutes;
    }
  }

  cancelCompletion() {
    this.completionActivityId = '';
    this.completionMinutes = null;
    this.completionNote = '';
    this.completionError = '';
  }

  async completeActivity(activity: StudyActivity) {
    const minutes = Number(this.completionMinutes);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
      this.completionError = 'Informe o tempo real entre 1 e 1440 minutos.';
      return;
    }
    if (this.completionSaving) return;
    this.completionSaving = true;
    this.completionError = '';
    try {
      await this.plan.completeActivity(activity.id, minutes, this.completionNote);
      this.plan.clearActivityTimer(activity.id);
      this.cancelCompletion();
      await Promise.all([this.loadActivities(), this.loadProgress()]);
    } catch (error) {
      this.completionError = error instanceof Error ? error.message : 'Não foi possível concluir a atividade.';
    } finally {
      this.completionSaving = false;
      this.cdr.markForCheck();
    }
  }

  discardActivityTimer(activity: StudyActivity) {
    if (!window.confirm('Descartar o cronômetro desta tarefa sem registrar o tempo?')) return;
    this.plan.clearActivityTimer(activity.id);
    this.refreshActivityTimer();
    this.completionError = '';
  }

  discardSavedActivityTimer() {
    if (!window.confirm('Descartar este cronômetro salvo sem registrar o tempo?')) return;
    this.plan.clearActivityTimer();
    this.refreshActivityTimer();
  }

  async startMinimumDay() {
    this.minimumError = '';
    this.minimumMessage = '';
    if (!this.progressLoaded) {
      this.minimumError = 'O progresso do curso ainda não foi carregado.';
      return;
    }
    if (this.actualOn(this.today) >= 30) {
      this.minimumMessage = 'Você já cumpriu os 30 minutos de estudo de hoje.';
      return;
    }
    const currentTimer = this.progress.readTimer();
    if (this.plan.readActivityTimer()) {
      this.minimumError = 'Encerre ou descarte o cronômetro da tarefa antes de iniciar o dia mínimo.';
      return;
    }
    if (currentTimer) {
      if (currentTimer.notes === MINIMUM_DAY_NOTE) {
        this.minimumTimerActive = true;
        this.timerStartedAt = currentTimer.startedAt;
        return;
      }
      this.minimumError = 'Já existe outro cronômetro em andamento. Encerre-o antes de iniciar o dia mínimo.';
      return;
    }
    try {
      this.progress.startTimer({
        category: 'minimum_day',
        kind: 'ai',
        notes: MINIMUM_DAY_NOTE,
      });
      this.refreshMinimumTimer();
      this.minimumMessage = 'Cronômetro iniciado. Volte aqui para registrar sua sessão.';
    } catch (error) {
      this.minimumError =
        error instanceof Error ? error.message : 'Não foi possível iniciar o dia mínimo.';
    }
  }

  async finishMinimumDay() {
    if (this.savingMinimumDay || !this.minimumTimerActive) return;
    this.minimumError = '';
    if (this.timerCannotBeRecorded) {
      this.minimumError = 'O cronômetro não pode ser registrado porque atravessou um dia ou excedeu 24 horas.';
      return;
    }
    this.savingMinimumDay = true;
    const minutes = Math.max(1, Math.floor((Date.now() - this.timerStartedAt) / 60000));
    const completedToday = this.actualOn(this.today) + minutes >= 30;
    try {
      await this.progress.logTime('minimum_day', minutes, MINIMUM_DAY_NOTE);
      this.progress.stopTimer();
      this.minimumTimerActive = false;
      this.otherTimerActive = false;
      this.timerStartedAt = 0;
      this.minimumMessage = completedToday
        ? 'Dia mínimo registrado. Boa consistência!'
        : `Sessão de ${minutes} min registrada. Você ainda pode completar os 30 minutos hoje.`;
      await this.loadProgress();
    } catch (error) {
      this.minimumError =
        error instanceof Error ? error.message : 'Não foi possível registrar o tempo estudado.';
    } finally {
      this.savingMinimumDay = false;
      this.cdr.markForCheck();
    }
  }

  discardMinimumTimer() {
    if (!window.confirm('Descartar este cronômetro sem registrar o tempo?')) return;
    try {
      this.progress.clearTimer();
      this.minimumTimerActive = false;
      this.otherTimerActive = false;
      this.timerStartedAt = 0;
      this.minimumError = '';
      this.minimumMessage = 'Cronômetro descartado; nenhum tempo foi registrado.';
    } catch (error) {
      this.minimumError =
        error instanceof Error ? error.message : 'Não foi possível descartar o cronômetro.';
    }
  }

  private async loadProgress() {
    this.progressError = '';
    this.progressLoaded = false;
    try {
      const data = await this.progress.load();
      this.lessons = data.lessons;
      this.logs = data.logs;
      this.sessions = data.sessions;
      this.progressLoaded = true;
      this.daysToDeparture =
        data.goal?.departure_date_confirmed && data.goal.departure_date
          ? Math.max(
              0,
              Math.ceil(
                (new Date(`${data.goal.departure_date}T12:00:00`).getTime() -
                  new Date(`${this.today}T12:00:00`).getTime()) /
                  86400000,
              ),
            )
          : null;
    } catch (error) {
      this.progressError =
        error instanceof Error ? error.message : 'Não foi possível carregar o progresso do curso.';
    } finally {
      this.cdr.markForCheck();
    }
  }

  private async loadActivities() {
    this.activitiesLoading = true;
    this.activitiesError = '';
    const start = this.weekStart(this.today);
    try {
      this.activities = await this.plan.listActivities(start, this.dateOffset(start, 6));
    } catch (error) {
      this.activitiesError =
        error instanceof Error ? error.message : 'Não foi possível carregar as tarefas do Plano.';
    } finally {
      this.activitiesLoading = false;
      this.cdr.markForCheck();
    }
  }

  private refreshMinimumTimer() {
    const timer = this.progress.readTimer();
    if (timer?.notes === MINIMUM_DAY_NOTE) {
      this.minimumTimerActive = true;
      this.otherTimerActive = false;
      this.timerStartedAt = timer.startedAt;
    } else {
      this.minimumTimerActive = false;
      this.otherTimerActive = timer !== null;
      this.timerStartedAt = 0;
    }
  }

  private refreshActivityTimer() {
    this.activityTimer = this.plan.readActivityTimer();
    if (this.activityTimer?.activityId !== this.completionActivityId || !this.completionActivityId) return;
    if (this.activityTimerCanMeasure) {
      this.completionMinutes = Math.max(1, Math.round((Date.now() - this.activityTimer.startedAt) / 60000));
      if (this.completionError.startsWith('O cronômetro atravessou um dia')) this.completionError = '';
    } else {
      this.completionMinutes = null;
      this.completionError = 'O cronômetro atravessou um dia ou passou de 24 horas. Informe o tempo real manualmente.';
    }
  }

  private timerDate(startedAt: number) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(startedAt));
  }

  private actualOn(date: string) {
    return this.fronts.reduce((sum, front) => sum + this.actualByFront(date, front), 0);
  }

  private actualByFront(date: string, front: ActivityFront) {
    const planned = this.activities
      .filter(
        (activity) =>
          activity.starts_on === date &&
          front.types.includes(activity.activity_type) &&
          activity.status === 'completed' &&
          activity.actual_duration_minutes !== null,
      )
      .reduce((sum, activity) => sum + (activity.actual_duration_minutes ?? 0), 0);
    if (planned) return planned;

    if (front.key === 'conversation') {
      const sessions = this.sessions
        .filter((session) => session.session_date === date)
        .reduce((sum, session) => sum + session.minutes, 0);
      if (sessions) return sessions;
    }

    return this.logs
      .filter((log) => log.log_date === date && front.categories.includes(log.category))
      .reduce((sum, log) => sum + log.minutes, 0);
  }

  private weekStart(date: string) {
    const value = new Date(`${date}T12:00:00`);
    value.setDate(value.getDate() - ((value.getDay() + 6) % 7));
    return this.formatDate(value);
  }

  private dateOffset(date: string, offset: number) {
    const value = new Date(`${date}T12:00:00`);
    value.setDate(value.getDate() + offset);
    return this.formatDate(value);
  }

  private formatDate(date: Date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
}
