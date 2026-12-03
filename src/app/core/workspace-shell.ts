import { Component } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { AuthService } from './auth.service';
import { WorkspaceTopbarComponent } from './workspace-topbar';
import { features } from './features';

@Component({
  selector: 'app-workspace-shell',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet, WorkspaceTopbarComponent],
  templateUrl: './workspace-shell.html',
  styleUrl: './workspace-shell.scss',
})
export class WorkspaceShellComponent {
  readonly features = features;
  signOutError = '';
  mobileMenuOpen = false;

  constructor(
    public readonly auth: AuthService,
    private readonly router: Router,
  ) {}

  toggleMobileMenu() {
    this.mobileMenuOpen = !this.mobileMenuOpen;
  }

  closeMobileMenu() {
    this.mobileMenuOpen = false;
  }

  async signOut() {
    const { error } = (await this.auth.signOut()) ?? {};

    if (error) {
      this.signOutError = error.message || 'Não foi possível sair da conta.';
      return;
    }

    this.signOutError = '';
    await this.router.navigate(['/login']);
  }
}
