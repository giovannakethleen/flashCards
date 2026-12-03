import { ChangeDetectorRef, Component, Input, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  CourseProgressService,
  type CourseLesson,
  type TimeLog,
  type SpeakingSession,
} from '../study-plan/course-progress.service';
import { StudyPlanService, type StudyActivity } from '../study-plan/study-plan.service';

type FrontKey = 'ef' | 'conversation' | 'video' | 'flashcards' | 'review';
type Front = {
  key: FrontKey;
  label: string;
  target: number;
  types: StudyActivity['activity_type'][];
};

@Component({
  selector: 'app-dashboard-focus',
  standalone: true,
  imports: [RouterLink],
  template: `
    @if (error) {
      <p class="error" role="alert">{{ error }}</p>
    }
    <section class="summary" aria-label="Resumo de hoje">
      <article>
        <span class="icon cyan">✈</span><strong>{{ daysToDeparture }}</strong
        ><span>dias até o embarque</span>
      </article>
      <article>
        <span class="icon green">◷</span><strong>{{ hours(todayMinutes) }} h</strong
        ><span>estudadas hoje</span>
      </article>
      <article>
        <span class="icon purple">▤</span><strong>{{ stats?.dueToday ?? '—' }}</strong
        ><span>cards para revisar</span>
      </article>
      <article class="forecast-card">
        <span class="icon blue">◷</span
        ><strong class="forecast-value">{{ levelTwoForecastDate }}</strong
        ><span>conclusão prevista do nível 2</span>
      </article>
    </section>

    <section class="routine">
      <header>
        <div>
          <h2>Minha rotina</h2>
          <p>Meta semanal: <b>20 h</b></p>
        </div>
        <nav>
          <a routerLink="/plano">Ver planejamento ›</a
          ><a class="register" routerLink="/plano">+ Registrar estudo</a>
        </nav>
      </header>
      <div class="week-goal">
        <strong>{{ hours(weekActualTotal) }} / 20h</strong
        ><span class="goal-track"><i [style.width.%]="percent(weekActualTotal, 1200)"></i></span>
      </div>
      <div class="routine-columns">
        <section class="distribution-panel" aria-label="Distribuição por atividade">
          <h3>Distribuição por atividade</h3>
          <div class="fronts">
            @for (front of fronts; track front.key) {
              <article class="front">
                <div>
                  <strong>{{ front.label }}</strong
                  ><span>{{ hours(weekActual(front)) }} / {{ hours(front.target) }} h</span>
                </div>
                <div class="track">
                  <i [style.width.%]="percent(weekActual(front), front.target)"></i>
                </div>
              </article>
            }
          </div>
        </section>
        <section class="week-panel" aria-label="Estudos nesta semana">
          <h3>Estudos nesta semana</h3>
          <div class="day-list">
            @for (day of days; track day.date) {
              <article
                class="day-row"
                [class.today]="day.date === today"
                [attr.title]="
                  day.label +
                  ': planejado ' +
                  hours(day.planned) +
                  ' h, realizado ' +
                  hours(day.actual) +
                  ' h'
                "
              >
                <span class="day-values">{{ hours(day.actual) }}h</span>
                <span class="day-track">
                  <i
                    class="planned-bar"
                    [style.height.%]="percent(day.planned, chartScale)"
                    aria-label="Planejado"
                  ></i>
                  <i
                    class="actual-bar"
                    [style.height.%]="percent(day.actual, chartScale)"
                    aria-label="Realizado"
                  ></i>
                </span>
                <span class="day-name">{{ day.label }}</span>
              </article>
            }
          </div>
          <div class="legend">
            <span><i class="planned"></i>Planejado</span
            ><span><i class="actual-key"></i>Realizado</span>
          </div>
        </section>
      </div>
      @if (todayActivities.length) {
        <div class="today-list">
          <h3>Hoje</h3>
          @for (activity of todayActivities; track activity.id) {
            <div>
              <span [class.done]="activity.status === 'completed'">{{
                activity.status === 'completed' ? '✓' : '●'
              }}</span
              ><strong>{{ activity.title }}</strong
              ><small
                >{{ activity.actual_duration_minutes ?? activity.duration_minutes ?? 0 }} min</small
              >
            </div>
          }
        </div>
      }
    </section>
  `,
  styles: [
    `
      :host {
        display: grid;
        gap: 14px;
        color: #e5e7eb;
      }
      .error {
        color: #fecaca;
        background: #3b2028;
        padding: 12px;
        border-radius: 10px;
      }
      .summary {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr));
        gap: 10px;
      }
      .summary article {
        display: grid;
        min-width: 0;
        gap: 7px;
        min-height: 100px;
        padding: 15px;
        border: 1px solid #263754;
        border-radius: 13px;
        background: #111b2d;
      }
      .summary strong {
        min-width: 0;
        font-size: 1.7rem;
        overflow-wrap: anywhere;
      }
      .summary .forecast-value {
        font-size: 1.35rem;
        line-height: 1.2;
      }
      .summary article > span:last-child {
        min-width: 0;
        color: #cbd5e1;
        overflow-wrap: anywhere;
      }
      .summary .icon {
        justify-self: start;
        background: transparent;
        font-size: 1.1rem;
      }
      .cyan {
        color: #22d3ee;
      }
      .green {
        color: #34d399;
      }
      .purple {
        color: #a78bfa;
      }
      .blue {
        color: #7dd3fc;
      }
      .routine {
        padding: 16px;
        border: 1px solid #263754;
        border-radius: 14px;
        background: #111b2d;
      }
      .routine > header {
        display: flex;
        justify-content: space-between;
        align-items: start;
        gap: 12px;
      }
      .routine h2 {
        margin: 0;
      }
      .routine header p {
        margin: 5px 0 0;
        color: #9fb2cb;
      }
      .routine nav {
        display: flex;
        align-items: center;
        gap: 12px;
        flex-wrap: wrap;
      }
      .routine a {
        color: #cbd5e1;
        text-decoration: none;
      }
      .routine a.register {
        padding: 8px 12px;
        border-radius: 9px;
        background: #12384d;
        color: #67e8f9;
        font-weight: 700;
      }
      .fronts {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
        margin: 16px 0;
      }
      .front > div:first-child {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        font-size: 0.88rem;
      }
      .front > div:first-child span {
        color: #34d399;
        white-space: nowrap;
      }
      .track {
        height: 8px;
        margin-top: 6px;
        border-radius: 9px;
        background: #263754;
        overflow: hidden;
      }
      .track i {
        display: block;
        height: 100%;
        border-radius: inherit;
        background: #32c988;
      }
      .day-list {
        display: grid;
        gap: 8px;
        padding-top: 12px;
        border-top: 1px solid #263754;
      }
      .day-row {
        display: grid;
        grid-template-columns: 42px minmax(60px, 1fr) 90px;
        align-items: center;
        gap: 10px;
        color: #b8c9dd;
        font-size: 0.78rem;
      }
      .day-row.today .day-name {
        color: #67e8f9;
        font-weight: 700;
      }
      .day-track {
        position: relative;
        height: 9px;
        border-radius: 9px;
        background: #263754;
        overflow: hidden;
      }
      .day-track i {
        position: absolute;
        inset: 0 auto 0 0;
        height: 100%;
        border-radius: inherit;
        background: #9b8cff;
        opacity: 0.6;
      }
      .day-track i.actual {
        background: #16bfe3;
        opacity: 1;
      }
      .day-values {
        text-align: right;
        font-variant-numeric: tabular-nums;
      }
      .legend {
        display: flex;
        gap: 16px;
        margin-top: 10px;
        color: #b8c9dd;
        font-size: 0.75rem;
      }
      .legend span {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .legend i {
        width: 14px;
        border-top: 3px solid #16bfe3;
      }
      .legend i.planned {
        border-color: #9b8cff;
        border-top-style: dashed;
      }
      .hint {
        display: block;
        margin-top: 8px;
        color: #8294ad;
        font-size: 0.72rem;
      }
      .today-list {
        display: grid;
        gap: 7px;
        margin-top: 14px;
        padding-top: 12px;
        border-top: 1px solid #263754;
      }
      .today-list h3 {
        margin: 0;
        font-size: 0.95rem;
      }
      .today-list > div {
        display: grid;
        grid-template-columns: 22px 1fr auto;
        gap: 7px;
        align-items: center;
        color: #b8c9dd;
      }
      .today-list .done {
        color: #34d399;
      }
      .today-list small {
        color: #9fb2cb;
      }
      .week-goal {
        display: grid;
        gap: 7px;
        margin: 14px 0 18px;
      }
      .week-goal > strong {
        justify-self: end;
        color: #34d399;
        font-size: 1.05rem;
      }
      .goal-track {
        height: 8px;
        overflow: hidden;
        border-radius: 9px;
        background: #263754;
      }
      .goal-track i {
        display: block;
        height: 100%;
        border-radius: inherit;
        background: #32c988;
      }
      .routine-columns {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 20px;
      }
      .distribution-panel,
      .week-panel {
        min-width: 0;
      }
      .distribution-panel h3,
      .week-panel h3 {
        margin: 0 0 12px;
        font-size: 0.95rem;
      }
      .fronts {
        grid-template-columns: 1fr;
        gap: 8px;
        margin: 0;
      }
      .front > div:first-child {
        font-size: 0.78rem;
      }
      .day-list {
        grid-template-columns: repeat(7, minmax(0, 1fr));
        align-items: end;
        gap: 5px;
        height: 154px;
        padding: 0;
        border: 0;
      }
      .day-row {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: 16px minmax(0, 1fr) 18px;
        min-width: 0;
        height: 100%;
        align-items: stretch;
        gap: 3px;
        font-size: 0.62rem;
      }
      .day-row.today .day-name {
        font-weight: 800;
      }
      .day-values {
        text-align: center;
        font-size: 0.58rem;
        white-space: nowrap;
      }
      .day-track {
        position: relative;
        display: flex;
        align-items: end;
        justify-content: center;
        gap: 3px;
        width: 100%;
        height: 100%;
        min-height: 0;
        border-radius: 4px 4px 0 0;
        background: repeating-linear-gradient(
          to top,
          transparent 0,
          transparent calc(25% - 1px),
          #293a55 calc(25% - 1px),
          #293a55 25%
        );
        overflow: hidden;
      }
      .day-track i {
        position: static;
        inset: auto;
        width: min(34%, 12px);
        height: 0;
        border-radius: 4px 4px 0 0;
        opacity: 1;
      }
      .day-track i.planned-bar {
        background: #9b8cff;
      }
      .day-track i.actual-bar {
        background: #16bfe3;
      }
      .day-name {
        text-align: center;
      }
      .legend i {
        width: 10px;
        height: 10px;
        border: 0;
        border-radius: 3px;
        background: #16bfe3;
      }
      .legend i.planned {
        background: #9b8cff;
      }
      .legend {
        margin-top: 9px;
      }
      @media (max-width: 640px) {
        .routine-columns {
          grid-template-columns: 1fr;
          gap: 22px;
        }
      }
      @media (max-width: 600px) {
        .summary {
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 6px;
        }
        .summary article {
          min-height: 90px;
          padding: 10px;
        }
        .summary strong {
          font-size: 1.35rem;
        }
        .summary article > span:last-child {
          font-size: 0.75rem;
        }
        .fronts {
          grid-template-columns: 1fr;
        }
        .routine {
          padding: 13px;
        }
        .routine > header {
          align-items: flex-start;
          flex-direction: column;
        }
        .day-list {
          height: 140px;
        }
        .day-row {
          gap: 2px;
          font-size: 0.62rem;
        }
      }
    `,
  ],
})
export class DashboardFocusComponent implements OnInit {
  @Input() stats: { dueToday: number } | null = null;
  private readonly progress = inject(CourseProgressService);
  private readonly plan = inject(StudyPlanService);
  private readonly cdr = inject(ChangeDetectorRef);
  today = '';
  daysToDeparture = 0;
  lessons: CourseLesson[] = [];
  logs: TimeLog[] = [];
  sessions: SpeakingSession[] = [];
  activities: StudyActivity[] = [];
  error = '';
  fronts: Front[] = [
    { key: 'ef', label: 'Lições EF + prática', target: 600, types: ['study_lesson'] },
    { key: 'conversation', label: 'Conversação', target: 180, types: ['conversation_class'] },
    { key: 'video', label: 'Vídeo + relato', target: 180, types: ['watch_video', 'write_english'] },
    { key: 'flashcards', label: 'Flashcards', target: 120, types: ['flashcard_review'] },
    { key: 'review', label: 'Revisão ativa do conteúdo EF', target: 120, types: ['ef_review'] },
  ];
  days: Array<{ date: string; label: string; planned: number; actual: number }> = [];
  chartScale = 240;

