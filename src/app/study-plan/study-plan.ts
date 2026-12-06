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
  readonly weekdayNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  readonly calendarWeekdayNames = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
  readonly activityTypes: Array<{ value: StudyActivityType; label: string }> = [
    { value: 'study_lesson', label: 'Estudar unidade ou lição' },
    { value: 'ef_review', label: 'Revisão ativa do conteúdo EF' },
    { value: 'flashcard_review', label: 'Revisar flashcards' },
    { value: 'watch_video', label: 'Assistir a vídeos' },
    { value: 'write_english', label: 'Escrever em inglês' },
    { value: 'conversation_class', label: 'Aula de conversação' },
  ];

  view: CalendarView = 'week';
  courseLessons: CourseLesson[] = [];
  courseGoal: Goal | null = null;
  courseProgressError = '';
  courseLoading = true;
  courseExpanded = false;
  weeklyTemplateOpen = true;
  weeklyTemplate = [
    { activity_type: 'study_lesson' as StudyActivityType, duration_minutes: 45, days: [1, 3, 5] },
    { activity_type: 'conversation_class' as StudyActivityType, duration_minutes: 45, days: [6] },
    { activity_type: 'watch_video' as StudyActivityType, duration_minutes: 30, days: [2] },
    { activity_type: 'write_english' as StudyActivityType, duration_minutes: 30, days: [2] },
    { activity_type: 'flashcard_review' as StudyActivityType, duration_minutes: 25, days: [1, 2, 3, 4, 5] },
    { activity_type: 'ef_review' as StudyActivityType, duration_minutes: 30, days: [2, 4] },
  ];
  templateMessage = '';
  templateSaving = false;
  replacementPreview: { startDate: string; endDate: string; pendingCount: number; completedCount: number; newCount: number } | null = null;
  private pendingTemplateActivities: StudyActivityInput[] = [];
  openActionMenuId = '';
  displayedDate = this.calendar.startOfDay(new Date());
  selectedDate = this.calendar.formatDate(new Date());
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
  periodLabel = '';
  monthDays: Array<CalendarDay | null> = [];
  weekDays: CalendarDay[] = [];
  form: ActivityForm = this.emptyForm();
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
    try { const saved = localStorage.getItem('study-weekly-template-v4'); if (saved) this.weeklyTemplate = JSON.parse(saved); } catch { /* keep defaults */ }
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
  get weeklyTemplateHours() {
    return this.formatHours(this.weeklyTemplateMinutes);
  }
  get weeklyGoalLabel() {
    return this.courseGoal
      ? this.formatHours(this.courseGoal.weekly_minutes_goal)
      : '—';
  }
  private formatHours(minutes: number) {
    return (minutes / 60).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  }
  get weeklyTemplateMinutes() {
    return this.weeklyTemplateDaysByType().reduce((total, item) => total + item.minutes, 0);
  }
  get weeklyTemplateLessonCount() {
    return this.weeklyTemplateDaysByType().filter(item => item.activityType === 'study_lesson').length;
  }
  get weeklyTemplateConversationCount() {
    return this.weeklyTemplateDaysByType().filter(item => item.activityType === 'conversation_class').length;
  }
  private weeklyTemplateDaysByType() {
    const scheduled: Array<{ activityType: StudyActivityType; minutes: number }> = [];
    for (let weekday = 0; weekday < 7; weekday++) {
      const types = new Set(this.weeklyTemplate.filter(rule => rule.days.includes(weekday)).map(rule => rule.activity_type));
      for (const activityType of types) {
        const rule = this.weeklyTemplate.find(item => item.activity_type === activityType && item.days.includes(weekday));
        if (rule) scheduled.push({ activityType, minutes: rule.duration_minutes });
      }
    }
    return scheduled;
  }
  get requiredLessonsPerWeek() {
    if (!this.courseGoal?.departure_date_confirmed) return 0;
    const daysLeft = Math.ceil(
      (this.calendar.parseDate(this.courseGoal.departure_date).getTime() - this.calendar.parseDate(this.courseProgress.today()).getTime()) / 86400000,
    );
    const remaining = Math.max(0, COURSE_GOAL_LESSON_COUNT - this.completedCourseLessons);
    return daysLeft > 0 ? Math.ceil(remaining * 7 / daysLeft) : 0;
  }
  get routineWarnings() {
    if (!this.courseGoal) return [];
    const warnings: string[] = [];
    const weeklyTargetMinutes = this.courseGoal.weekly_minutes_goal;
    if (this.weeklyTemplateMinutes < weeklyTargetMinutes) {
      warnings.push(`A rotina soma ${this.formatHours(this.weeklyTemplateMinutes)} h, abaixo da meta semanal de ${this.formatHours(weeklyTargetMinutes)} h.`);
    }
    if (this.requiredLessonsPerWeek > this.courseGoal.weekly_lesson_goal) {
      warnings.push(`A meta configurada de ${this.courseGoal.weekly_lesson_goal} lições por semana fica abaixo das ${this.requiredLessonsPerWeek} necessárias para a data da viagem.`);
    }
    const lessonTarget = Math.max(this.courseGoal.weekly_lesson_goal, this.requiredLessonsPerWeek);
    if (this.weeklyTemplateLessonCount < lessonTarget) {
      warnings.push(`A rotina programa ${this.weeklyTemplateLessonCount} lições EF por semana, mas a meta configurada ou o prazo exige ${lessonTarget}.`);
    }
    if (this.weeklyTemplateConversationCount < this.courseGoal.weekly_conversation_goal) {
      warnings.push(`A rotina programa ${this.weeklyTemplateConversationCount} conversas por semana, abaixo da meta de ${this.courseGoal.weekly_conversation_goal}.`);
    }
    return warnings;
  }
  courseLessonName(item: CourseLesson) { return `Nível ${item.level} · Unidade ${item.unit} · Lição ${item.lesson}`; }
  selectCourseLesson(id: string) {
    const item = this.courseLessons.find(lesson => lesson.id === id);
    if (item) { this.form.title = this.courseLessonName(item); this.form.lesson_reference = `EF ${item.level}.${item.unit}.${item.lesson}`; }
  }
  activityTitle(activity: StudyActivity) { const lesson = this.courseLessons.find(item => item.id === activity.course_lesson_id); return lesson ? (lesson.kind === 'progress_test' ? `Teste de progresso — Nível ${lesson.level}` : this.courseLessonName(lesson)) : activity.title; }
  milestonesOn(date: string) { return this.levelMilestones.filter(item => item.date === date); }
  toggleTemplateDay(rule: { days: number[] }, day: number) { rule.days = rule.days.includes(day) ? rule.days.filter(value => value !== day) : [...rule.days, day]; }

  async previewWeeklyTemplate() {
    if (this.templateSaving) return;
    this.templateSaving = true;
    this.templateMessage = '';
    this.replacementPreview = null;
    try {
      const today = this.courseProgress.today();
      const end = this.courseGoal?.departure_date_confirmed ? this.courseGoal.departure_date : '';
      if (!end || end < today) {
        this.templateMessage = 'Confirme uma data futura em Configurações para pré-visualizar a rotina até a viagem.';
        return;
      }
      const [counts, existing] = await Promise.all([
        this.service.countFutureWeeklyTemplate(today),
        this.service.listActivities(today, end),
      ]);
      const generated = this.buildWeeklyActivities(today, end, existing);
      this.pendingTemplateActivities = generated;
      this.replacementPreview = {
        startDate: today,
        endDate: end,
        pendingCount: counts.pending,
        completedCount: counts.completed,
        newCount: generated.length,
      };
    } catch (error) {
      this.templateMessage = error instanceof Error ? error.message : 'Não foi possível preparar a prévia da rotina.';
    } finally {
      this.templateSaving = false;
      this.changeDetector.markForCheck();
    }
  }

  private buildWeeklyActivities(startDate: string, endDate: string, existing: StudyActivity[]): StudyActivityInput[] {
      const preservedRoutine = existing.filter(item => item.plan_name === 'Rotina semanal' && item.status === 'completed');
      const filled = new Set(preservedRoutine.map(item => `${item.starts_on}:${item.activity_type}`));
      const usedLessons = new Set(existing
        .filter(item => item.plan_name !== 'Rotina semanal' || item.status === 'completed')
        .map(item => item.course_lesson_id)
        .filter((id): id is string => !!id));
      const pendingLessons = this.courseLessons
        .filter(item => item.level >= 2 && item.level <= 6 && !item.completed_at)
        .sort((a, b) => a.level - b.level || (a.kind === 'progress_test' ? 1 : 0) - (b.kind === 'progress_test' ? 1 : 0) || a.unit - b.unit || a.lesson - b.lesson);
      const titles: Partial<Record<StudyActivityType, string>> = {
        ef_review: 'Revisão ativa do conteúdo EF',
        flashcard_review: 'Revisar cards vencidos',
        watch_video: 'Vídeo em inglês',
        write_english: 'Relato do vídeo em inglês',
        conversation_class: 'Conversação em inglês',
      };
      const toCreate: StudyActivityInput[] = [];
      const start = this.calendar.parseDate(startDate);
      const end = this.calendar.parseDate(endDate);
      for (let dateCursor = start; dateCursor <= end; dateCursor = this.calendar.addDays(dateCursor, 1)) {
        const date = this.calendar.formatDate(dateCursor);
        const weekday = new Date(`${date}T12:00:00`).getDay();
        for (const rule of this.weeklyTemplate) {
          const key = `${date}:${rule.activity_type}`;
          if (!rule.days.includes(weekday) || filled.has(key)) continue;
          const lesson = rule.activity_type === 'study_lesson'
            ? pendingLessons.find(item => !usedLessons.has(item.id))
            : null;
          if (rule.activity_type === 'study_lesson' && !lesson) continue;
          toCreate.push({
            title: lesson ? (lesson.kind === 'progress_test' ? `Teste de progresso — Nível ${lesson.level}` : this.courseLessonName(lesson)) : titles[rule.activity_type] ?? this.activityTypes.find(item => item.value === rule.activity_type)?.label ?? 'Estudo',
            activity_type: rule.activity_type,
            starts_on: date,
            start_time: null,
            duration_minutes: rule.duration_minutes,
            actual_duration_minutes: null,
            lesson_reference: lesson ? (lesson.kind === 'progress_test' ? `EF nível ${lesson.level} · teste de progresso` : `EF ${lesson.level}.${lesson.unit}.${lesson.lesson} · aula 45 min + prática 75 min`) : null,
            plan_name: 'Rotina semanal',
            status: 'planned',
            course_lesson_id: lesson?.id ?? null,
          });
          if (lesson) usedLessons.add(lesson.id);
          filled.add(key);
        }
      }
      return toCreate;
  }

  async confirmReplaceWeeklyTemplate() {
    const preview = this.replacementPreview;
    if (!preview || this.templateSaving) return;
    this.templateSaving = true;
    this.templateMessage = '';
    try {
      const removed = await this.service.replaceFutureWeeklyTemplate(
        preview.startDate,
        preview.endDate,
        this.pendingTemplateActivities,
      );
      localStorage.setItem('study-weekly-template-v4', JSON.stringify(this.weeklyTemplate));
      this.templateMessage = `Rotina atualizada: ${this.pendingTemplateActivities.length} atividade(s) criada(s), ${removed} futura(s) não concluída(s) substituída(s). Atividades concluídas, tarefas manuais e histórico foram preservados.`;
      this.replacementPreview = null;
      this.pendingTemplateActivities = [];
      await this.loadCalendar();
    } catch (error) {
      this.templateMessage = error instanceof Error ? error.message : 'Não foi possível substituir a rotina futura.';
    } finally {
      this.templateSaving = false;
      this.changeDetector.markForCheck();
    }
  }

  cancelReplacementPreview() {
    this.replacementPreview = null;
    this.pendingTemplateActivities = [];
  }

  openSettings() { void this.router.navigate(['/settings']); }

  async completeCourseLesson(item: CourseLesson) {
    try {
      await this.courseProgress.toggleLesson(item);
      item.completed_at = item.completed_at ? null : new Date().toISOString();
      await this.loadCalendar();
      await this.loadCourseLessons();
    } catch (error) { this.errorMessage = error instanceof Error ? error.message : 'Não foi possível atualizar a lição.'; }
  }
  async onCourseLessonChanged() { await this.loadCourseLessons(); await this.loadCalendar(); }

  movePeriod(offset: -1 | 1) {
    this.flushDayNote();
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
    this.displayedDate = this.calendar.startOfDay(new Date());
    this.selectedDate = this.calendar.formatDate(this.displayedDate);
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
    this.selectedDate = date;
    this.displayedDate = this.calendar.parseDate(date);
    this.closeForm();
    this.updateCalendarDays();
    void this.loadDayNote(date);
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

  async deleteActivity(activity: StudyActivity) {
    if (!window.confirm(`Excluir “${activity.title}” do calendário?`)) {
      return;
    }
    this.saving = true;
    this.errorMessage = '';
    try {
      await this.service.deleteActivity(activity.id);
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
