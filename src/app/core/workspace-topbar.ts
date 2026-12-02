import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-workspace-topbar',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './workspace-topbar.html',
  styleUrl: './workspace-topbar.scss',
})
export class WorkspaceTopbarComponent {
  readonly email = input('');
  readonly mobileMenuOpen = input(false);
  readonly menuToggle = output<void>();
  readonly signOut = output<void>();

  get userInitial() {
    return this.email().charAt(0).toUpperCase() || '?';
  }
}
