import { Component } from '@angular/core';

import { DashboardFocusComponent } from './dashboard-focus';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [DashboardFocusComponent],
  templateUrl: './dashboard.html',
  styles: [
    `
      :host { display: block; min-height: 100%; color: #e5e7eb; }
      .main-content { width: min(100%, 1180px); margin: 0 auto; padding: 28px clamp(16px, 3vw, 36px); }
      .page-header { margin-bottom: 18px; }
      .page-header h1 { margin: 4px 0 0; font-size: 1.65rem; }
      .date-label { margin: 0; color: #9fb2cb; font-size: .82rem; }
    `,
  ],
})
export class DashboardComponent {}