  async ngOnInit() {
    this.today = this.progress.today();
    try {
      const data = await this.progress.load();
      this.logs = data.logs;
      this.sessions = data.sessions;
      this.lessons = data.lessons;
      if (data.goal?.departure_date)
        this.daysToDeparture = Math.max(
          0,
          Math.ceil(
            (new Date(`${data.goal.departure_date}T12:00:00`).getTime() -
              new Date(`${this.today}T12:00:00`).getTime()) /
              86400000,
          ),
        );
      const start = this.weekStart(this.today);
      const end = this.dateOffset(start, 6);
      this.activities = await this.plan.listActivities(start, end);
      this.days = Array.from({ length: 7 }, (_, index) => {
        const date = this.dateOffset(start, index);
        return {
          date,
          label: new Intl.DateTimeFormat('pt-BR', { weekday: 'short', timeZone: 'UTC' })
            .format(new Date(`${date}T12:00:00Z`))
            .replace('.', ''),
          planned: this.plannedOn(date),
          actual: this.actualOn(date),
        };
      });
      this.chartScale = Math.max(
        240,
        ...this.days.map((day) => day.planned),
        ...this.days.map((day) => day.actual),
      );
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Não foi possível carregar a rotina.';
    } finally {
      this.cdr.markForCheck();
    }
  }

