import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';

import {
  SpeakingHistoryService,
  type SpeakingHistoryEntry,
} from '../core/speaking-history.service';

@Component({
  selector: 'app-speaking-history',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './speaking-history.html',
  styleUrl: './speaking-history.scss',
})
export class SpeakingHistoryComponent implements OnInit {
  sessions: SpeakingHistoryEntry[] = [];
  expandedSessionId = '';
  loading = true;
  errorMessage = '';

  get comparison() {
    const completed = this.sessions.filter((session) => session.evaluation).slice(0, 2);
    if (completed.length < 2) return null;
    const current = completed[0].evaluation!;
    const previous = completed[1].evaluation!;
    const metrics = [
      ['fluency', 'Fluência'],
      ['grammar', 'Gramática'],
      ['vocabulary', 'Vocabulário'],
      ['comprehension', 'Compreensão'],
    ] as const;
    return {
      from: previous.cefrLevel ?? '—',
      to: current.cefrLevel ?? '—',
      scores: metrics.map(([key, label]) => ({
        label,
        previous: previous.scores[key],
        current: current.scores[key],
        change: current.scores[key] - previous.scores[key],
      })),
    };
  }

  constructor(
    private readonly history: SpeakingHistoryService,
    private readonly changeDetector: ChangeDetectorRef,
  ) {}

  async ngOnInit() {
    try {
      this.sessions = await this.history.listHistory();
    } catch (error) {
      this.errorMessage = error instanceof Error ? error.message : 'Não foi possível carregar o histórico.';
    } finally {
      this.loading = false;
      this.changeDetector.markForCheck();
    }
  }

  toggleSession(sessionId: string) {
    this.expandedSessionId = this.expandedSessionId === sessionId ? '' : sessionId;
  }

  durationLabel(session: SpeakingHistoryEntry) {
    let minutes = session.minutes;
    if (minutes === null && session.finished_at) {
      const duration =
        new Date(session.finished_at).getTime() - new Date(session.started_at).getTime();
      if (Number.isFinite(duration) && duration > 0) {
        minutes = Math.max(1, Math.round(duration / 60_000));
      }
    }

    return minutes === null ? 'Duração indisponível' : `${minutes} min`;
  }

  messageCountLabel(count: number) {
    return count === 1 ? '1 mensagem' : `${count} mensagens`;
  }
}
