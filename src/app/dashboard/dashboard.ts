import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';

import { CardService, type LearningInsights } from '../cards/card.service';
import { CardBackupService } from '../cards/card-backup.service';
import { CourseDashboardComponent } from '../study-plan/course-dashboard';
import { DashboardFocusComponent } from './dashboard-focus';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CourseDashboardComponent, DashboardFocusComponent],
  templateUrl: './dashboard.html',
})
export class DashboardComponent implements OnInit {
  statusMessage = '';
  statsError = '';
  statsLoading = true;
  stats = { totalCards: 0, dueToday: 0, reviewedToday: 0 };
  learningInsights: LearningInsights = {
    accuracy: null,
    reviewCount: 0,
    difficultCards: [],
    weeklyProgress: [],
  };
  insightsLoading = true;
  insightsError = '';
  readonly Math = Math;

  readonly todayLabel = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  constructor(
    private readonly router: Router,
    private readonly cardService: CardService,
    private readonly cardBackup: CardBackupService,
    private readonly changeDetector: ChangeDetectorRef,
  ) {}

  ngOnInit() {
    void this.loadStats();
    void this.loadLearningInsights();
  }

  async loadStats() {
    this.statsLoading = true;
    this.statsError = '';

    try {
      this.stats = await this.cardService.getDashboardStats();
    } catch (error) {
      this.statsError =
        error instanceof Error ? error.message : 'Não foi possível carregar o resumo de estudos.';
    } finally {
      this.statsLoading = false;
      this.changeDetector.markForCheck();
    }
  }

  async loadLearningInsights() {
    this.insightsLoading = true;
    this.insightsError = '';

    try {
      this.learningInsights = await this.cardService.getLearningInsights();
    } catch (error) {
      this.insightsError =
        error instanceof Error ? error.message : 'Não foi possível carregar suas estatísticas.';
    } finally {
      this.insightsLoading = false;
      this.changeDetector.markForCheck();
    }
  }

  weeklyBarHeight(count: number) {
    const maximum = Math.max(1, ...this.learningInsights.weeklyProgress.map((week) => week.reviews));
    return count ? Math.max(8, (count / maximum) * 100) : 3;
  }

  goToDifficultReview() {
    void this.router.navigate(['/review'], { queryParams: { difficult: 'true' } });
  }

  goToQuickCard() {
    void this.router.navigate(['/cards/new']);
  }

  goToCollection() {
    void this.router.navigate(['/cards']);
  }

  goToReview() {
    void this.router.navigate(['/review']);
  }

  async exportJson() {
    try {
      const json = await this.cardBackup.exportJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'flashcards-export.json';
      link.click();
      URL.revokeObjectURL(url);
      this.statusMessage = 'Exportação concluída. O arquivo foi gerado em JSON.';
    } catch (error) {
      this.statusMessage =
        error instanceof Error ? error.message : 'Não foi possível exportar os cartões.';
    }
  }

  triggerImport() {
    document.querySelector<HTMLInputElement>('#jsonInput')?.click();
  }

  async handleImport(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    if (!file) {
      return;
    }

    try {
      const mode = window.confirm('Deseja substituir os cartões existentes pela importação?');
      const importedCount = await this.cardBackup.importJson(file, mode ? 'replace' : 'merge');
      this.statusMessage = `Importação concluída: ${importedCount} cartão(es) salvos.`;
      await this.loadStats();
    } catch (error) {
      this.statusMessage =
        error instanceof Error ? error.message : 'Não foi possível importar os cartões.';
    } finally {
      input.value = '';
    }
  }
}
