# FlashCards

Aplicação pessoal para estudar inglês com flashcards, revisões, acompanhamento de progresso e plano de estudos.

**Acesse:** [gk-flashcard.netlify.app](https://gk-flashcard.netlify.app/)

## Executar localmente

Requisitos: Node.js 20+ e npm.

```bash
npm install
```

Copie `.env.example` para `.env` e preencha as credenciais públicas do seu projeto Supabase:

```dotenv
SUPABASE_URL=https://SEU-PROJETO.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_SUA_CHAVE
```

Depois inicie a aplicação:

```bash
npm start
```

O app estará disponível em `http://localhost:4200`. O `.env` é local e não deve ser enviado ao Git.

## Supabase

Configure as tabelas e funções necessárias executando os scripts SQL de `supabase/` no SQL Editor. Para o plano de estudos e o progresso do curso, aplique nesta ordem:

1. `study-plan.sql` e `study-notes.sql`
2. `course-progress.sql`
3. `study-plan-course-completion.sql`

Para uma instalação nova dos flashcards, comece por `flashcards.sql`, `activity-calendar.sql` e `card-maintenance-functions.sql`. Mantenha o Row Level Security habilitado.

## Build e publicação

```bash
npm run build
```

O deploy atual é feito pelo Netlify. O comando e a pasta de publicação já estão definidos em `netlify.toml`; configure no Netlify `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` antes do deploy.

Os recursos opcionais de tradução e avaliação de pronúncia ficam desligados por padrão. Consulte `DOCUMENTACAO-PROJETO.md` e os arquivos em `supabase/` para detalhes técnicos e integrações.
