import { ChangeDetectorRef, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { StudyPlanCalendar, type CalendarView, type CalendarDay } from './study-plan-calendar';
import { MyCourseComponent } from './my-course';
import {
  CourseProgressService,
  COURSE_GOAL_LESSON_COUNT,
  summarizeCourseProgress,
  type CourseLesson,
  type Goal,
} from './course-progress.service';
import { features } from '../core/features';

import { Router } from '@angular/router';


import { CardService, type DailyActivity } from '../cards/card.service';
import {
  StudyPlanService,
  type ScheduledReview,
  type StudyActivity,
  type StudyActivityInput,
  type StudyActivityStatus,
  type StudyActivityType,
} from './study-plan.service';

interface ActivityForm {
  title: string;
  activity_type: StudyActivityType;
  starts_on: string;
  start_time: string;
  duration_minutes: number | null;
  actual_duration_minutes: number | null;
  lesson_reference: string;
  plan_name: string;
  course_lesson_id: string;
}

type CalendarSourceState = 'loading' | 'ready' | 'empty' | 'error';

@Component({
  selector: 'app-study-plan',
  standalone: true,
  imports: [FormsModule, MyCourseComponent],
  templateUrl: './study-plan.html',
})
export class StudyPlanComponent implements OnInit, OnDestroy {
  readonly features = features;
  readonly courseProgress = inject(CourseProgressService);
  private readonly calendar = inject(StudyPlanCalendar);
  readonly calendarWeekdayNames = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
  readonly activityTypes: Array<{ value: StudyActivityType; label: string }> = [
    { value: 'study_lesson', label: 'Estudar unidade ou lição' },
    { value: 'ef_review', label: 'Revisão ativa do conteúdo EF' },
    { value: 'flashcard_review', label: 'Revisar flashcards' },
    { value: 'watch_video', label: 'Assistir a vídeos' },
    { value: 'write_english', label: 'Escrever em inglês' },
    { value: 'conversation_class', label: 'Aula de conversação' },
  ];
  readonly quickActivityTypes = this.activityTypes.filter((type) => type.value !== 'study_lesson');

  view: CalendarView = 'week';
  courseLessons: CourseLesson[] = [];
  courseGoal: Goal | null = null;
  courseProgressError = '';
  courseLoading = true;
  courseExpanded = false;
  openActionMenuId = '';
  selectedDate = this.courseProgress.today();
  displayedDate = this.calendar.parseDate(this.selectedDate);
  activities: StudyActivity[] = [];
  activityTitleSuggestions: string[] = [];
  activitySuggestionsOpen = false;
  scheduledReviews: ScheduledReview[] = [];
  dailyActivity: DailyActivity[] = [];
  loading = true;
  calendarSourceStates: Record<'activities' | 'reviews' | 'cards', CalendarSourceState> = {
    activities: 'loading',
    reviews: 'loading',
    cards: 'loading',
  };
  calendarSourceErrors: Record<'activities' | 'reviews' | 'cards', string> = {
    activities: '',
    reviews: '',
    cards: '',
  };
  saving = false;
  errorMessage = '';
  formError = '';
  formOpen = false;
  editingId = '';
  editingCompletedActivity = false;
  periodLabel = '';
  monthDays: Array<CalendarDay | null> = [];
  weekDays: CalendarDay[] = [];
  form: ActivityForm = this.emptyForm();
  quickLogMinutes = 30;
  quickLessonId = '';
  quickLoggingType: StudyActivityType | '' = '';
  quickLogError = '';
  quickLogMessage = '';
  activityPendingDelete: StudyActivity | null = null;
  dropTargetDate = '';
  private draggedActivity: StudyActivity | null = null;
  dayNoteContent = '';
  dayNoteStatus = '';
  private dayNoteTimer: ReturnType<typeof setTimeout> | null = null;
  constructor(
    private readonly service: StudyPlanService,
    private readonly cardService: CardService,
    private readonly router: Router,
    private readonly changeDetector: ChangeDetectorRef,
  ) {}

  async ngOnInit() {
    void this.loadActivityTitleSuggestions();
    await this.loadCourseLessons();
    await this.loadCalendar();
  }

  private async loadActivityTitleSuggestions() {
    try {
      this.activityTitleSuggestions = await this.service.listActivityTitles();
      this.changeDetector.markForCheck();
    } catch {
      // Keep the title field editable if saved suggestions are unavailable.
    }
  }

  ngOnDestroy() { if (this.dayNoteTimer) this.flushDayNote(); }

  async loadCalendar() {
    this.loading = true;
    this.errorMessage = '';
    this.calendarSourceStates = { activities: 'loading', reviews: 'loading', cards: 'loading' };
    this.calendarSourceErrors = { activities: '', reviews: '', cards: '' };
    this.updateCalendarDays();
    void this.loadDayNote(this.selectedDate);

    try {
      const { start, endExclusive } = this.calendar.visibleRange(this.view, this.displayedDate);
      const startDate = this.calendar.formatDate(start);
      const endDate = this.calendar.formatDate(new Date(endExclusive.getTime() - 86400000));
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const [activities, reviews, dailyActivity] = await Promise.all([
        this.loadCalendarSource('activities', 'Atividades do plano', () => this.service.listActivities(startDate, endDate)),
        this.loadCalendarSource('reviews', 'Revisões previstas', () => this.service.listScheduledReviews(start, endExclusive)),
        this.loadCalendarSource('cards', 'Histórico de cartões', () => this.cardService.getActivityCalendar(startDate, endDate, timeZone)),
      ]);
      this.activities = activities;
      this.scheduledReviews = reviews;
      this.dailyActivity = dailyActivity;
    } catch (error) {
      this.errorMessage = this.errorText(error);
    } finally {
      this.loading = false;
      this.changeDetector.markForCheck();
    }
  }

  private async loadCalendarSource<T>(
    key: 'activities' | 'reviews' | 'cards',
    label: string,
    load: () => Promise<T[]>,
  ): Promise<T[]> {
    try {
      const items = await this.withTimeout(load(), label);
      this.calendarSourceStates[key] = items.length ? 'ready' : 'empty';
      return items;
    } catch (error) {
      this.calendarSourceStates[key] = 'error';
      this.calendarSourceErrors[key] = this.errorText(error);
      return [];
    } finally {
      this.changeDetector.markForCheck();
    }
  }

  private withTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`${label} demorou mais de 15 segundos para responder.`)), 15000);
      promise.then(
        value => { clearTimeout(timeout); resolve(value); },
        error => { clearTimeout(timeout); reject(error); },
      );
    });
  }

  private updateCalendarDays() {
    const grid = this.calendar.buildGrid(this.view, this.displayedDate, this.selectedDate);
    this.periodLabel = grid.periodLabel;
    this.monthDays = grid.monthDays;
    this.weekDays = grid.weekDays;
  }
  setView(view: CalendarView) {
    this.view = view;
    void this.loadCalendar();
  }

  async loadCourseLessons() {
    this.courseLoading = true;
    this.courseProgressError = '';
    try {
      const data = await this.courseProgress.load();
      this.courseLessons = data.lessons;
      this.courseGoal = data.goal;
      if (!this.quickLessons.some((lesson) => lesson.id === this.quickLessonId)) {
        this.quickLessonId = this.nextCourseLesson?.id ?? '';
      }
      if (!data.goal) this.courseProgressError = 'A meta do curso não foi encontrada. Rode supabase/course-progress.sql no SQL Editor.';
    } catch (error) {
      this.courseProgressError = error instanceof Error ? error.message : 'Não foi possível carregar as lições.';
    } finally {
      this.courseLoading = false;
      this.changeDetector.markForCheck();
    }
  }

  get courseProgressSummary() { return summarizeCourseProgress(this.courseLessons); }
  get nextCourseLesson() { return this.courseProgressSummary.nextLesson; }
  get quickLessons() {
    return this.courseLessons.filter(
      (lesson) =>
        lesson.kind === 'lesson' &&
        lesson.level >= 2 &&
        lesson.level <= 6 &&
        (!lesson.completed_at || this.selectedDate < this.courseProgress.today()),
    );
  }
  get selectedQuickLesson() {
    return this.quickLessons.find((lesson) => lesson.id === this.quickLessonId) ?? this.nextCourseLesson;
  }
  get canQuickLogSelectedDate() {
    return this.selectedDate <= this.courseProgress.today();
  }
  get levelMilestones() {
    const milestones: Array<{ level: number; date: string }> = [];
    const pending = this.courseLessons
      .filter(item => item.kind === 'lesson' && item.level >= 2 && item.level <= 6 && !item.completed_at)
      .sort((a, b) => a.level - b.level || (a.kind === 'progress_test' ? 1 : 0) - (b.kind === 'progress_test' ? 1 : 0) || a.unit - b.unit || a.lesson - b.lesson);
    const departureDate = this.courseGoal?.departure_date_confirmed
      ? this.courseGoal.departure_date
      : '';
    if (!pending.length || !departureDate) return milestones;

    const start = this.calendar.parseDate(this.courseProgress.today());
    const weekdays: string[] = [];
    for (let offset = 0; ; offset++) {
      const date = this.calendar.addDays(start, offset);
      const dateString = this.calendar.formatDate(date);
      if (dateString > departureDate) break;
      const weekday = date.getDay();
      if (weekday >= 1 && weekday <= 5) weekdays.push(dateString);
    }
    if (!weekdays.length) return milestones;

    let completedSlots = 0;
    for (const level of [2, 3, 4, 5, 6]) {
      completedSlots += pending.filter(item => item.level === level).length;
      if (!completedSlots) continue;
      const weekdayIndex = Math.min(
        weekdays.length - 1,
        Math.ceil(completedSlots * weekdays.length / pending.length) - 1,
      );
      const date = weekdays[weekdayIndex];
      milestones.push({ level, date });
    }
    return milestones;
  }
  get currentCourseLevel() { return this.courseProgressSummary.currentLevel; }
  get completedCourseLessons() { return this.courseProgressSummary.completedLessons; }
  get courseProgressPercent() { return Math.min(100, Math.round(this.completedCourseLessons / COURSE_GOAL_LESSON_COUNT * 100)); }
  courseLessonName(item: CourseLesson) { return `Nível ${item.level} · Unidade ${item.unit} · Lição ${item.lesson}`; }
  selectCourseLesson(id: string) {
    const item = this.courseLessons.find(lesson => lesson.id === id);
    if (item) { this.form.title = this.courseLessonName(item); this.form.lesson_reference = `EF ${item.level}.${item.unit}.${item.lesson}`; }
  }
  activityTitle(activity: StudyActivity) { const lesson = this.courseLessons.find(item => item.id === activity.course_lesson_id); return lesson ? (lesson.kind === 'progress_test' ? `Teste de progresso — Nível ${lesson.level}` : this.courseLessonName(lesson)) : activity.title; }
  milestonesOn(date: string) { return this.levelMilestones.filter(item => item.date === date); }
  openSettings() { void this.router.navigate(['/settings']); }

  async completeCourseLesson(item: CourseLesson) {
    try {
      await this.courseProgress.toggleLesson(item);
      item.completed_at = item.completed_at ? null : new Date().toISOString();
      await this.loadCalendar();
      await this.loadCourseLessons();
    } catch (error) { this.errorMessage = error instanceof Error ? error.message : 'Não foi possível atualizar a lição.'; }
  }

  isQuickActivityCompleted(type: StudyActivityType) {
    return this.activitiesOn(this.selectedDate).some(
      (activity) => activity.activity_type === type && activity.status === 'completed',
    );
  }

  adjustQuickLogMinutes(change: number) {
    const current = Number(this.quickLogMinutes) || 30;
    this.quickLogMinutes = Math.max(1, Math.min(1440, current + change));
  }

  async logQuickActivity(type: StudyActivityType) {
    if (!this.canQuickLogSelectedDate || this.saving) return;
    const minutes = Number(this.quickLogMinutes);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
      this.quickLogError = 'Informe um tempo entre 1 e 1.440 minutos.';
      this.quickLogMessage = '';
      return;
    }

    const lesson = type === 'study_lesson' ? this.selectedQuickLesson : null;
    if (type === 'study_lesson' && !lesson) {
      this.quickLogError = 'Não há lições pendentes do curso para registrar.';
      this.quickLogMessage = '';
      return;
    }
    if (this.isQuickActivityCompleted(type)) return;

    const existing = this.activitiesOn(this.selectedDate).find(
      (activity) =>
        activity.activity_type === type &&
        activity.status !== 'completed' &&
        (type !== 'study_lesson' || activity.course_lesson_id === lesson?.id),
    );
    const title = lesson
      ? this.courseLessonName(lesson)
      : this.quickActivityTitle(type);
    const activity: StudyActivityInput = {
      title,
      activity_type: type,
      starts_on: this.selectedDate,
      start_time: null,
      duration_minutes: minutes,
      actual_duration_minutes: null,
      lesson_reference: lesson ? `EF ${lesson.level}.${lesson.unit}.${lesson.lesson}` : null,
      plan_name: existing?.plan_name ?? 'Registro diário',
      course_lesson_id: lesson?.id ?? null,
      status: existing?.status ?? 'planned',
    };

    this.saving = true;
    this.quickLoggingType = type;
    this.quickLogError = '';
    this.quickLogMessage = '';
    try {
      const activityId = existing?.id ?? await this.service.createActivity(activity);
      await this.service.completeActivity(activityId, minutes);
      await this.service.syncCompletedActivity(
        { ...activity, status: 'completed', actual_duration_minutes: minutes },
        activityId,
      );
      this.quickLogMessage = `${title} registrada${type === 'study_lesson' ? ' e lição concluída' : ''}.`;
      if (type === 'study_lesson') this.quickLessonId = '';
      await this.loadCalendar();
      if (type === 'study_lesson') await this.loadCourseLessons();
    } catch (error) {
      this.quickLogError = this.errorText(error);
      await this.loadCalendar();
    } finally {
      this.saving = false;
      this.quickLoggingType = '';
      this.changeDetector.markForCheck();
    }
  }

  private quickActivityTitle(type: StudyActivityType) {
    const titles: Partial<Record<StudyActivityType, string>> = {
      ef_review: 'Revisão ativa do conteúdo EF',
      flashcard_review: 'Revisar flashcards',
      watch_video: 'Assistir a vídeos em inglês',
      write_english: 'Escrever em inglês',
      conversation_class: 'Prática de conversação',
    };
    return titles[type] ?? this.activityTypeLabel(type);
  }

  private clearQuickLogFeedback() {
    this.quickLogError = '';
    this.quickLogMessage = '';
  }

  async onCourseLessonChanged() { await this.loadCourseLessons(); await this.loadCalendar(); }

  movePeriod(offset: -1 | 1) {
    this.flushDayNote();
    this.clearQuickLogFeedback();
    if (this.view === 'month') {
      this.displayedDate = new Date(
        this.displayedDate.getFullYear(),
        this.displayedDate.getMonth() + offset,
        1,
      );
    } else if (this.view === 'week') {
      this.displayedDate = this.calendar.addDays(this.displayedDate, offset * 7);
    } else {
      this.displayedDate = this.calendar.addDays(this.displayedDate, offset);
    }
    this.selectedDate = this.calendar.formatDate(this.displayedDate);
    this.closeForm();
    void this.loadCalendar();
  }

  goToToday() {
    this.flushDayNote();
    this.clearQuickLogFeedback();
    this.selectedDate = this.courseProgress.today();
    this.displayedDate = this.calendar.parseDate(this.selectedDate);
    this.closeForm();
    void this.loadCalendar();
  }

  startActivityDrag(event: DragEvent, activity: StudyActivity) {
    if (activity.status !== 'planned' && activity.status !== 'unrecorded') {
      event.preventDefault();
      return;
    }
    this.draggedActivity = activity;
    event.dataTransfer?.setData('text/plain', activity.id);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
    }
  }

  allowActivityDrop(event: DragEvent, date: string) {
    if (!this.draggedActivity || this.draggedActivity.starts_on === date) {
      return;
    }
    event.preventDefault();
    this.dropTargetDate = date;
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
  }

  clearDropTarget(date: string) {
    if (this.dropTargetDate === date) {
      this.dropTargetDate = '';
    }
  }

  async dropActivity(event: DragEvent, date: string) {
    event.preventDefault();
    const activity = this.draggedActivity;
    this.draggedActivity = null;
    this.dropTargetDate = '';
    if (!activity || activity.starts_on === date) {
      return;
    }

    this.saving = true;
    this.errorMessage = '';
    try {
      await this.service.saveActivity({ ...activity, starts_on: date }, activity.id);
      this.flushDayNote();
      this.selectedDate = date;
      this.displayedDate = this.calendar.startOfDay(new Date(`${date}T00:00:00`));
      await this.loadCalendar();
    } catch (error) {
      this.errorMessage =
        error instanceof Error ? error.message : 'Não foi possível mover a atividade.';
    } finally {
      this.saving = false;
      this.changeDetector.markForCheck();
    }
  }

  selectDate(date: string) {
    this.flushDayNote();
    this.clearQuickLogFeedback();
    this.selectedDate = date;
    this.displayedDate = this.calendar.parseDate(date);
    this.closeForm();
    this.updateCalendarDays();
    const { start, endExclusive } = this.calendar.visibleRange(this.view, this.displayedDate);
    if (this.displayedDate < start || this.displayedDate >= endExclusive) {
      void this.loadCalendar();
    } else {
      void this.loadDayNote(date);
    }
  }

  activityFor(date: string): DailyActivity {
    return (
      this.dailyActivity.find((activity) => activity.date === date) ?? {
        date,
        cardsAdded: 0,
        cardsStudied: 0,
        reviews: 0,
      }
    );
  }

  activityLevel(date: string) {
    const activity = this.activityFor(date);
    const total = activity.cardsAdded + activity.reviews;
    return total === 0 ? 0 : total === 1 ? 1 : total <= 3 ? 2 : total <= 6 ? 3 : 4;
  }

  onDayNoteInput(content: string) {
    this.dayNoteContent = content;
    this.dayNoteStatus = 'Salvando...';
    const date = this.selectedDate;
    if (this.dayNoteTimer) {
      clearTimeout(this.dayNoteTimer);
    }
    this.dayNoteTimer = setTimeout(() => {
      this.dayNoteTimer = null;
      void this.service
        .saveDayNote(date, content)
        .then(() => {
          if (this.selectedDate === date) {
            this.dayNoteStatus = 'Salvo';
          }
        })
        .catch((error: unknown) => {
          if (this.selectedDate === date) {
            this.dayNoteStatus =
              error instanceof Error ? error.message : 'Não foi possível salvar a anotação.';
          }
        })
        .finally(() => this.changeDetector.markForCheck());
    }, 650);
  }

  private flushDayNote() {
    if (!this.dayNoteTimer) {
      return;
    }
    clearTimeout(this.dayNoteTimer);
    this.dayNoteTimer = null;
    const date = this.selectedDate;
    const content = this.dayNoteContent;
    void this.service
      .saveDayNote(date, content)
      .then(() => {
        if (this.selectedDate === date) {
          this.dayNoteStatus = 'Salvo';
        }
      })
      .catch((error: unknown) => {
        if (this.selectedDate === date) {
          this.dayNoteStatus =
            error instanceof Error ? error.message : 'Não foi possível salvar a anotação.';
        }
      })
      .finally(() => this.changeDetector.markForCheck());
  }

  async loadDayNote(date: string) {
    this.dayNoteStatus = 'Carregando...';
    try {
      const content = await this.service.getDayNote(date);
      if (this.selectedDate === date && !this.dayNoteTimer) {
        this.dayNoteContent = content;
        this.dayNoteStatus = '';
      }
    } catch (error) {
      if (this.selectedDate === date) {
        this.dayNoteStatus =
          error instanceof Error ? error.message : 'Não foi possível carregar a anotação.';
      }
    } finally {
      this.changeDetector.markForCheck();
    }
  }

  editActivity(activity: StudyActivity) {
    this.editingId = activity.id;
    this.editingCompletedActivity = activity.status === 'completed';
    this.formError = '';
    this.activitySuggestionsOpen = false;
    this.form = {
      title: activity.title,
      activity_type: activity.activity_type,
      starts_on: activity.starts_on,
      start_time: activity.start_time?.slice(0, 5) ?? '',
      duration_minutes: activity.duration_minutes,
      actual_duration_minutes: activity.actual_duration_minutes,
      lesson_reference: activity.lesson_reference ?? '',
      plan_name: activity.plan_name ?? '',
      course_lesson_id: activity.course_lesson_id ?? '',
    };
    this.formOpen = true;
  }

  closeForm() {
    this.formOpen = false;
    this.formError = '';
    this.editingId = '';
    this.editingCompletedActivity = false;
    this.activitySuggestionsOpen = false;
  }

  selectActivityTitle(title: string) {
    this.form.title = title;
    this.activitySuggestionsOpen = false;
  }

  async saveActivity() {
    if (!this.form.title.trim() || !this.form.starts_on) {
      this.formError = 'Informe o nome e a data da atividade.';
      return;
    }
    if (this.form.activity_type === 'study_lesson' && !this.form.course_lesson_id) {
      this.formError = 'Selecione a lição do curso para vincular a atividade.';
      return;
    }
    if (
      this.form.duration_minutes !== null &&
      (!Number.isInteger(Number(this.form.duration_minutes)) ||
        Number(this.form.duration_minutes) < 1 ||
        Number(this.form.duration_minutes) > 1440)
    ) {
      this.formError = 'A duração deve ser um número entre 1 e 1440 minutos.';
      return;
    }
    if (
      this.form.actual_duration_minutes !== null &&
      (!Number.isInteger(Number(this.form.actual_duration_minutes)) ||
        Number(this.form.actual_duration_minutes) < 1 ||
        Number(this.form.actual_duration_minutes) > 1440)
    ) {
      this.formError = 'O tempo real deve ser um número entre 1 e 1440 minutos.';
      return;
    }

    const existing = this.activities.find((activity) => activity.id === this.editingId);
    const input: StudyActivityInput = {
      title: this.form.title.trim(),
      activity_type: this.form.activity_type,
      starts_on: this.form.starts_on,
      start_time: this.form.start_time || null,
      duration_minutes: this.form.duration_minutes ? Number(this.form.duration_minutes) : null,
      actual_duration_minutes: this.form.actual_duration_minutes
        ? Number(this.form.actual_duration_minutes)
        : null,
      lesson_reference: this.form.lesson_reference.trim() || null,
      plan_name: this.form.plan_name.trim() || null,
      course_lesson_id: this.form.course_lesson_id || null,
      status: existing?.status ?? 'planned',
    };

    this.saving = true;
    this.formError = '';
    try {
      await this.service.saveActivity(input, this.editingId || undefined);
      if (!this.activityTitleSuggestions.includes(input.title)) {
        this.activityTitleSuggestions = [...this.activityTitleSuggestions, input.title].sort((a, b) =>
          a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }),
        );
      }
      this.flushDayNote();
      this.selectedDate = input.starts_on;
      this.displayedDate = this.calendar.parseDate(input.starts_on);
      this.closeForm();
      await this.loadCalendar();
    } catch (error) {
      this.formError =
        error instanceof Error ? error.message : 'Não foi possível salvar a atividade.';
    } finally {
      this.saving = false;
      this.changeDetector.markForCheck();
    }
  }

  goToFlashcardGeneration(activity: StudyActivity) {
    const source = activity.lesson_reference
      ? `${activity.lesson_reference} — ${activity.title}`
      : activity.title;
    void this.router.navigate(['/generate-cards'], { queryParams: { source } });
  }

  async changeActivityStatus(activity: StudyActivity, status: StudyActivityStatus) {
    if (activity.status === status) {
      return;
    }

    this.saving = true;
    this.errorMessage = '';
    try {
      await this.service.setLessonActivityStatus(activity, status);
      await this.loadCalendar();
      if (
        status === 'completed' && this.features.ai &&
        window.confirm('Atividade concluída. Quer criar cartões a partir do seu resumo?')
      ) {
        this.goToFlashcardGeneration(activity);
      }
    } catch (error) {
      this.errorMessage =
        error instanceof Error ? error.message : 'Não foi possível atualizar o status.';
    } finally {
      this.saving = false;
      this.changeDetector.markForCheck();
    }
  }

  get activePlanName() {
    return this.activities.find((activity) => activity.plan_name)?.plan_name ?? '';
  }

  get selectedDayPlannedMinutes() {
    return this.activitiesOn(this.selectedDate).reduce(
      (total, activity) => total + (activity.duration_minutes ?? 0),
      0,
    );
  }

  get selectedDayActualMinutes() {
    return this.activitiesOn(this.selectedDate).reduce(
      (total, activity) => total + (activity.actual_duration_minutes ?? 0),
      0,
    );
  }

  requestDeleteActivity(activity: StudyActivity) {
    this.activityPendingDelete = activity;
  }

  cancelDeleteActivity() {
    this.activityPendingDelete = null;
  }

  async confirmDeleteActivity() {
    const activity = this.activityPendingDelete;
    if (!activity || this.saving) return;
    this.saving = true;
    this.errorMessage = '';
    try {
      await this.service.deleteActivity(activity.id, activity.activity_type);
      this.activityPendingDelete = null;
      await this.loadCalendar();
    } catch (error) {
      this.errorMessage =
        error instanceof Error ? error.message : 'Não foi possível excluir a atividade.';
    } finally {
      this.saving = false;
      this.changeDetector.markForCheck();
    }
  }

  activitiesOn(date: string) {
    return this.activities.filter((activity) => activity.starts_on === date);
  }

  reviewsOn(date: string) {
    return this.scheduledReviews.filter(
      (review) => this.calendar.formatDate(new Date(review.next_review_at)) === date,
    );
  }

  reviewTitles(date: string) {
    const reviews = this.reviewsOn(date);
    const titles = reviews
      .slice(0, 2)
      .map((review) => review.english_text)
      .join(' · ');
    return reviews.length > 2 ? `${titles} · +${reviews.length - 2} outros` : titles;
  }

  formatDateLabel(date: string) {
    return this.calendar.formatDateLabel(date);
  }

  weekdayLong(date: string) {
    return this.calendar.weekdayLong(date);
  }

  activityTypeLabel(type: StudyActivityType) {
    return (
      this.activityTypes.find((item) => item.value === type)?.label ??
      (type === 'flashcard_review' ? 'Revisar flashcards' : 'Estudo')
    );
  }

  activityIcon(type: StudyActivityType) {
    const icons: Record<StudyActivityType, string> = {
      study_lesson: '▤',
      flashcard_review: '◷',
      watch_video: '▶',
      write_english: '✎',
      conversation_class: '◌',
      ef_review: '↻',
    };
    return icons[type];
  }

  statusLabel(status: StudyActivityStatus) {
    return status === 'completed' ? 'Concluída' : status === 'postponed' ? 'Adiada' : status === 'skipped' ? 'Não realizada' : status === 'unrecorded' ? 'Não registrada' : 'Planejada';
  }

  goToReview() {
    void this.router.navigate(['/review']);
  }

  private emptyForm(): ActivityForm {
    return {
      title: '',
      activity_type: 'study_lesson',
      starts_on: this.calendar.formatDate(new Date()),
      start_time: '',
      duration_minutes: null,
      actual_duration_minutes: null,
      lesson_reference: '',
      plan_name: '',
      course_lesson_id: '',
    };
  }

  private errorText(error: unknown) {
    return error instanceof Error ? error.message : 'Não foi possível carregar este conteúdo.';
  }

}
