import { Routes } from '@angular/router';

import { AuthGuard } from './core/auth.guard';
import { WorkspaceShellComponent } from './core/workspace-shell';

export const routes: Routes = [
  { path: '', redirectTo: '/dashboard', pathMatch: 'full' },
  {
    path: 'login',
    loadComponent: () => import('./auth/auth-page').then((m) => m.AuthPageComponent),
  },
  {
    path: '',
    component: WorkspaceShellComponent,
    canActivate: [AuthGuard],
    children: [
      {
        path: 'dashboard',
        loadComponent: () => import('./dashboard/dashboard').then((m) => m.DashboardComponent),
      },
      {
        path: 'cards',
        loadComponent: () => import('./cards/card-list').then((m) => m.CardListComponent),
      },
      {
        path: 'cards/new',
        loadComponent: () => import('./cards/quick-card-form').then((m) => m.QuickCardFormComponent),
      },
      {
        path: 'generate-cards',
        loadComponent: () =>
          import('./cards/flashcard-generator').then((m) => m.FlashcardGeneratorComponent),
      },
      {
        path: 'review',
        loadComponent: () => import('./review/review').then((m) => m.ReviewComponent),
      },
      {
        path: 'quiz',
        loadComponent: () => import('./quiz/quiz').then((m) => m.QuizComponent),
      },
      {
        path: 'progress',
        loadComponent: () => import('./progress/progress').then((m) => m.ProgressComponent),
      },
      {
        path: 'settings',
        loadComponent: () => import('./settings/settings').then((m) => m.SettingsComponent),
      },
      { path: 'plano', loadComponent: () => import('./study-plan/study-plan').then((m) => m.StudyPlanComponent) },
      { path: 'study-plan', redirectTo: 'plano' },
      { path: 'study-notes', redirectTo: 'plano' },
      { path: 'speaking/history', loadComponent: () => import('./teste/speaking-history').then((m) => m.SpeakingHistoryComponent) },
      { path: 'speaking', loadComponent: () => import('./teste/teste').then((m) => m.TesteComponent) },
      { path: 'teste', redirectTo: 'speaking' },
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
    ],
  },
  { path: '**', redirectTo: '/login' },
];
