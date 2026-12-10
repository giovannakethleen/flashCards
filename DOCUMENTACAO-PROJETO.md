# Documentação do projeto FlashCards

Este documento reúne a estrutura e o estado atual do FlashCards: tecnologias, funcionalidades, integrações, configuração e formas de execução. É uma referência técnica do projeto, não um histórico cronológico de cada alteração feita.

Para instruções de configuração detalhadas, especialmente para Supabase, Netlify, tradução e pronúncia, consulte também o [README.md](./README.md).

## Visão geral

FlashCards é uma aplicação web para apoiar o estudo de inglês por meio de cartões com frases em contexto. O projeto inclui autenticação, revisão espaçada simples, acompanhamento de atividade, plano de estudos, recursos de áudio e suporte a instalação como PWA.

Os dados dos cartões e das atividades ficam no Supabase. Tradução automática e avaliação automática de pronúncia são integrações opcionais, desligadas por padrão e executadas por Supabase Edge Functions.

## Tecnologias e linguagens

| Tecnologia ou linguagem | Uso no projeto |
|---|---|
| TypeScript | Aplicação Angular, componentes, serviços e Edge Functions |
| HTML | Templates da interface e documento inicial |
| SCSS | Estilos globais e estilos das telas |
| SQL / PostgreSQL | Estrutura do banco, políticas RLS, funções e registro de atividade no Supabase |
| JavaScript (ES modules) | Script Node.js que gera a configuração do Supabase para o build |
| Deno | Runtime das Supabase Edge Functions; dependências e aliases estão em `supabase/functions/deno.json` |
| JSON | Configurações do Angular, TypeScript, PWA, variáveis de exemplo e dados de cartões |
| Markdown | Documentação do projeto |

### Principais dependências

- Angular 21, com componentes standalone e roteamento do Angular.
- TypeScript 5.9 e RxJS 7.
- Supabase JS 2 para autenticação, banco de dados e chamadas às Edge Functions.
- Angular Service Worker para recursos de PWA.
- Node.js 20 LTS recomendado para desenvolvimento e build.
- npm 11 indicado pelo campo `packageManager` do projeto.

## Estrutura de pastas

```text
.
├── public/                 Arquivos públicos servidos junto com a aplicação
│   ├── icons/              Ícones do PWA
│   ├── images/             Imagens
│   ├── manifest.webmanifest
│   └── supabase-config.json Configuração gerada durante start/build; não versionar
├── scripts/
│   └── generate-supabase-config.mjs
├── src/
│   ├── main.ts             Inicialização, leitura da configuração e bootstrap Angular
│   ├── index.html
│   ├── styles.scss         Estilos globais
│   └── app/
│       ├── app.ts / app.html / app.scss
│       ├── app.config.ts   Providers da aplicação e registro do Service Worker
│       ├── app.routes.ts   Rotas e proteção das áreas autenticadas
│       ├── auth/           Tela de autenticação
│       ├── cards/          Lista, cadastro, serviço e prática dos cartões
│       ├── core/           Autenticação, guard, Supabase, áudio e integrações
│       ├── dashboard/      Início e tarefas de hoje
│       ├── progress/       Progresso do curso e estatísticas
│       ├── settings/       Configurações e backup
│       ├── review/         Fluxo de revisão de cartões
│       └── study-plan/     Plano de estudos e respectivo serviço
├── supabase/
│   ├── *.sql               Tabelas, políticas, funções e migrações SQL
│   └── functions/          Edge Functions
├── netlify.toml
└── angular.json
```

### Responsabilidades principais do código Angular

- `src/main.ts`: carrega `supabase-config.json`, valida o formato e inicializa a aplicação.
- `src/app/app.routes.ts`: define as telas de login, painel, cartões, cadastro, revisão e plano de estudos. As rotas internas usam `AuthGuard` e `WorkspaceShellComponent`.
- `src/app/core/auth.service.ts`: encapsula autenticação Supabase e expõe o estado da sessão.
- `src/app/core/supabase.ts`: cria e disponibiliza o cliente Supabase e os sinalizadores das integrações opcionais.
- `src/app/cards/card.service.ts`: operações de cartões, revisões e estatísticas.
- `src/app/core/speech.service.ts`: reprodução de fala usando a Web Speech API do navegador.
- `src/app/core/pronunciation.service.ts`: envio autenticado da gravação para avaliação e validação da resposta.
- `src/app/core/translation.service.ts`: chamada autenticada da tradução e validação do uso retornado.
- `src/app/study-plan/study-plan.service.ts`: consulta e atualização das atividades do plano.

## Funcionalidades implementadas

