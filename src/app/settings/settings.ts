import { ChangeDetectorRef, Component } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { CardBackupService } from '../cards/card-backup.service';
import { CourseProgressService, type Goal } from '../study-plan/course-progress.service';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [FormsModule],
  template: `
    <main class="page">
      <header>
        <p class="eyebrow">PREFERÊNCIAS E DADOS</p>
        <h1>Configurações</h1>
      </header>

      <section class="panel" aria-labelledby="study-goals-title">
        <h2 id="study-goals-title">Viagem e metas de estudo</h2>
        @if (settingsLoading) {
          <p role="status">Carregando suas metas...</p>
        } @else if (settingsError) {
          <p class="error" role="alert">{{ settingsError }}</p>
          <button type="button" class="secondary" (click)="loadStudySettings()">Tentar novamente</button>
        } @else if (!goal) {
          <p class="notice">A meta do curso não foi encontrada. Atualize o banco com supabase/course-progress.sql.</p>
        } @else {
          <p>As metas ficam salvas na sua conta e são usadas no Início, Plano e Progresso. As 120 lições dos níveis 2 a 6 são a meta total do curso; o ritmo semanal necessário é calculado pela data da viagem.</p>
          <form class="settings-form" (ngSubmit)="saveStudySettings()">
            <label>Data da viagem
              <input type="date" name="departure-date" [(ngModel)]="departureDate">
              <small>{{ goal.departure_date_confirmed ? 'Data confirmada e usada nas previsões.' : 'Escolha e salve a data real para habilitar previsões.' }}</small>
            </label>
            <label>Meta diária de estudo (minutos)
              <input type="number" name="daily-minutes" min="15" max="1440" step="5" required [(ngModel)]="dailyMinutes">
            </label>
            <label>Meta semanal de estudo (horas)
              <input type="number" name="weekly-hours" min="1" max="28" step="0.5" required [(ngModel)]="weeklyHours">
            </label>
            <label>Meta de lições EF por semana
              <input type="number" name="weekly-lessons" min="0" max="50" step="1" required [(ngModel)]="weeklyLessons">
            </label>
            <label>Meta de conversas por semana
              <input type="number" name="weekly-conversations" min="0" max="14" step="1" required [(ngModel)]="weeklyConversations">
            </label>
            <button type="submit" class="primary" [disabled]="settingsSaving">
              {{ settingsSaving ? 'Salvando...' : 'Salvar data e metas' }}
            </button>
          </form>
          @if (settingsMessage) { <p class="status" role="status">{{ settingsMessage }}</p> }
        }
      </section>

      <section class="panel" aria-labelledby="backup-title">
        <h2 id="backup-title">Backup dos cartões</h2>
        <p>Exporte sua coleção para um arquivo JSON ou importe cartões sem substituir os atuais.</p>
        <div class="actions">
          <button type="button" class="primary" (click)="exportJson()" [disabled]="busy">
            Exportar backup
          </button>
          <button type="button" class="secondary" (click)="fileInput.click()" [disabled]="busy">
            Importar cartões
          </button>
          <input #fileInput type="file" accept="application/json,.json" hidden (change)="handleImport($event)" />
        </div>
        <p class="notice">
          A importação mantém seus cartões existentes. Importar o mesmo arquivo mais de uma vez
          pode criar cópias.
        </p>
        @if (error) { <p class="error" role="alert">{{ error }}</p> }
        @if (status) { <p class="status" role="status">{{ status }}</p> }
      </section>
    </main>
  `,
  styles: [
    `
      :host { display: block; color: #e5e7eb; }
      .page { display: grid; align-content: start; gap: 20px; max-width: 860px; margin: 0 auto; padding: 28px clamp(16px, 3vw, 36px); }
      h1, h2, p { margin-top: 0; }
      .eyebrow { margin-bottom: 8px; color: #67e8f9; font-size: .7rem; font-weight: 800; letter-spacing: .14em; }
      .panel { padding: 20px; border: 1px solid #263754; border-radius: 14px; background: #111b2d; }
      .panel > p { color: #9fb2cb; line-height: 1.5; }
      .settings-form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
      .settings-form label { display: grid; align-content: start; gap: 6px; color: #dbeafe; font-size: .84rem; }
      .settings-form input { width: 100%; box-sizing: border-box; min-height: 42px; padding: 8px 10px; border: 1px solid #36506e; border-radius: 9px; background: #0b1423; color: #e5e7eb; color-scheme: dark; font: inherit; }
      .settings-form input[type='number'] { appearance: textfield; -moz-appearance: textfield; }
      .settings-form input[type='number']::-webkit-inner-spin-button,
      .settings-form input[type='number']::-webkit-outer-spin-button { margin: 0; -webkit-appearance: none; }
      .settings-form small { color: #9fb2cb; line-height: 1.4; }
      .settings-form button { justify-self: start; align-self: start; min-height: 40px; padding-inline: 14px; }
      .actions { display: flex; flex-wrap: wrap; gap: 10px; }
      button { min-height: 42px; padding: 0 14px; border: 1px solid #36506e; border-radius: 9px; background: #182438; color: #dbeafe; font: inherit; font-weight: 700; cursor: pointer; }
      button.primary { border-color: #0e7490; background: #0e7490; color: #ecfeff; }
      button:hover:not(:disabled) { border-color: #38bdf8; }
      button:disabled { opacity: .6; cursor: wait; }
      .notice { margin: 16px 0 0; font-size: .82rem; }
      .error, .status { margin: 14px 0 0; padding: 10px 12px; border-radius: 8px; }
      .error { background: #3b2028; color: #fecaca; }
      .status { background: #12352f; color: #a7f3d0; }
      @media (max-width: 600px) { .settings-form { grid-template-columns: 1fr; } }
      @media (max-width: 480px) { .actions { display: grid; } .actions button { width: 100%; } .settings-form button { width: 100%; } }
    `,
  ],
})
export class SettingsComponent {
  busy = false;
  error = '';
  status = '';
  settingsLoading = true;
  settingsSaving = false;
  settingsError = '';
  settingsMessage = '';
  goal: Goal | null = null;
  departureDate = '';
  dailyMinutes = 90;
  weeklyHours = 7;
  weeklyLessons = 7;
  weeklyConversations = 3;

