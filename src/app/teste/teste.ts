import { ChangeDetectorRef, Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { SpeechService } from '../core/speech.service';
import { SpeakingHistoryService } from '../core/speaking-history.service';
import { TutorService, type TutorMessage, type TutorReply } from '../core/tutor.service';
import { isPronunciationAssessmentEnabled } from '../core/supabase';
import { PronunciationPracticeComponent } from '../cards/pronunciation-practice';

@Component({
  selector: 'app-teste',
  standalone: true,
  imports: [FormsModule, RouterLink, PronunciationPracticeComponent],
  templateUrl: './teste.html',
  styleUrl: './teste.scss',
})
export class TesteComponent implements OnInit {
  @ViewChild('conversationPane') private conversationPane?: ElementRef<HTMLDivElement>;

  messages: TutorMessage[] = [];
  draft = '';
  loading = false;
  listening = false;
  started = false;
  sessionFinished = false;
  errorMessage = '';
  historyWarning = '';
  sessionFocus = 'Conversa livre';
  sessionGoal = 'Responder com frases completas';
  readonly practiceGoals = [
    'Responder com frases completas',
    'Usar o passado para contar uma história',
    'Usar cinco expressões novas do dia a dia',
    'Fazer perguntas de acompanhamento',
    'Explicar uma opinião com dois motivos',
  ];
  readonly practiceFocuses = [
    'Conversa livre', 'Rotina e hábitos', 'Trabalho e estudos', 'Viagens',
    'Contar uma história no passado', 'Expressões do dia a dia',
  ];
  readonly pronunciationAssessmentEnabled = isPronunciationAssessmentEnabled();
  private retryingEvaluation = false;
  private retryAttempt = false;
  private recognition: { stop: () => void } | null = null;
  private sessionId = '';
  private sessionStartedAt = 0;
  private pausedDraft: {
    sessionId: string;
    sessionStartedAt: number;
    messages: TutorMessage[];
    draft: string;
    sessionGoal: string;
  } | null = null;
  private readonly draftStorageKey = 'speaking-session-draft-v1';

  get hasActiveSession() {
    return Boolean(this.sessionId);
  }

  get hasPausedDraft() {
    return this.pausedDraft !== null;
  }

  constructor(
    private readonly tutor: TutorService,
    private readonly history: SpeakingHistoryService,
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    readonly speech: SpeechService,
    private readonly changeDetector: ChangeDetectorRef,
  ) {}

  async ngOnInit() {
    const sessionId = this.route.snapshot.queryParamMap.get('session');
    if (sessionId) {
      await this.loadHistorySession(sessionId, this.route.snapshot.queryParamMap.get('action') === 'evaluate');
      return;
    }
    try {
      const saved = JSON.parse(localStorage.getItem(this.draftStorageKey) ?? 'null');
      if (saved?.sessionId && Array.isArray(saved.messages) && saved.messages.length) {
        const messages = saved.messages.filter((message: unknown) =>
          !!message && typeof message === 'object' &&
          ['user', 'assistant'].includes((message as TutorMessage).role) &&
          typeof (message as TutorMessage).text === 'string',
        );
        if (messages.length) {
          this.pausedDraft = {
            sessionId: saved.sessionId,
            sessionStartedAt: Number(saved.sessionStartedAt) || Date.now(),
            messages,
            draft: typeof saved.draft === 'string' ? saved.draft : '',
            sessionGoal: this.validGoal(saved.sessionGoal) ? saved.sessionGoal : this.sessionGoal,
          };
        }
        this.changeDetector.markForCheck();
      }
    } catch {
      localStorage.removeItem(this.draftStorageKey);
    }
  }

  private async loadHistorySession(sessionId: string, evaluateAfterLoad: boolean) {
    this.loading = true;
    try {
      const session = await this.history.getSession(sessionId);
      if (!session) throw new Error('Essa conversa não foi encontrada ou não tem mensagens salvas.');
      this.sessionId = session.id;
      this.sessionStartedAt = new Date(session.started_at).getTime();
      this.messages = session.messages.map((message) => ({ role: message.role, text: message.content }));
      try {
        const savedDraft = JSON.parse(localStorage.getItem(this.draftStorageKey) ?? 'null');
        if (savedDraft?.sessionId === session.id && this.validGoal(savedDraft.sessionGoal)) {
          this.sessionGoal = savedDraft.sessionGoal;
        }
        if (savedDraft?.sessionId === session.id && typeof savedDraft.draft === 'string') {
          this.draft = savedDraft.draft;
        }
      } catch { /* The saved conversation can still be resumed without a draft. */ }
      this.started = true;
      this.sessionFinished = Boolean(session.evaluation);
      this.saveDraft();
      await this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { session: null, action: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
      this.loading = false;
      if (evaluateAfterLoad && !this.sessionFinished) await this.finishSession();
      this.scrollConversationToBottom();
    } catch (error) {
      this.started = false;
      this.errorMessage = this.errorText(error);
    } finally {
      this.loading = false;
      this.changeDetector.markForCheck();
    }
  }

  async start() {
    this.started = true;
    this.sessionFinished = false;
    this.loading = true;
    this.errorMessage = '';
    this.historyWarning = '';
    const startedAt = performance.now();
    try {
      const [previousReports, completedCount] = await Promise.all([
        this.history.recentReports(5),
        this.history.completedSessionCount(),
      ]);
      const pastContext = previousReports.length
        ? `\nAvaliações das sessões anteriores para dar continuidade: ${JSON.stringify(previousReports)}. Comece retomando brevemente uma prioridade ou expressão de uma sessão anterior e peça à estudante que a use numa resposta nova. Depois avance para o foco da sessão. Retome erros recorrentes com delicadeza e aumente a dificuldade aos poucos. ${(completedCount + 1) % 5 === 0 ? 'Considere a evolução entre avaliações anteriores usando evidências textuais, sem tratar notas automáticas como medidas exatas.' : ''}`
        : '';
      const result = await this.tutor.respond([
        {
          role: 'user',
          text: `Comece uma prática de speaking com foco em: ${this.sessionFocus}. Meta pequena desta sessão: ${this.sessionGoal}. Apresente-se brevemente em português, explique o foco e a meta em uma frase, e faça a primeira pergunta em inglês, adequada ao meu nível e que me ajude a praticar a meta. Faça apenas uma pergunta.${pastContext}`,
        },
      ]);
      const session = await this.history.createSession(this.sessionFocus);
      this.recordTelemetry('session_start', performance.now() - startedAt, true);
      this.pausedDraft = null;
      this.sessionId = session.id;
      this.sessionStartedAt = session.startedAt;
      this.messages.push({ role: 'assistant', text: result.reply });
      await this.persistMessage('assistant', result.reply);
      this.saveDraft();
      this.scrollConversationToBottom();
      this.speak(result.reply);
    } catch (error) {
      this.recordTelemetry('session_start', performance.now() - startedAt, false, this.failureCode(error));
      this.errorMessage = this.errorText(error);
    } finally {
      this.loading = false;
      this.retryAttempt = false;
      this.changeDetector.markForCheck();
    }
  }

  practicePrompt(text: string) {
    const question = text.match(/[^.!?\n]*\?/)?.[0]?.trim();
    return question && question.length <= 180 ? question.replace(/\*\*/g, '') : '';
  }

  latestAssistantIndex() {
    for (let index = this.messages.length - 1; index >= 0; index -= 1) {
      const message = this.messages[index];
      if (message.role === 'assistant' && !this.tutor.parseEvaluation(message.text)) return index;
    }
    return -1;
  }

  async send() {
    const text = this.draft.trim();
    if (!text || this.loading || this.sessionFinished) return;
    this.loading = true;
    this.draft = '';
    this.messages.push({ role: 'user', text });
    await this.persistMessage('user', text);
    this.saveDraft();
    this.scrollConversationToBottom();
    await this.requestReply();
  }

  async finishSession() {
    if (this.loading || this.sessionFinished || this.messages.length < 2) return;
    this.loading = true;
    this.errorMessage = '';
    const started = performance.now();
    try {
      const evaluation = await this.tutor.evaluate(
        this.messages.slice(-40),
        `Meta da sessão: ${this.sessionGoal}. Diga brevemente se houve oportunidade de praticá-la e cite uma evidência concreta da transcrição quando possível. Inclua uma próxima ação pequena e prática.`,
      );
      const report = this.formatEvaluation(evaluation);
      await this.history.finishSession(this.sessionId, this.sessionStartedAt, evaluation);
      this.recordTelemetry(this.retryAttempt ? 'evaluation_retry' : 'evaluation', performance.now() - started, true);
      const reportMessageIndex = this.messages.findIndex((message) =>
        message.role === 'assistant' && this.tutor.parseEvaluation(message.text) !== null,
      );
      if (reportMessageIndex >= 0) {
        this.messages[reportMessageIndex] = { role: 'assistant', text: report };
        try {
          await this.history.replaceMessage(this.sessionId, reportMessageIndex + 1, report);
        } catch (error) {
          this.historyWarning = `O relatÃ³rio foi gerado, mas a transcriÃ§Ã£o nÃ£o foi atualizada: ${this.errorText(error)}`;
        }
      } else {
        this.messages.push({ role: 'assistant', text: report });
        await this.persistMessage('assistant', report);
      }
      this.sessionFinished = true;
      this.retryingEvaluation = false;
      localStorage.removeItem(this.draftStorageKey);
      await this.router.navigate(['/speaking/history']);
    } catch (error) {
      this.recordTelemetry(this.retryAttempt ? 'evaluation_retry' : 'evaluation', performance.now() - started, false, this.failureCode(error));
      this.retryingEvaluation = true;
      this.errorMessage = this.errorText(error);
      this.saveDraft();
    } finally {
      this.loading = false;
      this.retryAttempt = false;
      this.changeDetector.markForCheck();
    }
  }

  retryReply() {
    this.retryAttempt = true;
    if (this.retryingEvaluation) return this.finishSession();
    if (!this.sessionId && !this.messages.length) return this.start();
    return this.requestReply();
  }

  toggleMicrophone() {
    if (this.listening) {
      this.recognition?.stop();
      this.recognition = null;
      this.listening = false;
      return;
    }
    this.errorMessage = '';
    this.recognition = this.speech.startRecognition(
      'en-US',
      (transcript) => {
        this.draft = [this.draft, transcript].filter(Boolean).join(' ').trim();
        this.changeDetector.markForCheck();
      },
      (error) => {
        this.errorMessage = this.speech.recognitionErrorMessage(error);
        this.listening = false;
        this.changeDetector.markForCheck();
      },
      () => {
        this.listening = false;
        this.recognition = null;
        this.changeDetector.markForCheck();
      },
    );
    this.listening = Boolean(this.recognition);
    if (!this.recognition) this.errorMessage = 'O reconhecimento de voz não está disponível neste navegador. Você ainda pode digitar sua resposta.';
  }

  reset() {
    this.recognition?.stop();
    this.recognition = null;
    this.listening = false;
    this.messages = [];
    this.sessionId = '';
    this.sessionStartedAt = 0;
    this.pausedDraft = null;
    this.started = false;
    this.sessionFinished = false;
    this.retryingEvaluation = false;
    this.errorMessage = '';
    this.historyWarning = '';
    localStorage.removeItem(this.draftStorageKey);
  }

  async pauseAndExit() {
    if (this.loading || !this.sessionId || this.sessionFinished) return;
    this.recognition?.stop();
    this.recognition = null;
    this.listening = false;
    this.saveDraft();
    this.pausedDraft = {
      sessionId: this.sessionId,
      sessionStartedAt: this.sessionStartedAt,
      messages: [...this.messages],
      draft: this.draft,
      sessionGoal: this.sessionGoal,
    };
    this.sessionId = '';
    this.sessionStartedAt = 0;
    this.messages = [];
    this.draft = '';
    this.started = false;
    this.errorMessage = '';
    this.historyWarning = '';
    this.changeDetector.markForCheck();
  }

  resumePausedSession() {
    if (!this.pausedDraft) return;
    this.sessionId = this.pausedDraft.sessionId;
    this.sessionStartedAt = this.pausedDraft.sessionStartedAt;
    this.messages = [...this.pausedDraft.messages];
    this.draft = this.pausedDraft.draft;
    this.pausedDraft = null;
    this.started = true;
    this.sessionFinished = false;
    this.saveDraft();
    this.scrollConversationToBottom();
    this.changeDetector.markForCheck();
  }

  async retryHistorySave() {
    if (this.loading || !this.sessionId) return;
    this.loading = true;
    try {
      for (let index = 0; index < this.messages.length; index += 1) {
        const message = this.messages[index];
        await this.history.saveMessage(this.sessionId, index + 1, message.role, message.text);
      }
      this.historyWarning = '';
      this.saveDraft();
    } catch (error) {
      this.historyWarning = `A conversa ainda não foi sincronizada: ${this.errorText(error)}`;
    } finally {
      this.loading = false;
      this.changeDetector.markForCheck();
    }
  }

  private async requestReply(finish = false): Promise<TutorReply | null> {
    this.loading = true;
    this.errorMessage = '';
    const started = performance.now();
    try {
      const result = await this.tutor.respond(this.messages.slice(-12), finish);
      this.recordTelemetry(this.retryAttempt ? 'reply_retry' : 'reply', performance.now() - started, true);
      this.messages.push({ role: 'assistant', text: result.reply });
      await this.persistMessage('assistant', result.reply);
      this.saveDraft();
      this.scrollConversationToBottom();
      this.speak(result.reply);
      return result;
    } catch (error) {
      this.recordTelemetry(this.retryAttempt ? 'reply_retry' : 'reply', performance.now() - started, false, this.failureCode(error));
      this.retryingEvaluation = false;
      this.errorMessage = this.errorText(error);
      return null;
    } finally {
      this.loading = false;
      this.retryAttempt = false;
      this.changeDetector.markForCheck();
    }
  }

  private speak(text: string) {
    const question = text.match(/[^.!?\n]*\?/)?.[0];
    if (question) this.speech.speak(question.replace(/\*\*/g, ''), 'en-US');
  }

  formatMessage(text: string) {
    return text
      .replace(/\\([*_])/g, '$1')
      .replace(/\*{1,2}/g, '')
      .replace(/(^|\n)\s*[-•]\s*/g, '$1• ');
  }

  private async persistMessage(role: 'user' | 'assistant', content: string) {
    if (!this.sessionId) return;
    try {
      await this.history.saveMessage(this.sessionId, this.messages.length, role, content);
    } catch (error) {
      this.historyWarning = `Uma mensagem não foi salva no histórico: ${this.errorText(error)}`;
    }
  }

  saveDraft() {
    if (!this.sessionId) return;
    try {
      localStorage.setItem(this.draftStorageKey, JSON.stringify({
        sessionId: this.sessionId,
        sessionStartedAt: this.sessionStartedAt,
        messages: this.messages,
        draft: this.draft,
        sessionGoal: this.sessionGoal,
      }));
    } catch { /* Session transcript remains available in Supabase. */ }
  }

  private recordTelemetry(operation: string, durationMs: number, succeeded: boolean, failureCode: string | null = null) {
    void this.history.recordTechnicalEvent(this.sessionId || null, operation, durationMs, succeeded, failureCode);
    try {
      const key = 'speaking-technical-events-v1';
      const stored = JSON.parse(localStorage.getItem(key) ?? '[]');
      const events = Array.isArray(stored) ? stored : [];
      events.push({ operation, durationMs: Math.round(durationMs), succeeded, failureCode, at: new Date().toISOString() });
      localStorage.setItem(key, JSON.stringify(events.slice(-50)));
    } catch { /* Best-effort local diagnostics; no transcript or audio is stored. */ }
  }

  private failureCode(error: unknown) {
    const message = this.errorText(error).toLowerCase();
    if (message.includes('expirou') || message.includes('entre na sua conta')) return 'authentication';
    if (message.includes('limite') || message.includes('429')) return 'rate_limit';
    if (message.includes('configurado') || message.includes('503')) return 'configuration';
    if (message.includes('resposta inválida') || message.includes('dados incompletos')) return 'invalid_response';
    return 'request_failed';
  }

  private formatEvaluation(evaluation: import('../core/speaking-history.service').SpeakingEvaluation) {
    const scores = evaluation.scores;
    const priorities = evaluation.priorities.map((item, index) => `${index + 1}. ${item}`).join('\n');
    return `Relatório da sessão\n\n${evaluation.summary}\n\nNotas automáticas baseadas apenas na transcrição (estimativas, não medem habilidade oral): Fluência textual ${scores.fluency}/10, Gramática ${scores.grammar}/10, Vocabulário ${scores.vocabulary}/10, Adequação das respostas ${scores.comprehension}/10. Pronúncia, ritmo e clareza da fala não são avaliados nesta conversa.${priorities ? `\n\nPrioridades para a próxima prática:\n${priorities}` : ''}`;
  }

  private scrollConversationToBottom() {
    requestAnimationFrame(() => {
      const pane = this.conversationPane?.nativeElement;
      if (pane) pane.scrollTop = pane.scrollHeight;
    });
  }

  private errorText(error: unknown) {
    return error instanceof Error ? error.message : 'Não foi possível continuar a aula agora.';
  }

  private validGoal(value: unknown): value is string {
    return typeof value === 'string' && this.practiceGoals.includes(value);
  }

}
