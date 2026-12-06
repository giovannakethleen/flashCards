# FlashCards

Aplicação pessoal para estudar inglês com flashcards, revisões, speaking e plano de estudos.

**Acesse:** [gk-flashcard.netlify.app](https://gk-flashcard.netlify.app/)

## Executar localmente

Requisitos: Node.js 20+ e npm.

```bash
npm install
```

Copie `.env.example` para `.env` e configure as credenciais públicas do Supabase:

```dotenv
SUPABASE_URL=https://SEU-PROJETO.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_SUA_CHAVE
```

Inicie o app:

```bash
npm start
```

Acesse `http://localhost:4200`. Não envie o arquivo `.env` ao Git.

## Supabase

Execute os scripts necessários da pasta `supabase/` no SQL Editor. Para uma instalação nova, comece por `flashcards.sql`, `activity-calendar.sql` e `card-maintenance-functions.sql`; configure também os scripts do plano e do progresso descritos em [DOCUMENTACAO-PROJETO.md](./DOCUMENTACAO-PROJETO.md).

Mantenha o Row Level Security habilitado. Os scripts de atualização preservam dados existentes; revise as instruções de cada migração antes de executá-la.

As Edge Functions usam `GEMINI_API_KEY` como segredo no Supabase. Nunca coloque essa chave no código ou no `.env` do frontend.

## Build e publicação

```bash
npm run build
```

A publicação é feita pelo Netlify. Configure `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` nas variáveis de ambiente do projeto. Consulte [DOCUMENTACAO-PROJETO.md](./DOCUMENTACAO-PROJETO.md) para detalhes de configuração e recursos opcionais.