- **Autenticação:** cadastro, entrada, saída e recuperação de senha via Supabase Auth.
- **Cartões:** cadastro de frases em inglês e sua tradução, com campos de apoio como palavra em foco, categoria, origem e informação de áudio.
- **Revisão:** até 30 cartões por dia, priorizando revisões vencidas e limitando a 10 cartões novos. O limite diário considera as revisões já registradas naquele dia.
- **Início:** contagem para a viagem confirmada, tarefas planejadas para hoje, cronômetro de atividade, registro do tempo real e observação ao concluir; inclui um cronômetro do modo dia mínimo de 30 minutos.
- **Progresso:** acompanhamento do curso e de atividade registrada, evidência semanal editável e tentativas salvas para quatro situações de viagem (aeroporto, hospedagem, restaurante e informações). Os registros documentam prática e não certificam nível CEFR.
- **Plano de estudos:** rotina padrão de aproximadamente 7 horas semanais, meta semanal configurável e compartilhada pela conta, registro e conclusão de atividades, visualização de revisões previstas e atalho para criar cartões a partir do resumo.
- **Coleção e observações:** a coleção reúne busca, filtros e ação para adicionar frases; a página separada de Notas foi retirada da navegação. Notas antigas permanecem no banco; observações de prática podem ser registradas ao concluir atividades.
- **Configurações:** exportação JSON e importação que preserva os cartões existentes. Importar o mesmo arquivo novamente pode criar cópias.
- **Sugestões com IA:** página dedicada `Criar com IA` disponível no menu, também acessível pelos botões das atividades do plano. Gera flashcards a partir de um resumo fornecido pela pessoa; frente e tradução/resposta em português podem ser revisadas antes de salvar.
- **Pronúncia:** reprodução de texto e gravação local para prática; quando habilitada, a avaliação automática usa uma Edge Function e Azure Speech.
- **Tradução:** quando habilitada, uma frase em inglês pode ser enviada para tradução automática de rascunho para português brasileiro. O texto permanece editável antes de ser salvo.
- **PWA:** manifesto, ícones e cache de recursos estáticos por meio do Angular Service Worker.
- **Importação/exportação de dados:** o README descreve suporte a JSON; `exemplos-cartoes.json` contém exemplos de cartões.

## Dados e integração com Supabase

O front-end usa a Publishable key, que é pública por definição, e não deve receber uma chave `service_role` ou `sb_secret_`. A proteção dos dados é feita no banco, com Row Level Security (RLS), vinculando registros ao usuário autenticado.

| Arquivo | Finalidade |
|---|---|
| `supabase/flashcards.sql` | Tabela `flashcards`, índices e política para cada usuário gerenciar os próprios cartões |
| `supabase/flashcard-level.sql` | Migração que adiciona o nível opcional de inglês a instalações existentes |
| `supabase/activity-calendar.sql` | Tabela de atividade, registro de criação/revisão e funções para o calendário |
| `supabase/speaking-history-rls-fix.sql` | Migração idempotente para corrigir políticas RLS antigas nas mensagens do histórico de speaking |
| `supabase/card-maintenance-functions.sql` | Substituição transacional da coleção e resumo agregado das estatísticas |
| `supabase/study-plan.sql` | Tabela e políticas das atividades do plano de estudos |
| `supabase/course-progress.sql` | Meta única do curso, lições, metas diária/semanal/de lições/conversação, registros de tempo e aulas de speaking |
| `supabase/study-notes.sql` | Estrutura legada de notas livres/diárias, tags e vínculos opcionais com data e lição; preservada para não apagar dados existentes |
| `supabase/study-plan-course-completion.sql` | Vínculo das atividades com lições e conclusão transacional com registro de minutos e observação |
| `supabase/study-evidence.sql` | Tabelas legadas de evidência semanal e tentativas textuais das missões de viagem; registros preservados |
| `supabase/study-plan-weekly-template.sql` | Substituição transacional das atividades futuras não concluídas da rotina semanal |
| `supabase/translation-usage.sql` | Migração que remove as tabelas antigas de cota da tradução |
| `supabase/functions/translate-card/index.ts` | Edge Function autenticada que encaminha a solicitação de tradução |
| `supabase/functions/pronunciation-assessment/index.ts` | Edge Function autenticada que valida o áudio e encaminha a avaliação de pronúncia |
| `supabase/functions/generate-flashcards/index.ts` | Edge Function autenticada que solicita sugestões de flashcards ao Gemini |

O SQL deve ser aplicado ao projeto Supabase antes de usar os recursos correspondentes. A configuração detalhada e os limites das integrações estão no [README.md](./README.md).

No acompanhamento do curso, `goals.departure_date` é a data de referência para contagem, ritmo e previsões quando `departure_date_confirmed` está ativo. A migração adiciona essa confirmação sem substituir os valores existentes; enquanto a data não for confirmada em Configurações, contagem e previsões de viagem mostram um estado vazio. `target_date` permanece por compatibilidade e é sincronizada quando a data de embarque é salva. A meta única considera 120 lições dos níveis 2 a 6; testes de progresso continuam registrados separadamente. No Plano, o estado de carregamento, o erro e a ausência de lições são apresentados separadamente.

As metas ficam na mesma linha de `goals`: `daily_minutes_goal`, `weekly_minutes_goal`, `weekly_lesson_goal` e `weekly_conversation_goal`. A tela Configurações é a fonte única para a viagem e para esses valores, que alimentam Início, Plano e Progresso. O Plano compara as horas e a quantidade semanal de lições/conversas configuradas com a rotina; se ela não comportar a meta ou o ritmo necessário até a viagem, exibe um aviso. A substituição da rotina mostra uma prévia e só altera atividades futuras da própria rotina que ainda não foram concluídas; tarefas concluídas, manuais e histórico permanecem intactos. A função SQL executa remoção e criação dentro da mesma transação.

