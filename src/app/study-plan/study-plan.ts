import { ChangeDetectorRef, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { StudyPlanCalendar, type CalendarView, type CalendarDay } from './study-plan-calendar';
import { MyCourseComponent } from './my-course';
import { CourseProgressService, type CourseLesson } from './course-progress.service';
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
  readonly activityTypes: Array<{ value: StudyActivityType; label: string }> = [
    { value: 'study_lesson', label: 'Estudar unidade ou lição' },
    { value: 'flashcard_review', label: 'Revisar flashcards' },
    { value: 'watch_video', label: 'Assistir a vídeos' },
    { value: 'write_english', label: 'Escrever em inglês' },
    { value: 'conversation_class', label: 'Aula de conversação' },
  ];

  view: CalendarView = 'week';
  courseLessons: CourseLesson[] = [];
  courseExpanded = false;
  weeklyTemplate = [
    { activity_type: 'flashcard_review' as StudyActivityType, duration_minutes: 20, days: [1, 2, 3, 4, 5, 6] },
  ];
  templateMessage = '';
  openActionMenuId = '';
  readonly levelMilestones = [
    { level: 2, date: '2026-12-21' }, { level: 3, date: '2027-01-11' },
    { level: 4, date: '2027-02-01' }, { level: 5, date: '2027-02-22' },
    { level: 6, date: '2027-03-15' },
  ];
  private readonly planEndDate = '2027-03-15';
  displayedDate = this.calendar.startOfDay(new Date());
  selectedDate = this.calendar.formatDate(new Date());
  activities: StudyActivity[] = [];
  scheduledReviews: ScheduledReview[] = [];
  dailyActivity: DailyActivity[] = [];
  loading = true;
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
    try { const saved = localStorage.getItem('study-weekly-template-v1'); if (saved) this.weeklyTemplate = JSON.parse(saved); } catch { /* keep defaults */ }
    await this.loadCourseLessons();
    await this.loadCalendar();
  }

  ngOnDestroy() { if (this.dayNoteTimer) this.flushDayNote(); }

  async loadCalendar() {
    this.loading = true;
    this.errorMessage = '';
    this.updateCalendarDays();
    void this.loadDayNote(this.selectedDate);

    try {
      await this.recalculateRollingPlan();
      const { start, endExclusive } = this.calendar.visibleRange(this.view, this.displayedDate);
      const startDate = this.calendar.formatDate(start);
      const endDate = this.calendar.formatDate(new Date(endExclusive.getTime() - 86400000));
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const [activities, reviews, dailyActivity] = await Promise.all([
        this.service.listActivities(startDate, endDate),
        this.service.listScheduledReviews(start, endExclusive),
        this.cardService.getActivityCalendar(startDate, endDate, timeZone),
      ]);
      this.activities = activities;
      this.scheduledReviews = reviews;
      this.dailyActivity = dailyActivity;
    } catch (error) {
      this.errorMessage =
        error instanceof Error ? error.message : 'Não foi possível carregar seu plano de estudos.';
    } finally {
      this.loading = false;
      this.changeDetector.markForCheck();
    }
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
    try { this.courseLessons = (await this.courseProgress.load()).lessons; }
    catch (error) { this.errorMessage = error instanceof Error ? error.message : 'Não foi possível carregar as lições.'; }
  }

  get nextCourseLesson() { return this.courseLessons.find(item => item.kind === 'lesson' && item.level >= 2 && item.level <= 6 && !item.completed_at) ?? null; }
  get currentCourseLevel() { return this.nextCourseLesson?.level ?? 7; }
  get completedCourseLessons() { return this.courseLessons.filter(item => item.kind === 'lesson' && item.level >= 2 && item.level <= 6 && item.completed_at).length; }
  get courseProgressPercent() { return Math.round(this.completedCourseLessons / 120 * 100); }
  courseLessonName(item: CourseLesson) { return `Nível ${item.level} · Unidade ${item.unit} · Lição ${item.lesson}`; }
  selectCourseLesson(id: string) {
    const item = this.courseLessons.find(lesson => lesson.id === id);
    if (item) { this.form.title = this.courseLessonName(item); this.form.lesson_reference = `EF ${item.level}.${item.unit}.${item.lesson}`; }
  }
  activityTitle(activity: StudyActivity) { const lesson = this.courseLessons.find(item => item.id === activity.course_lesson_id); return lesson ? this.courseLessonName(lesson) : activity.title; }
  milestonesOn(date: string) { return this.levelMilestones.filter(item => item.date === date); }
  toggleTemplateDay(rule: { days: number[] }, day: number) { rule.days = rule.days.includes(day) ? rule.days.filter(value => value !== day) : [...rule.days, day]; }

  async saveWeeklyTemplate() {
    this.templateMessage = '';
    localStorage.setItem('study-weekly-template-v1', JSON.stringify(this.weeklyTemplate));
    try {
      const start = this.courseProgress.today();
      const end = this.courseProgress.dateOffset(13);
      const existing = await this.service.listActivities(start, end);
      const filled = new Set(existing.filter(item => !item.course_lesson_id).map(item => `${item.starts_on}:${item.activity_type}`));
      let created = 0;
      for (let offset = 0; offset < 14; offset++) {
        const date = this.courseProgress.dateOffset(offset);
        const weekday = new Date(`${date}T12:00:00`).getDay();
        for (const rule of this.weeklyTemplate) {
          const key = `${date}:${rule.activity_type}`;
          if (rule.activity_type === 'study_lesson') continue;
          if (!rule.days.includes(weekday) || filled.has(key)) continue;
          const label = this.activityTypes.find(item => item.value === rule.activity_type)?.label ?? 'Estudo';
          await this.service.saveActivity({ title: label, activity_type: rule.activity_type, starts_on: date, start_time: null, duration_minutes: rule.duration_minutes, actual_duration_minutes: null, lesson_reference: null, plan_name: null, status: 'planned' });
          filled.add(key);
          created++;
        }
      }
      this.templateMessage = `${created} atividade(s) adicionada(s); as atividades que já existiam foram mantidas.`;
      await this.loadCalendar();
    } catch (error) { this.templateMessage = error instanceof Error ? error.message : 'Não foi possível preencher os próximos 14 dias.'; }
  }

  async completeCourseLesson(item: CourseLesson) {
    try {
      await this.courseProgress.toggleLesson(item);
      item.completed_at = item.completed_at ? null : new Date().toISOString();
      await this.recalculateRollingPlan();
      await this.loadCalendar();
      await this.loadCourseLessons();
    } catch (error) { this.errorMessage = error instanceof Error ? error.message : 'Não foi possível atualizar a lição.'; }
  }
  async onCourseLessonChanged() { await this.loadCourseLessons(); await this.recalculateRollingPlan(); await this.loadCalendar(); }

  async recalculateRollingPlan() {
    if (!this.courseLessons.length) return;
    const today = this.courseProgress.today();
    const remaining = this.courseLessons.filter(item => item.kind === 'lesson' && item.level >= 2 && item.level <= 6 && !item.completed_at);
    const daysRemaining = Math.max(1, Math.ceil((new Date(`${this.planEndDate}T12:00:00`).getTime() - new Date(`${today}T12:00:00`).getTime()) / 86400000));
    const activeStudyDays = Array.from({length: daysRemaining}, (_, i) => this.courseProgress.dateOffset(i)).filter(date => new Date(`${date}T12:00:00`).getDay() !== 0);
    const lessonsPerStudyDay = Math.ceil(remaining.length / Math.max(1, activeStudyDays.length));
    const horizon = this.courseProgress.dateOffset(13);
    const allActivities = await this.service.listActivities('2026-12-02', horizon);
    const staleActivities = allActivities.filter(activity => (activity.starts_on < today || new Date(`${activity.starts_on}T12:00:00`).getDay() === 0) && activity.course_lesson_id && activity.status !== 'completed');
    let rescheduleOffset = 0;
    for (const activity of staleActivities) {
      while (rescheduleOffset < 14 && new Date(`${this.courseProgress.dateOffset(rescheduleOffset)}T12:00:00`).getDay() === 0) rescheduleOffset++;
      if (rescheduleOffset >= 14) break;
      const date = this.courseProgress.dateOffset(rescheduleOffset++);
      await this.service.saveActivity({ ...activity, starts_on: date }, activity.id);
      activity.starts_on = date;
    }
    const existing = allActivities.filter(activity => activity.starts_on >= today);
    const scheduledLessonIds = new Set(existing.filter(a => a.course_lesson_id && a.status !== 'completed').map(a => a.course_lesson_id));
    const backlog = remaining.filter(item => !scheduledLessonIds.has(item.id));
    const lessonCounts = new Map<string, number>();
    for (const activity of existing) if (activity.course_lesson_id && activity.status !== 'completed') lessonCounts.set(activity.starts_on, (lessonCounts.get(activity.starts_on) ?? 0) + 1);
    let cursor = 0;
    for (const lesson of backlog) {
      let day = '';
      while (cursor < 14) {
        day = this.courseProgress.dateOffset(cursor);
        if (new Date(`${day}T12:00:00`).getDay() !== 0 && (lessonCounts.get(day) ?? 0) < lessonsPerStudyDay) break;
        cursor++;
      }
      if (cursor >= 14) break;
      const input: StudyActivityInput = { title: this.courseLessonName(lesson), activity_type: 'study_lesson', starts_on: day, start_time: null, duration_minutes: 45, actual_duration_minutes: null, lesson_reference: `EF ${lesson.level}.${lesson.unit}.${lesson.lesson}`, plan_name: null, status: 'planned', course_lesson_id: lesson.id };
      await this.service.saveActivity(input);
      lessonCounts.set(day, (lessonCounts.get(day) ?? 0) + 1);
      cursor++;
    }
  }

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

  openNewActivity() {
    this.editingId = '';
    this.formError = '';
    this.form = { ...this.emptyForm(), starts_on: this.selectedDate };
    this.formOpen = true;
  }

  editActivity(activity: StudyActivity) {
    this.editingId = activity.id;
    this.formError = '';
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


}
