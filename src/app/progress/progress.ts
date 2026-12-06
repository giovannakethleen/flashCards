import { Component } from '@angular/core';

import { CourseDashboardComponent } from '../study-plan/course-dashboard';

@Component({
  selector: 'app-progress',
  standalone: true,
  imports: [CourseDashboardComponent],
  template: `
    <main class="page">
      <header>
        <p class="eyebrow">SEU PROGRESSO</p>
        <h1>Progresso</h1>
        <p>Horas, lições e revisões são atividades registradas. Ainda não há autoavaliação CEFR nesta tela: o nível mostrado é apenas o andamento das lições EF, não uma certificação nem uma estimativa de proficiência.</p>
      </header>

      <section aria-labelledby="course-progress-title">
        <h2 id="course-progress-title">Curso e ritmo</h2>
        <app-course-dashboard />
      </section>
    </main>
  `,
  styles: [
    `
      :host { display: block; color: #e5e7eb; }
      .page { display: grid; gap: 28px; max-width: 1180px; margin: 0 auto; padding: 28px clamp(16px, 3vw, 36px); }
      .page > section { min-width: 0; }
      #course-progress-title { margin-bottom: 12px; }
      h1, h2, h3, p { margin-top: 0; }
      h1 { margin-bottom: 8px; }
      h2 { font-size: 1.15rem; }
      .eyebrow { margin-bottom: 8px; color: #67e8f9; font-size: .7rem; font-weight: 800; letter-spacing: .14em; }
      header > p:last-child { color: #9fb2cb; }
      @media (max-width: 650px) { .page { gap: 20px; padding-top: 20px; padding-bottom: 24px; } }
    `,
  ],
})
export class ProgressComponent {}
