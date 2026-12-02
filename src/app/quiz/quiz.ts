import { ChangeDetectorRef, Component, HostListener, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CardService, type FlashcardRecord } from '../cards/card.service';
import { CardAccessService } from '../cards/card-access.service';

type QuestionType = 'multiple_pt_en' | 'multiple_en_pt' | 'typed';
interface QuizQuestion { card: FlashcardRecord; type: QuestionType; options: string[]; answer: string; }
interface StoredAnswer { card_id: string; question_type: QuestionType; user_answer: string; is_correct: boolean; card?: FlashcardRecord; }
interface QuizRow { id: string; scope: string; total_questions: number; correct_count: number; duration_seconds: number; finished_at: string; retake_of: string | null; }

@Component({ selector: 'app-quiz', standalone: true, imports: [FormsModule, RouterLink], templateUrl: './quiz.html', styleUrl: './quiz.scss' })
export class QuizComponent implements OnInit, OnDestroy {
  cards: FlashcardRecord[] = []; sources: string[] = []; categories: string[] = [];
  source = ''; category = ''; difficultOnly = false; timerEnabled = false; mode: 'custom' | 'daily' | 'mock' = 'custom';
  stage: 'config' | 'run' | 'result' | 'history' | 'detail' = 'config';
  questions: QuizQuestion[] = []; answers: StoredAnswer[] = []; index = 0; selected = ''; typed = ''; revealed = false; almost = false;
  startedAt = 0; elapsed = 0; secondsLeft = 120; timer: ReturnType<typeof setInterval> | null = null;
  loading = true; saving = false; error = ''; quizScope = ''; quizId: string | null = null; retakeOf: string | null = null;
  history: QuizRow[] = []; selectedQuiz: QuizRow | null = null; historyAnswers: StoredAnswer[] = [];
  originalScores = new Map<string, number>();
  constructor(private cardsService: CardService, private access: CardAccessService, private route: ActivatedRoute, private cdr: ChangeDetectorRef) {}
  async ngOnInit() {
    try {
      this.cards = await this.cardsService.listCards();
      this.sources = [...new Set(this.cards.map(c => c.source?.trim()).filter((v): v is string => !!v))].sort();
      this.categories = [...new Set(this.cards.map(c => c.category?.trim()).filter((v): v is string => !!v))].sort();
      const view = this.route.snapshot.queryParamMap.get('view');
      if (view === 'history') { this.stage = 'history'; await this.loadHistory(); }
      const id = this.route.snapshot.queryParamMap.get('id');
      if (id) { this.stage = 'detail'; await this.openQuiz(id); }
    } catch { this.error = 'Não foi possível carregar seus cartões. Tente novamente.'; }
    finally { this.loading = false; this.cdr.markForCheck(); }
  }
  ngOnDestroy(){if(this.timer)clearInterval(this.timer);}
  get scopedCards() { return this.cards.filter(c => (!this.source || c.source === this.source) && (!this.category || c.category === this.category)).sort((a,b) => this.difficultOnly ? (b.mistake_count ?? 0) - (a.mistake_count ?? 0) : 0); }
  get current() { return this.questions[this.index] ?? null; }
  get progress() { return this.questions.length ? (this.answers.length / this.questions.length) * 100 : 0; }
  get percent() { return this.answers.length ? Math.round(this.answers.filter(a=>a.is_correct).length * 100 / this.answers.length) : 0; }
  get correctCount() { return this.answers.filter(a=>a.is_correct).length; }
  get hasWrongAnswers() { return this.answers.some(a=>!a.is_correct); }
  get elapsedLabel() { const n = this.stage === 'run' ? this.elapsed : this.selectedQuiz?.duration_seconds ?? this.elapsed; return `${Math.floor(n/60)}:${String(n%60).padStart(2,'0')}`; }
  async begin(kind: 'custom'|'daily'|'mock' = 'custom') {
    this.error=''; this.mode=kind; let pool = this.scopedCards;
    if (kind === 'daily') {
      const client=this.access.getClient(); const user=this.access.getCurrentUser(); const start=new Date(); start.setHours(0,0,0,0);
      const {data,error}=await client.from('flashcard_activity').select('card_id').eq('user_id',user.id).in('activity_type',['card_reviewed','quiz']).gte('occurred_at',start.toISOString());
      if(error) { this.error='Não foi possível localizar os cartões estudados hoje.'; return; }
      const ids=new Set((data??[]).map((x:any)=>x.card_id)); pool=pool.filter(c=>ids.has(c.id)).slice(0,5);
    }
    const count = kind === 'mock' ? Math.min(30, Math.max(20, pool.length)) : kind === 'daily' ? Math.min(5,pool.length) : pool.length;
    if (count < 4) { this.error='Esse escopo tem menos de 4 cartões. Adicione mais cartões para fazer a prova.'; return; }
    const shuffled=this.shuffle([...pool]); const picked=Array.from({length:count},(_,i)=>shuffled[i%shuffled.length]);
    this.questions=picked.map((card,i)=>({card,type:kind==='daily'||kind==='mock' ? (['multiple_pt_en','multiple_en_pt','typed'] as QuestionType[])[i%3] : (['multiple_pt_en','multiple_en_pt','typed'] as QuestionType[])[i%3], options:[], answer:card.english_text}));
    for(const q of this.questions) if(q.type!=='typed') q.options=this.optionsFor(q.card,q.type,pool);
    this.quizScope=[this.source,this.category].filter(Boolean).join(' · ') || (kind==='daily'?'Cartões estudados hoje':kind==='mock'?'Simulado do módulo':'Todos os cartões');
    this.answers=[]; this.index=0; this.selected=''; this.typed=''; this.revealed=false; this.almost=false; this.startedAt=Date.now(); this.elapsed=0; this.secondsLeft=120; this.stage='run'; this.quizId=null; this.retakeOf=null;
    this.startClock();
  }
  get scopeCount() { return this.scopedCards.length; }
  submit() {
    if(!this.current || this.revealed) return;
    const q=this.current; const raw=q.type==='typed'?this.typed:this.selected; if(!raw.trim()) return;
    const expected=q.type==='multiple_en_pt'?q.card.portuguese_text:q.card.english_text;
    const isCorrect=this.normalize(raw)===this.normalize(expected);
    this.almost=!isCorrect && q.type==='typed' && this.distance(this.normalize(raw),this.normalize(expected))<=2;
    if(this.almost) { this.selected=raw; this.revealed=true; return; }
    this.recordAnswer(raw,isCorrect);
  }
  decideAlmost(correct:boolean) { if(!this.current)return; this.recordAnswer(this.selected,correct); }
  private recordAnswer(raw:string,ok:boolean) { const q=this.current!; this.answers.push({card_id:q.card.id,question_type:q.type,user_answer:raw,is_correct:ok,card:q.card}); this.revealed=true; this.almost=false; this.selected=raw; }
  next() { if(this.index+1>=this.questions.length) { void this.finish(); return; } this.index++;this.selected='';this.typed='';this.revealed=false;this.almost=false; }
  async finish() {
    if(this.saving || this.stage!=='run')return; this.saving=true; if(this.timer){clearInterval(this.timer);this.timer=null;} this.elapsed=Math.floor((Date.now()-this.startedAt)/1000);
    try { const client=this.access.getClient(); const payload={p_scope:this.quizScope,p_total_questions:this.questions.length,p_correct_count:this.correctCount,p_duration_seconds:this.elapsed,p_answers:this.answers.map(({card_id,question_type,user_answer,is_correct})=>({card_id,question_type,user_answer,is_correct})),p_retake_of:this.quizId};
      payload.p_retake_of=this.retakeOf;
      const {data,error}=await client.rpc('finish_flashcard_quiz',payload); if(error)throw error; this.quizId=data as string;
      this.stage='result';
    } catch { this.error='Não foi possível salvar a prova. Verifique sua conexão e tente finalizar novamente.'; }
    finally { this.saving=false;this.cdr.markForCheck(); }
  }
  async loadHistory() { const client=this.access.getClient(),user=this.access.getCurrentUser(); const {data,error}=await client.from('quizzes').select('*').eq('user_id',user.id).order('finished_at',{ascending:false}); if(error)throw error;this.history=(data??[]) as QuizRow[];this.originalScores=new Map(this.history.map(q=>[q.id,q.correct_count/q.total_questions*100])); }
  async openQuiz(id:string) { const c=this.access.getClient(),u=this.access.getCurrentUser();const [qr,ar]=await Promise.all([c.from('quizzes').select('*').eq('id',id).eq('user_id',u.id).single(),c.from('quiz_answers').select('*, flashcards(id, english_text, portuguese_text, source, category)').eq('quiz_id',id).eq('user_id',u.id)]);if(qr.error||ar.error)throw qr.error||ar.error;this.selectedQuiz=qr.data as QuizRow;this.historyAnswers=(ar.data??[]).map((a:any)=>({...a,card:a.flashcards??undefined}));this.quizId=id;this.quizScope=this.selectedQuiz.scope;this.stage='detail'; }
  async retake(onlyErrors=false) { const records=this.stage==='result'?this.answers:this.historyAnswers;const source=onlyErrors?records.filter(a=>!a.is_correct):records;if(!source.length)return;this.retakeOf=this.selectedQuiz?.id??this.quizId;this.quizId=null;this.questions=source.filter(a=>a.card).map(a=>({card:a.card!,type:a.question_type,options:[],answer:a.card!.english_text}));for(const q of this.questions)if(q.type!=='typed')q.options=this.optionsFor(q.card,q.type,this.cards);this.answers=[];this.index=0;this.selected='';this.typed='';this.revealed=false;this.almost=false;this.startedAt=Date.now();this.elapsed=0;this.secondsLeft=120;this.stage='run';this.startClock(); }
  async showHistory(){this.stage='history';await this.loadHistory();}
  async openSelected(){if(this.selectedQuiz) {this.stage='detail';await this.openQuiz(this.selectedQuiz.id);}}
  date(value:string){return new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(new Date(value));}
  duration(seconds:number){return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;}
  score(q:QuizRow){return Math.round(q.correct_count*100/q.total_questions);}
  variation(q:QuizRow){const original=q.retake_of?this.originalScores.get(q.retake_of):undefined;if(original===undefined)return '';const delta=this.score(q)-original;return `${delta>0?'+':''}${delta}%`;}
  get scopeStats(){const keys=[...new Set(this.history.map(q=>q.scope))];return keys.map(scope=>{const rows=this.history.filter(q=>q.scope===scope);const vals=rows.map(q=>this.score(q));return {scope,best:Math.max(...vals),average:Math.round(vals.reduce((a,b)=>a+b,0)/vals.length)};});}
  getAnswer(q:StoredAnswer){return q.question_type==='multiple_en_pt'?q.card?.portuguese_text:q.card?.english_text;}
  private optionsFor(card:FlashcardRecord,type:Exclude<QuestionType,'typed'>,scope:FlashcardRecord[]){const english=type==='multiple_pt_en';const correct=english?card.english_text:card.portuguese_text;const text=(candidate:FlashcardRecord)=>english?candidate.english_text:candidate.portuguese_text;const scoped=[...new Set(this.shuffle(scope.filter(c=>c.id!==card.id).map(text).filter(value=>value!==correct)))];const local=scoped.slice(0,3);const used=new Set([correct,...local]);const other=[...new Set(this.shuffle(this.cards.filter(c=>c.id!==card.id).map(text).filter(value=>!used.has(value))))];return this.shuffle([correct,...local,...other.slice(0,Math.max(0,3-local.length))]);}
  @HostListener('document:keydown',['$event']) key(e:KeyboardEvent){if(this.stage!=='run')return;if(e.key==='Enter'){e.preventDefault();if(this.revealed){if(!this.almost)this.next();}else this.submit();return;}if(this.revealed)return;if(['1','2','3','4'].includes(e.key)&&this.current?.type!=='typed'){this.selected=this.current?.options[Number(e.key)-1]??'';e.preventDefault();}}
  private startClock(){if(this.timer)clearInterval(this.timer);this.timer=setInterval(()=>{this.elapsed=Math.floor((Date.now()-this.startedAt)/1000);if(this.timerEnabled&&this.mode==='daily'){this.secondsLeft--;if(this.secondsLeft<=0){this.secondsLeft=0;this.answers.push(...this.questions.slice(this.answers.length).map(q=>({card_id:q.card.id,question_type:q.type,user_answer:'',is_correct:false,card:q.card})));void this.finish();}}this.cdr.markForCheck();},1000);}
  private normalize(v:string){return v.toLocaleLowerCase().replace(/[’']/g,"'").replace(/\b(i|you|we|they|he|she|it|that|there|what|who|where|when|how|here)'m\b/g,'$1 am').replace(/\b(you|we|they|i)'re\b/g,'$1 are').replace(/\b(he|she|it|that|there|what|who|where|when|how|here)'s\b/g,'$1 is').replace(/\b(you|we|they|i)'ve\b/g,'$1 have').replace(/\b(he|she|it|that|there|what|who|where|when|how|here)'s\b/g,'$1 is').replace(/\b(don|doesn|didn|isn|aren|wasn|weren|hasn|haven|hadn|wouldn|couldn|shouldn|mustn|can)'t\b/g,(_m,p)=>({don:'do not',doesn:'does not',didn:'did not',isn:'is not',aren:'are not',wasn:'was not',weren:'were not',hasn:'has not',haven:'have not',hadn:'had not',wouldn:'would not',couldn:'could not',shouldn:'should not',mustn:'must not',can:'cannot'} as any)[p]).replace(/\bwon't\b/g,'will not').replace(/\bshan't\b/g,'shall not').replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/g,' ').trim();}
  private distance(a:string,b:string){const d=Array.from({length:a.length+1},(_,i)=>Array.from({length:b.length+1},(_,j)=>i===0?j:j===0?i:0));for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[a.length][b.length];}
  private shuffle<T>(items:T[]):T[]{for(let i=items.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[items[i],items[j]]=[items[j],items[i]];}return items;}
}