  constructor(
    private readonly backup: CardBackupService,
    private readonly courseProgress: CourseProgressService,
    private readonly cdr: ChangeDetectorRef,
  ) {
    void this.loadStudySettings();
  }

  async loadStudySettings() {
    this.settingsLoading = true;
    this.settingsError = '';
    try {
      this.goal = await this.courseProgress.loadGoal();
      if (this.goal) {
        this.departureDate = this.goal.departure_date_confirmed ? this.goal.departure_date : '';
        this.dailyMinutes = this.goal.daily_minutes_goal;
        this.weeklyHours = this.goal.weekly_minutes_goal / 60;
        this.weeklyLessons = this.goal.weekly_lesson_goal;
        this.weeklyConversations = this.goal.weekly_conversation_goal;
        const legacyDailyMinutes = Number(localStorage.getItem('ef-daily-goal'));
        const legacyConversationGoal = Number(localStorage.getItem('ef-weekly-sessions'));
        if (Number.isInteger(legacyDailyMinutes) && legacyDailyMinutes >= 15) this.dailyMinutes = legacyDailyMinutes;
        if (Number.isInteger(legacyConversationGoal) && legacyConversationGoal >= 0) this.weeklyConversations = legacyConversationGoal;
      }
    } catch (error) {
      this.settingsError = error instanceof Error ? error.message : 'Não foi possível carregar as configurações de estudo.';
    } finally {
      this.settingsLoading = false;
      this.cdr.markForCheck();
    }
  }

  async saveStudySettings() {
    if (!this.goal || this.settingsSaving) return;
    this.settingsSaving = true;
    this.settingsError = '';
    this.settingsMessage = '';
    try {
      const weeklyMinutes = Math.round(Number(this.weeklyHours) * 60);
      await this.courseProgress.saveStudySettings(this.goal.id, {
        departureDate: this.departureDate,
        dailyMinutes: Number(this.dailyMinutes),
        weeklyMinutes,
        weeklyLessons: Number(this.weeklyLessons),
        weeklyConversations: Number(this.weeklyConversations),
      });
      this.goal = {
        ...this.goal,
        departure_date: this.departureDate || this.goal.departure_date,
        departure_date_confirmed: Boolean(this.departureDate),
        target_date: this.departureDate || this.goal.target_date,
        daily_minutes_goal: Number(this.dailyMinutes),
        weekly_minutes_goal: weeklyMinutes,
        weekly_lesson_goal: Number(this.weeklyLessons),
        weekly_conversation_goal: Number(this.weeklyConversations),
      };
      localStorage.removeItem('ef-daily-goal');
      localStorage.removeItem('ef-weekly-goal');
      localStorage.removeItem('ef-weekly-sessions');
      this.settingsMessage = 'Data da viagem e metas salvas.';
    } catch (error) {
      this.settingsError = error instanceof Error ? error.message : 'Não foi possível salvar as configurações.';
    } finally {
      this.settingsSaving = false;
      this.cdr.markForCheck();
    }
  }

  async exportJson() {
    this.busy = true;
    this.error = '';
    this.status = '';
    try {
      const json = await this.backup.exportJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'flashcards-export.json';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.status = 'Backup exportado para flashcards-export.json.';
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Não foi possível exportar os cartões.';
    } finally {
      this.busy = false;
      this.cdr.markForCheck();
    }
  }

  async handleImport(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.busy = true;
    this.error = '';
    this.status = '';
    try {
      const importedCount = await this.backup.importJson(file, 'merge');
      this.status = `Importação concluída: ${importedCount} cartão(es) adicionados.`;
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Não foi possível importar os cartões.';
    } finally {
      input.value = '';
      this.busy = false;
      this.cdr.markForCheck();
    }
  }
}
