import { Injectable } from '@angular/core';

import { createLevelTwoSchedule } from './monthly-schedule';
import { StudyPlanService } from './study-plan.service';

export interface MonthlyPlanCreation {
  created: boolean;
  startDate: string;
  activityCount: number;
}

@Injectable({ providedIn: 'root' })
export class MonthlyPlanManager {
  constructor(private readonly studyPlan: StudyPlanService) {}

  async create(planMonth: string, planName: string): Promise<MonthlyPlanCreation> {
    const name = planName.trim();
    const { startDate, endDate } = this.getMonthRange(planMonth, name, 'criar');
    const activities = createLevelTwoSchedule(planMonth, name);
    const created = await this.studyPlan.createMonthlyPlan(name, startDate, endDate, activities);

    return { created, startDate, activityCount: activities.length };
  }

  async delete(planMonth: string, planName: string): Promise<number> {
    const name = planName.trim();
    const { startDate, endDate } = this.getMonthRange(planMonth, name, 'excluir');
    return this.studyPlan.deleteMonthlyPlan(name, startDate, endDate);
  }

  validate(planMonth: string, planName: string, action: 'criar' | 'excluir'): void {
    this.getMonthRange(planMonth, planName.trim(), action);
  }

  private getMonthRange(planMonth: string, planName: string, action: 'criar' | 'excluir') {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(planMonth) || !planName || planName.length > 120) {
      throw new Error(`Informe um nome e um mês válidos para ${action} o plano.`);
    }

    const [yearText, monthText] = planMonth.split('-');
    const year = Number(yearText);
    const month = Number(monthText);
    const startDate = `${planMonth}-01`;
    const endDate = `${planMonth}-${String(new Date(year, month, 0).getDate()).padStart(2, '0')}`;
    return { startDate, endDate };
  }
}