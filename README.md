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

1. `study-plan.sql` e `course-progress.sql`
2. `study-notes.sql`
3. `study-plan-course-completion.sql`
4. `study-evidence.sql`
5. `study-plan-weekly-template.sql`

Ao atualizar uma instalação existente, execute novamente os scripts `study-plan.sql`, `course-progress.sql`, `study-plan-course-completion.sql` e `study-plan-weekly-template.sql`. As migrações preservam as atividades e o progresso já registrados. `course-progress.sql` mantém uma única meta de curso e adiciona metas diária, semanal, de lições e de conversação; data da viagem e metas podem ser alteradas em Configurações. A data sugerida no banco continua não confirmada e não é usada em contagens ou previsões até a pessoa informar e confirmar a data real.

Para remover os antigos contadores mensais/diários da tradução de um projeto que já os tenha criado, execute `translation-usage.sql` uma vez. Isso apaga somente os registros agregados desses contadores; a tradução continua funcionando sem cota mensal do app. A Edge Function ainda limita cada texto a 1.000 caracteres.

Ao salvar a rotina semanal no Plano, o app mostra uma prévia da substituição das tarefas futuras geradas pela própria rotina até a data da viagem. A confirmação atualiza as tarefas futuras não concluídas em uma operação transacional; atividades concluídas, tarefas manuais e histórico são preservados.

`study-notes.sql` continua no banco para preservar notas já salvas; a página separada de Notas foi retirada da navegação e seu endereço antigo redireciona para Plano. Observações curtas agora podem ser registradas ao concluir uma tarefa. A seção de evidência semanal e os marcos práticos de viagem foram removidos da interface; registros antigos permanecem no banco. As migrações não apagam atividades, notas ou tentativas existentes.

O plano semanal padrão propõe cerca de 7 horas de prática, além do curso da EF. Rotinas que já foram salvas no navegador são mantidas; a nova carga padrão vale para quem ainda não personalizou a rotina.

As Edge Functions exigem usuário autenticado e mantêm limites de tamanho: 1.000 caracteres por
texto de tradução e 5.000 caracteres por solicitação ao Gemini. Configure `GEMINI_API_KEY`
somente como segredo da Edge Function.

Novas inscrições estão desativadas em `supabase/config.jsonc` e o formulário não oferece cadastro.
Para o projeto Supabase hospedado, aplique a mesma configuração no Dashboard: **Authentication →
Sign In / Providers → User Signups → desative Allow new users to sign up**. Isso preserva o login
das contas existentes.

Para uma instalação nova dos flashcards, comece por `flashcards.sql`, `activity-calendar.sql` e `card-maintenance-functions.sql`. Mantenha o Row Level Security habilitado.

## Build e publicação

```bash
npm run build
```

O deploy atual é feito pelo Netlify. O comando e a pasta de publicação já estão definidos em `netlify.toml`; configure no Netlify `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` antes do deploy.

Os recursos opcionais de tradução e avaliação de pronúncia ficam desligados por padrão. Consulte `DOCUMENTACAO-PROJETO.md` e os arquivos em `supabase/` para detalhes técnicos e integrações.

Para habilitar a tradução automática, configure `TRANSLATION_ENABLED=true` no `.env` local ou no ambiente de build e publique/configure a Edge Function `translate-card` no Supabase. Sem essa configuração, o app informa que a integração está desativada e mantém a tradução manual disponível.
