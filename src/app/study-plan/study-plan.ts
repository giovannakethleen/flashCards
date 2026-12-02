import { ChangeDetectorRef, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { StudyNotesComponent } from './study-notes';
import { MonthlyPlanManager } from './monthly-plan-manager';
import { StudyPlanCalendar, type CalendarView, type CalendarDay } from './study-plan-calendar';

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
}

@Component({
  selector: 'app-study-plan',
  standalone: true,
  imports: [FormsModule, StudyNotesComponent],
  templateUrl: './study-plan.html',
})
export class StudyPlanComponent implements OnInit, OnDestroy {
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
  activeTab: 'calendar' | 'notes' = 'calendar';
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
  planName = 'A1 — Level 2';
  planMonth = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  planMessage = '';
  dropTargetDate = '';
  private draggedActivity: StudyActivity | null = null;
  generatingPlan = false;
  deletingPlan = false;
  dayNoteContent = '';
  dayNoteStatus = '';
  private dayNoteTimer: ReturnType<typeof setTimeout> | null = null;
  readonly activityStatuses: Array<{ value: StudyActivityStatus; label: string }> = [
    { value: 'planned', label: 'Planejada' },
    { value: 'completed', label: 'Concluída' },
    { value: 'postponed', label: 'Adiada' },
    { value: 'skipped', label: 'Não realizada' },
    { value: 'unrecorded', label: 'Ainda não registrada' },
  ];
  constructor(
    private readonly service: StudyPlanService,
    private readonly monthlyPlanManager: MonthlyPlanManager,
    private readonly cardService: CardService,
    private readonly router: Router,
    private readonly changeDetector: ChangeDetectorRef,
  ) {}

  ngOnInit() {
    this.activeTab = this.router.url.startsWith('/study-notes') ? 'notes' : 'calendar';
    if (this.activeTab === 'calendar') {
      void this.loadCalendar();
    }
  }

  ngOnDestroy() {
    if (this.dayNoteTimer) {
      this.flushDayNote();
    }
  }

  async loadCalendar() {
    this.loading = true;
    this.errorMessage = '';
    this.updateCalendarDays();
    void this.loadDayNote(this.selectedDate);

    try {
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

  setTab(tab: 'calendar' | 'notes') {
    void this.router.navigate([tab === 'notes' ? '/study-notes' : '/study-plan']);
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
      await this.service.updateStatus(activity.id, status);
      await this.loadCalendar();
      if (
        status === 'completed' &&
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

  async generateMonthlyPlan() {
    this.generatingPlan = true;
    this.planMessage = '';
    try {
      const result = await this.monthlyPlanManager.create(this.planMonth, this.planName);
      if (!result.created) {
        this.planMessage =
          'Já existe um plano com esse nome neste mês. Edite as atividades existentes para evitar duplicatas.';
        return;
      }

      this.flushDayNote();
      this.selectedDate = result.startDate;
      this.displayedDate = this.calendar.parseDate(result.startDate);
      this.view = 'month';
      this.planMessage = `${result.activityCount} atividades criadas para ${this.planMonth}. O plano é uma meta orientativa; ajuste o calendário como preferir.`;
      await this.loadCalendar();
    } catch (error) {
      this.planMessage =
        error instanceof Error ? error.message : 'Não foi possível criar o plano mensal.';
    } finally {
      this.generatingPlan = false;
      this.changeDetector.markForCheck();
    }
  }

  async deleteMonthlyPlan() {
    try {
      this.monthlyPlanManager.validate(this.planMonth, this.planName, 'excluir');
    } catch (error) {
      this.planMessage = error instanceof Error ? error.message : 'Informe um nome e um mês válidos para excluir o plano.';
      return;
    }

    const confirmed = window.confirm(
      `Excluir todas as atividades do plano “${this.planName.trim()}” de ${this.planMonth}? Esta ação não pode ser desfeita.`,
    );
    if (!confirmed) {
      return;
    }

    this.deletingPlan = true;
    this.planMessage = '';
    try {
      const deleted = await this.monthlyPlanManager.delete(this.planMonth, this.planName);
      this.planMessage = deleted
        ? `${deleted} atividades foram excluídas do plano ${this.planName.trim()} em ${this.planMonth}.`
        : `Nenhuma atividade do plano ${this.planName.trim()} foi encontrada em ${this.planMonth}.`;
      await this.loadCalendar();
    } catch (error) {
      this.planMessage =
        error instanceof Error ? error.message : 'Não foi possível excluir o plano mensal.';
    } finally {
      this.deletingPlan = false;
      this.changeDetector.markForCheck();
    }
  }
  get activePlanName() {
    if (this.activeTab === 'notes') {
      return 'Suas anotações de estudo em um espaço dedicado.';
    }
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
    return this.activityStatuses.find((item) => item.value === status)?.label ?? 'Planejada';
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
    };
  }


}
