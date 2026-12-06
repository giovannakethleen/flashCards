import { ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';

import { FlashcardGenerationService } from '../core/flashcard-generation.service';
import { features } from '../core/features';
import { CourseProgressService, type CourseLesson } from './course-progress.service';
import { StudyPlanService, type StudyNote } from './study-plan.service';

@Component({
  selector: 'app-study-notes',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './study-notes.html',
  styleUrl: './study-notes.scss',
})
export class StudyNotesComponent implements OnInit, OnDestroy {
  readonly features = features;
  notes: StudyNote[] = [];
  courseLessons: CourseLesson[] = [];
  selectedNote: StudyNote | null = null;
  noteSearch = '';
  noteTagFilter = '';
  noteTagDraft = '';
  notePreview = false;
  private noteTextarea?: HTMLTextAreaElement;
  notesLoading = false;
  lessonsLoading = false;
  lessonsError = '';
  notesError = '';
  creatingNote = false;
  deletingNote = false;
  notePendingDelete: StudyNote | null = null;
  freeNoteStatus = '';
  noteAiError = '';
  noteExplanation = '';
  explainingNote = false;
  private freeNoteTimer: ReturnType<typeof setTimeout> | null = null;
  private freeNoteSaveVersion = 0;
  linkedActivityDate = '';
  linkedActivityLessonId = '';
  linkedActivityReference = '';

  constructor(
    private readonly service: StudyPlanService,
    private readonly courseProgress: CourseProgressService,
    private readonly flashcardGeneration: FlashcardGenerationService,
    private readonly router: Router,
    private readonly route: ActivatedRoute,
    private readonly changeDetector: ChangeDetectorRef,
  ) {}

  ngOnInit() {
    const date = this.route.snapshot.queryParamMap.get('date') ?? '';
    this.linkedActivityDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
    this.linkedActivityLessonId = this.route.snapshot.queryParamMap.get('lesson') ?? '';
    this.linkedActivityReference = this.route.snapshot.queryParamMap.get('reference') ?? '';
    void this.loadNotes();
    void this.loadCourseLessons();
  }

  ngOnDestroy() {
    if (this.freeNoteTimer && this.selectedNote) {
      clearTimeout(this.freeNoteTimer);
      void this.service.updateNote(
        this.selectedNote.id,
        this.selectedNote.title,
        this.selectedNote.content,
        this.selectedNote.tags ?? [],
        this.selectedNote.linked_date,
        this.selectedNote.course_lesson_id,
      ).catch((error: unknown) => {
        this.freeNoteStatus =
          error instanceof Error ? error.message : 'Não foi possível salvar a nota.';
      });
    }
  }
  get filteredNotes() {
    const query = this.noteSearch.trim().toLocaleLowerCase();
    return [...this.notes].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).filter((note) =>
      (!query || note.title.toLocaleLowerCase().includes(query) || note.content.toLocaleLowerCase().includes(query) || (note.tags ?? []).some((tag) => tag.toLocaleLowerCase().includes(query))) &&
      (!this.noteTagFilter || (note.tags ?? []).includes(this.noteTagFilter)));
  }

  get allNoteTags() { return [...new Set(this.notes.flatMap((note) => note.tags ?? []))].sort(); }

  get hasLinkedActivityContext() {
    return Boolean(this.linkedActivityDate || this.linkedActivityLessonId || this.linkedActivityReference);
  }

  courseLessonLabel(lessonId: string | null) {
    if (!lessonId) return '';
    const lesson = this.courseLessons.find((item) => item.id === lessonId);
    return lesson
      ? `Nível ${lesson.level} · unidade ${lesson.unit} · lição ${lesson.lesson}`
      : 'Lição indisponível';
  }

  formatLinkedDate(value: string) {
    const date = new Date(`${value}T12:00:00`);
    return Number.isNaN(date.getTime())
      ? value
      : new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
  }

  async loadCourseLessons() {
    this.lessonsLoading = true;
    this.lessonsError = '';
    try {
      this.courseLessons = await this.courseProgress.listLessons();
    } catch (error) {
      this.lessonsError =
        error instanceof Error ? error.message : 'Não foi possível carregar as lições do curso.';
    } finally {
      this.lessonsLoading = false;
      this.changeDetector.markForCheck();
    }
  }

  addNoteTag(event?: Event) {
    event?.preventDefault();
    const note = this.selectedNote;
    const tag = this.noteTagDraft.trim().replace(/^#/, '').slice(0, 30);
    if (!note || !tag || (note.tags ?? []).some((item) => item.toLowerCase() === tag.toLowerCase())) return;
    note.tags = [...(note.tags ?? []), tag]; this.noteTagDraft = ''; this.scheduleNoteSave();
  }

  removeNoteTag(tag: string) {
    if (!this.selectedNote) return;
    this.selectedNote.tags = (this.selectedNote.tags ?? []).filter((item) => item !== tag); this.scheduleNoteSave();
  }

  registerNoteTextarea(element: HTMLTextAreaElement) { this.noteTextarea = element; }

  formatNote(mark: 'bold' | 'italic' | 'code' | 'heading' | 'bullet' | 'number') {
    const note = this.selectedNote;
    const area = this.noteTextarea;
    if (!note || !area) return;
    const start = area.selectionStart;
    const end = area.selectionEnd;
    const selected = note.content.slice(start, end);
    let replacement: string;
    if (mark === 'heading') replacement = selected.split('\n').map((line) => `## ${line}`).join('\n');
    else if (mark === 'bullet') replacement = selected.split('\n').map((line) => `- ${line}`).join('\n');
    else if (mark === 'number') replacement = selected.split('\n').map((line, index) => `${index + 1}. ${line}`).join('\n');
    else { const token = mark === 'bold' ? '**' : mark === 'italic' ? '*' : '`'; replacement = `${token}${selected || 'texto'}${token}`; }
    note.content = note.content.slice(0, start) + replacement + note.content.slice(end);
    this.scheduleNoteSave();
    requestAnimationFrame(() => { area.focus(); area.setSelectionRange(start, start + replacement.length); });
  }

  renderMarkdown(source: string): string {
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\"/g, '&quot;').replace(/'/g, '&#39;');
    const inline = (s: string) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\*([^*]+)\*/g, '<em>$1</em>');
    const lines = source.replace(/\r/g, '').split('\n'); const out: string[] = [];
    for (let i = 0; i < lines.length;) {
      if (lines[i].startsWith('```')) { const code: string[] = []; i++; while (i < lines.length && !lines[i].startsWith('```')) code.push(lines[i++]); i++; out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`); continue; }
      if (/^\|.*\|$/.test(lines[i]) && i + 1 < lines.length && /^\|[\s:|-]+\|$/.test(lines[i + 1])) { const rows: string[][] = [lines[i].split('|').slice(1, -1).map((x) => x.trim())]; i += 2; while (i < lines.length && /^\|.*\|$/.test(lines[i])) rows.push(lines[i++].split('|').slice(1, -1).map((x) => x.trim())); out.push(`<table><thead><tr>${rows[0].map((x) => `<th>${inline(x)}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map((r) => `<tr>${r.map((x) => `<td>${inline(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`); continue; }
      const h = /^(#{1,6})\s+(.+)$/.exec(lines[i]); if (h) { const n = h[1].length; out.push(`<h${n}>${inline(h[2])}</h${n}>`); i++; continue; }
      if (/^\s*[-*+]\s+/.test(lines[i])) { const a: string[] = []; while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) a.push(`<li>${inline(lines[i++].replace(/^\s*[-*+]\s+/, ''))}</li>`); out.push(`<ul>${a.join('')}</ul>`); continue; }
      if (/^\s*\d+\.\s+/.test(lines[i])) { const a: string[] = []; while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) a.push(`<li>${inline(lines[i++].replace(/^\s*\d+\.\s+/, ''))}</li>`); out.push(`<ol>${a.join('')}</ol>`); continue; }
      if (lines[i].trim()) out.push(`<p>${inline(lines[i])}</p>`); i++;
    }
    return out.join('');
  }

  async loadNotes() {
    this.notesLoading = true;
    this.notesError = '';
    try {
      this.notes = await this.service.listNotes();
      if (this.selectedNote) {
        this.selectedNote =
          this.notes.find((note) => note.id === this.selectedNote?.id) ?? null;
      }
      if (!this.selectedNote && this.notes.length) {
        this.selectedNote = this.notes[0];
      }
    } catch (error) {
      this.notesError =
        error instanceof Error ? error.message : 'Não foi possível carregar suas notas.';
    } finally {
      this.notesLoading = false;
      this.changeDetector.markForCheck();
    }
  }

  selectNote(note: StudyNote) {
    const previous = this.selectedNote;
    if (previous && previous.id !== note.id && this.freeNoteTimer) {
      clearTimeout(this.freeNoteTimer);
      this.freeNoteTimer = null;
      void this.service
        .updateNote(
          previous.id,
          previous.title,
          previous.content,
          previous.tags ?? [],
          previous.linked_date,
          previous.course_lesson_id,
        )
        .catch((error: unknown) => {
          this.notesError = error instanceof Error ? error.message : 'Não foi possível salvar a nota.';
          this.changeDetector.markForCheck();
        });
    }
    this.selectedNote = note;
    this.noteExplanation = '';
    this.noteAiError = '';
    this.freeNoteStatus = '';
  }

  async createFreeNote() {
    if (this.creatingNote) {
      return;
    }
    this.creatingNote = true;
    this.notesError = '';
    try {
      const note = await this.service.createNote('Nova nota');
      this.notes = [note, ...this.notes];
      this.selectedNote = note;
      this.noteSearch = '';
      this.noteExplanation = '';
    } catch (error) {
      this.notesError = error instanceof Error ? error.message : 'Não foi possível criar a nota.';
    } finally {
      this.creatingNote = false;
      this.changeDetector.markForCheck();
    }
  }

  async createLinkedNote() {
    if (this.creatingNote) return;
    this.creatingNote = true;
    this.notesError = '';
    try {
      const lesson = this.courseLessons.find((item) => item.id === this.linkedActivityLessonId);
      if (this.linkedActivityLessonId && !lesson) {
        this.notesError =
          this.lessonsError || 'A lição desta atividade ainda não está disponível para vincular.';
        return;
      }
      const reference =
        this.linkedActivityReference ||
        (lesson ? `Nível ${lesson.level}, unidade ${lesson.unit}, lição ${lesson.lesson}` : '');
      const title = reference ? `Atividade: ${reference}` : 'Nota do dia';
      const note = await this.service.createNote(
        title,
        '',
        this.linkedActivityDate || null,
        lesson?.id ?? null,
      );
      this.notes = [note, ...this.notes];
      this.selectedNote = note;
      this.noteSearch = '';
      this.noteExplanation = '';
    } catch (error) {
      this.notesError =
        error instanceof Error ? error.message : 'Não foi possível criar a nota da atividade.';
    } finally {
      this.creatingNote = false;
      this.changeDetector.markForCheck();
    }
  }

  scheduleNoteSave() {
    const note = this.selectedNote;
    if (!note) {
      return;
    }
    this.freeNoteStatus = 'Salvando...';
    if (this.freeNoteTimer) {
      clearTimeout(this.freeNoteTimer);
    }
    const version = ++this.freeNoteSaveVersion;
    this.freeNoteTimer = setTimeout(() => {
      this.freeNoteTimer = null;
      void this.service
        .updateNote(
          note.id,
          note.title,
          note.content,
          note.tags ?? [],
          note.linked_date,
          note.course_lesson_id,
        )
        .then(() => {
          note.updated_at = new Date().toISOString();
          this.notes = [...this.notes].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
          if (version === this.freeNoteSaveVersion && this.selectedNote?.id === note.id) {
            this.freeNoteStatus = 'Salvo';
          }
        })
        .catch((error: unknown) => {
          if (version === this.freeNoteSaveVersion && this.selectedNote?.id === note.id) {
            this.freeNoteStatus =
              error instanceof Error ? error.message : 'Não foi possível salvar a nota.';
          }
        })
        .finally(() => this.changeDetector.markForCheck());
    }, 1500);
  }

  deleteFreeNote(note: StudyNote) {
    this.notePendingDelete = note;
  }

  async confirmDeleteFreeNote() {
    const note = this.notePendingDelete;
    if (!note) return;
    this.notePendingDelete = null;
    if (this.freeNoteTimer) {
      clearTimeout(this.freeNoteTimer);
      this.freeNoteTimer = null;
    }
    this.deletingNote = true;
    this.notesError = '';
    try {
      await this.service.deleteNote(note.id);
      this.notes = this.notes.filter((item) => item.id !== note.id);
      this.selectedNote = this.notes[0] ?? null;
      this.noteExplanation = '';
      this.freeNoteStatus = '';
    } catch (error) {
      this.notesError =
        error instanceof Error ? error.message : 'Não foi possível excluir a nota.';
    } finally {
      this.deletingNote = false;
      this.changeDetector.markForCheck();
    }
  }

  createCardsFromNote(note: StudyNote) {
    if (note.content.trim().length > 5000) {
      this.noteAiError = 'A IA aceita até 5.000 caracteres. Reduza o texto da nota antes de continuar.';
      return;
    }
    try {
      window.sessionStorage.setItem('flashcards-ai-note-draft', note.content);
    } catch {
      this.noteAiError = 'Não foi possível preparar a nota para a geração com IA neste navegador.';
      return;
    }
    void this.router.navigate(['/generate-cards'], {
      queryParams: { source: `Nota: ${note.title}`.slice(0, 160) },
    });
  }

  async explainNote(note: StudyNote) {
    if (note.content.trim().length > 5000) {
      this.noteAiError = 'A IA aceita até 5.000 caracteres. Reduza o texto da nota antes de continuar.';
      return;
    }
    this.explainingNote = true;
    this.noteAiError = '';
    this.noteExplanation = '';
    try {
      this.noteExplanation = await this.flashcardGeneration.explain(note.content);
    } catch (error) {
      this.noteAiError =
        error instanceof Error ? error.message : 'Não foi possível explicar este conteúdo.';
    } finally {
      this.explainingNote = false;
      this.changeDetector.markForCheck();
    }
  }

  formatNoteDate(value: string) {
    return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' }).format(new Date(value));
  }
}