A projeção de horas usa o primeiro registro real de tempo; o ritmo das lições parte da primeira lição concluída, ou do dia atual quando ainda não há lições concluídas. Nenhum desses cálculos depende de uma data inicial codificada no front-end. A data inicial criada pelo SQL é apenas sugestão; a interface exige que a pessoa informe e confirme a data real antes de habilitar previsões.

Concluir uma tarefa pelo Início chama `complete_study_plan_activity`, que salva status, duração real e observação na mesma transação e registra os minutos em `study_time_logs`. A tela separada de Notas foi retirada da navegação; a rota antiga redireciona para Plano. Os registros antigos das tabelas de notas não são apagados. As seções de evidência semanal, cartões mais difíceis e marcos práticos de viagem foram retiradas da tela Progresso; os respectivos dados legados permanecem no banco.

### Revisão dos cartões

A função `record_flashcard_review` valida o resultado e registra a revisão. Os intervalos atualmente definidos no SQL são:

| Resultado | Próxima revisão |
|---|---:|
| `miss` | 1 hora |
| `hard` | 1 dia |
| `remembered` | 3 dias |
| `easy` | 7 dias |

O registro de atividade permite contar revisões e cartões únicos estudados em cada dia. A migração do calendário preenche a atividade de criação para cartões já existentes, mas não consegue recuperar revisões antigas que não haviam sido registradas.

### Integrações opcionais e privacidade

- `PRONUNCIATION_ASSESSMENT_ENABLED` controla a avaliação automática. A gravação é solicitada por ação explícita e pode ser reproduzida localmente sem avaliação. Quando enviada, a Edge Function aceita áudio WAV PCM mono de 16 kHz, limitado a 15 segundos e 512 KB; os segredos Azure ficam apenas nos segredos da função.
- `TRANSLATION_ENABLED` controla a disponibilidade da tradução no front-end. Habilite-a somente depois de publicar/configurar a Edge Function `translate-card`; o texto é encaminhado pelo Supabase à API de tradução configurada. Cada texto tem limite de 1.000 caracteres; não há contadores ou cota mensal do app. A migração `translation-usage.sql` remove as tabelas antigas de uso, se ainda existirem.
- As duas integrações estão desativadas por padrão. É necessário habilitar a configuração no build e no servidor conforme o [README.md](./README.md); nunca coloque chaves privadas no navegador, `.env` versionado ou variáveis públicas de hospedagem.

## Configuração e execução local

1. Instale Node.js 20 LTS e npm.
2. Crie o `.env` local a partir do exemplo:

   ```powershell
   Copy-Item .env.example .env
   ```

3. Configure `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY`. As opções `PRONUNCIATION_ASSESSMENT_ENABLED` e `TRANSLATION_ENABLED` devem permanecer `false` até que as integrações estejam configuradas.
4. Instale as dependências e inicie o servidor:

   ```powershell
   npm install
   npm start
   ```

O script `scripts/generate-supabase-config.mjs` lê variáveis do ambiente e do `.env`, valida a URL e gera `public/supabase-config.json`. As variáveis de ambiente do processo têm precedência sobre as do `.env`. O arquivo gerado é ignorado pelo Git e deve ser tratado como artefato de build, ainda que a Publishable key nele contida seja pública.

Comandos disponíveis:

| Comando | Ação |
|---|---|
| `npm start` | Gera a configuração e inicia `ng serve` |
| `npm run build` | Gera a configuração e cria o build de produção |
| `npm run watch` | Gera a configuração e compila em modo watch de desenvolvimento |
| `npm test` | Executa `ng test` |

## Build e publicação

- **Angular:** `angular.json` define `src/main.ts` como entrada, SCSS como linguagem de estilo e limites de tamanho para o build de produção. O Service Worker é ativado fora do modo de desenvolvimento.
- **Netlify:** `netlify.toml` define `npm run build`, publica `dist/flashcards/browser` e reescreve rotas para `index.html`. As variáveis necessárias devem ser definidas na configuração do site antes do deploy.

## Qualidade e testes

O TypeScript está configurado em modo estrito, incluindo verificações estritas de templates Angular. O projeto define `npm test` para `ng test`; na estrutura inspecionada para esta documentação não foram encontrados arquivos de teste `*.spec.ts` ou `*.test.ts`.

## Arquivos úteis

- [README.md](./README.md): instruções operacionais, passos de configuração e detalhes completos de implantação e integrações.
- [exemplos-cartoes.json](./exemplos-cartoes.json): exemplo de conteúdo para cartões.
- [package.json](./package.json): scripts e dependências.
- [angular.json](./angular.json): configuração do build Angular.
- [.env.example](./.env.example): nomes e valores ilustrativos das variáveis de ambiente; não contém credenciais reais.
- [ngsw-config.json](./ngsw-config.json): recursos armazenados pelo Service Worker.
