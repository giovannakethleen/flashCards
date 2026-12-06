import { Injectable } from '@angular/core';

export type CalendarView = 'month' | 'week' | 'day';

export interface CalendarDay {
  date: string;
  dayNumber: number;
  isToday: boolean;
  isSelected: boolean;
}

export interface CalendarGrid {
  periodLabel: string;
  monthDays: Array<CalendarDay | null>;
  weekDays: CalendarDay[];
}

@Injectable({ providedIn: 'root' })
export class StudyPlanCalendar {
  private startOfWeek(date: Date) {
    const result = this.startOfDay(date);
    result.setDate(result.getDate() - ((result.getDay() + 6) % 7));
    return result;
  }

  startOfDay(date: Date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  addDays(date: Date, days: number) {
    const result = new Date(date);
    result.setDate(result.getDate() + days);
    return result;
  }

  formatDate(date: Date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  parseDate(date: string) {
    const [year, month, day] = date.split('-').map(Number);
    return new Date(year, month - 1, day);
  }

  visibleRange(view: CalendarView, displayedDate: Date) {
    if (view === 'month') {
      const monthStart = new Date(displayedDate.getFullYear(), displayedDate.getMonth(), 1);
      const start = this.startOfWeek(monthStart);
      const monthEnd = new Date(displayedDate.getFullYear(), displayedDate.getMonth() + 1, 0);
      const lastVisible = this.addDays(monthEnd, 6 - ((monthEnd.getDay() + 6) % 7));
      return { start, endExclusive: this.addDays(lastVisible, 1) };
    }

    if (view === 'week') {
      const start = this.startOfWeek(displayedDate);
      return { start, endExclusive: this.addDays(start, 7) };
    }

    return { start: displayedDate, endExclusive: this.addDays(displayedDate, 1) };
  }

  buildGrid(view: CalendarView, displayedDate: Date, selectedDate: string): CalendarGrid {
    const today = this.formatDate(new Date());
    const monthDays = view === 'month' ? this.buildMonthDays(displayedDate, selectedDate, today) : [];
    const weekDays = this.buildWeekDays(displayedDate, selectedDate, today);
    const periodLabel =
      view === 'day'
        ? this.formatDateLabel(selectedDate)
        : view === 'week'
          ? this.formatWeekLabel(displayedDate)
          : new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(displayedDate);

    return { periodLabel, monthDays, weekDays };
  }

  formatDateLabel(date: string) {
    return new Intl.DateTimeFormat('pt-BR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(this.parseDate(date));
  }

  weekdayLong(date: string) {
    return new Intl.DateTimeFormat('pt-BR', { weekday: 'short' })
      .format(this.parseDate(date))
      .replace('.', '');
  }

  private buildMonthDays(displayedDate: Date, selectedDate: string, today: string) {
    const first = new Date(displayedDate.getFullYear(), displayedDate.getMonth(), 1);
    const daysInMonth = new Date(displayedDate.getFullYear(), displayedDate.getMonth() + 1, 0).getDate();

    const firstWeekdayOffset = (first.getDay() + 6) % 7;
    return Array.from({ length: firstWeekdayOffset + daysInMonth }, (_, index) => {
      if (index < firstWeekdayOffset) return null;
      const dayNumber = index - firstWeekdayOffset + 1;
      const date = this.formatDate(new Date(displayedDate.getFullYear(), displayedDate.getMonth(), dayNumber));
      return {
        date,
        dayNumber,
        isToday: date === today,
        isSelected: date === selectedDate,
      };
    });
  }

  private buildWeekDays(displayedDate: Date, selectedDate: string, today: string): CalendarDay[] {
    const weekStart = this.startOfWeek(displayedDate);
    return Array.from({ length: 7 }, (_, index) => {
      const day = this.addDays(weekStart, index);
      const date = this.formatDate(day);
      return {
        date,
        dayNumber: day.getDate(),
        isToday: date === today,
        isSelected: date === selectedDate,
      };
    });
  }

  private formatWeekLabel(displayedDate: Date) {
    const start = this.startOfWeek(displayedDate);
    const end = this.addDays(start, 6);
    const formatter = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });
    const startLabel = formatter.format(start);
    const endLabel = formatter.format(end);

    return start.getFullYear() === end.getFullYear()
      ? `${startLabel} – ${endLabel} de ${end.getFullYear()}`
      : `${startLabel} de ${start.getFullYear()} – ${endLabel} de ${end.getFullYear()}`;
  }
}