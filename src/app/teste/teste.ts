import { ChangeDetectorRef, Component, ElementRef, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { SpeechService } from '../core/speech.service';
import { SpeakingHistoryService } from '../core/speaking-history.service';
import { TutorService, type TutorMessage, type TutorReply } from '../core/tutor.service';

@Component({
  selector: 'app-teste',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './teste.html',
  styleUrl: './teste.scss',
})
export class TesteComponent {
  @ViewChild('conversationPane') private conversationPane?: ElementRef<HTMLDivElement>;

  messages: TutorMessage[] = [];
  draft = '';
  loading = false;
  listening = false;
  started = false;
  sessionFinished = false;
  errorMessage = '';
  historyWarning = '';
  private recognition: { stop: () => void } | null = null;
  private sessionId = '';
  private sessionStartedAt = 0;

  constructor(
    private readonly tutor: TutorService,
    private readonly history: SpeakingHistoryService,
    readonly speech: SpeechService,
    private readonly changeDetector: ChangeDetectorRef,
  ) {}

  async start() {
    this.started = true;
    this.sessionFinished = false;
    this.loading = true;
    this.errorMessage = '';
    this.historyWarning = '';
    try {
      const [previousReports, completedCount] = await Promise.all([
        this.history.recentReports(5),
        this.history.completedSessionCount(),
      ]);
      const session = await this.history.createSession();
      this.sessionId = session.id;
      this.sessionStartedAt = session.startedAt;
      const pastContext = previousReports.length
        ? `\nAvaliações das sessões anteriores para dar continuidade: ${JSON.stringify(previousReports)}. Reutilize naturalmente vocabulário já aprendido, retome erros recorrentes e aumente a dificuldade aos poucos. ${(completedCount + 1) % 5 === 0 ? 'Esta é uma nova etapa de avaliação comparativa; considere a evolução entre as avaliações anteriores.' : ''}`
        : '';
      const result = await this.tutor.respond([
        {
          role: 'user',
          text: `Comece a experiência. Apresente-se brevemente em português, diga que faremos uma pequena avaliação do meu nível e faça a primeira pergunta em inglês, adequada a iniciante. Faça apenas uma pergunta.${pastContext}`,
        },
      ]);
      this.messages.push({ role: 'assistant', text: result.reply });
      await this.persistMessage('assistant', result.reply);
      this.scrollConversationToBottom();
      this.speak(result.reply);
    } catch (error) {
      this.started = false;
      this.errorMessage = this.errorText(error);
    } finally {
      this.loading = false;
      this.changeDetector.markForCheck();
    }
  }

  async send() {
    const text = this.draft.trim();
    if (!text || this.loading || this.sessionFinished) return;
    this.loading = true;
    this.draft = '';
    this.messages.push({ role: 'user', text });
    await this.persistMessage('user', text);
    this.scrollConversationToBottom();
    await this.requestReply();
  }

  async finishSession() {
    if (this.loading || this.sessionFinished || this.messages.length < 2) return;
    const result = await this.requestReply(true);
    if (!result?.evaluation) {
      if (result) this.errorMessage = 'O relatório apareceu na conversa, mas veio sem a avaliação estruturada para salvar.';
      return;
    }
    try {
      await this.history.finishSession(this.sessionId, this.sessionStartedAt, result.evaluation);
      this.sessionFinished = true;
    } catch (error) {
      this.errorMessage = this.errorText(error);
    }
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
    this.started = false;
    this.sessionFinished = false;
    this.errorMessage = '';
    this.historyWarning = '';
  }

  private async requestReply(finish = false): Promise<TutorReply | null> {
    this.loading = true;
    this.errorMessage = '';
    try {
      const result = await this.tutor.respond(this.messages.slice(-12), finish);
      this.messages.push({ role: 'assistant', text: result.reply });
      await this.persistMessage('assistant', result.reply);
      this.scrollConversationToBottom();
      this.speak(result.reply);
      return result;
    } catch (error) {
      this.errorMessage = this.errorText(error);
      return null;
    } finally {
      this.loading = false;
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
    try {
      await this.history.saveMessage(this.sessionId, this.messages.length, role, content);
    } catch (error) {
      this.historyWarning = `Uma mensagem não foi salva no histórico: ${this.errorText(error)}`;
    }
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

}
