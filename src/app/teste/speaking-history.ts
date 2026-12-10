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
  readonly pageSize = 10;
  currentPage = 1;
  loading = true;
  errorMessage = '';
  deleteError = '';
  deletingSessionId = '';

  get totalPages() {
    return Math.max(1, Math.ceil(this.sessions.length / this.pageSize));
  }

  get paginatedSessions() {
    const start = (this.currentPage - 1) * this.pageSize;
    return this.sessions.slice(start, start + this.pageSize);
  }

  get comparison() {
    const completed = this.sessions.filter((session) => session.evaluation).slice(0, 2);
    if (completed.length < 2) return null;
    const current = completed[0].evaluation!;
    const previous = completed[1].evaluation!;
    const metrics = [
      ['fluency', 'Fluência textual (estimativa)'],
      ['grammar', 'Gramática'],
      ['vocabulary', 'Vocabulário'],
      ['comprehension', 'Adequação das respostas'],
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
    this.deleteError = '';
  }

  async deleteSession(session: SpeakingHistoryEntry) {
    if (this.deletingSessionId) return;
    const title = this.sessionTitle(session);
    const confirmed = window.confirm(`Excluir a conversa "${title}" e toda a transcrição? Esta ação não pode ser desfeita.`);
    if (!confirmed) return;

    this.deletingSessionId = session.id;
    this.deleteError = '';
    try {
      await this.history.deleteSession(session.id);
      this.sessions = this.sessions.filter((item) => item.id !== session.id);
      if (this.expandedSessionId === session.id) this.expandedSessionId = '';
      this.currentPage = Math.min(this.currentPage, this.totalPages);
    } catch (error) {
      this.deleteError = error instanceof Error ? error.message : 'Não foi possível excluir esta conversa.';
    } finally {
      this.deletingSessionId = '';
      this.changeDetector.markForCheck();
    }
  }

  changePage(page: number) {
    if (page < 1 || page > this.totalPages || page === this.currentPage) return;
    this.currentPage = page;
    this.expandedSessionId = '';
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

  sessionTitle(session: SpeakingHistoryEntry) {
    const storedTopic = session.topic?.trim();
    if (storedTopic && storedTopic !== 'Avaliação e conversação em inglês') return storedTopic;

    // Older sessions have a generic topic saved at creation time. Use a
    // substantial student message as a useful, local title without another AI call.
    const subject = session.messages
      .filter((message) => message.role === 'user')
      .map((message) => message.content.trim().replace(/\s+/g, ' '))
      .filter((content) => content.length >= 18)
      .sort((a, b) => b.length - a.length)[0];
    if (!subject) return 'Prática de inglês';

    const normalized = subject.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const topics: Array<[RegExp, string]> = [
      [/\b(book|books|read|reading|novel|novels|author|authors)\b/, 'Livros e leitura'],
      [/\b(movie|movies|film|films|series|show|shows|youtube|netflix)\b/, 'Filmes e séries'],
      [/\b(monday|tuesday|wednesday|thursday|friday|weekend|routine|day|days)\b/, 'Rotina e dias da semana'],
      [/\b(work|job|career|office|study|studying|school|college)\b/, 'Trabalho e estudos'],
      [/\b(travel|trip|flight|airport|vacation|holiday)\b/, 'Viagens'],
      [/\b(food|cook|cooking|recipe|restaurant|eat|eating)\b/, 'Comida e culinária'],
      [/\b(family|mother|father|sister|brother|friend|friends)\b/, 'Família e amigos'],
      [/\b(music|song|songs|sing|singer|concert)\b/, 'Música'],
      [/\b(game|games|gaming|play|playing|videogame)\b/, 'Jogos'],
    ];
    const topic = topics.find(([pattern]) => pattern.test(normalized))?.[1];
    if (topic) return topic;

    return subject.length > 48 ? `${subject.slice(0, 45).trimEnd()}…` : subject;
  }
}