  get todayActivities() {
    return this.activities.filter((activity) => activity.starts_on === this.today);
  }
  get todayMinutes() {
    return this.actualOn(this.today);
  }
  get levelTwoForecastDate() {
    const pending = this.lessons.filter((item) => item.level === 2 && !item.completed_at).length;
    if (!this.lessons.some((item) => item.level === 2)) return '—';
    if (!pending) return 'Concluído';
    let offset = 0;
    let sessions = 0;
    let forecast = this.today;
    while (sessions < pending) {
      forecast = this.progress.dateOffset(offset++);
      const weekday = new Date(`${forecast}T12:00:00Z`).getUTCDay();
      if (weekday >= 1 && weekday <= 5) sessions++;
    }
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${forecast}T12:00:00Z`));
  }
  hours(minutes: number) {
    return (minutes / 60).toLocaleString('pt-BR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 1,
    });
  }
  percent(value: number, target: number) {
    return Math.min(100, Math.round((value / Math.max(1, target)) * 100));
  }
  weekActual(front: Front) {
    return this.days.reduce((sum, day) => sum + this.actualByFront(day.date, front), 0);
  }
  get weekActualTotal() {
    return this.fronts.reduce((sum, front) => sum + this.weekActual(front), 0);
  }
  private plannedOn(date: string) {
    return this.activities
      .filter((item) => item.starts_on === date && item.status !== 'skipped')
      .reduce((sum, item) => sum + (item.duration_minutes ?? 0), 0);
  }
  private actualOn(date: string) {
    return this.fronts.reduce((sum, front) => sum + this.actualByFront(date, front), 0);
  }
  private actualByFront(date: string, front: Front) {
    const plannedActual = this.activities
      .filter(
        (item) =>
          item.starts_on === date &&
          front.types.includes(item.activity_type) &&
          item.status === 'completed' &&
          item.actual_duration_minutes !== null,
      )
      .reduce((sum, item) => sum + (item.actual_duration_minutes ?? 0), 0);
    if (plannedActual) return plannedActual;
    if (front.key === 'conversation')
      return this.sessions
        .filter((item) => item.session_date === date)
        .reduce((sum, item) => sum + item.minutes, 0);
    if (front.key === 'review') return 0;
    const categories =
      front.key === 'ef'
        ? ['lesson']
        : front.key === 'video'
          ? ['listening', 'writing']
          : ['flashcards'];
    return this.logs
      .filter((item) => item.log_date === date && categories.includes(item.category))
      .reduce((sum, item) => sum + item.minutes, 0);
  }
  private weekStart(date: string) {
    const value = new Date(`${date}T12:00:00`);
    value.setDate(value.getDate() - ((value.getDay() + 6) % 7));
    return this.format(value);
  }
  private dateOffset(date: string, offset: number) {
    const value = new Date(`${date}T12:00:00`);
    value.setDate(value.getDate() + offset);
    return this.format(value);
  }
  private format(date: Date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
}
