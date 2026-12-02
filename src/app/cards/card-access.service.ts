import { Injectable } from '@angular/core';
import type { SupabaseClient, User } from '@supabase/supabase-js';

import { AuthService } from '../core/auth.service';
import { getSupabaseClient } from '../core/supabase';

@Injectable({ providedIn: 'root' })
export class CardAccessService {
  constructor(private readonly auth: AuthService) {}

  getClient(): SupabaseClient {
    const client = getSupabaseClient();

    if (!client) {
      throw new Error(
        'Configure SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY no arquivo .env ou no ambiente de build.',
      );
    }

    return client;
  }

  getCurrentUser(): User {
    const user = this.auth.currentUser();

    if (!user) {
      throw new Error('Você precisa estar autenticado para acessar seus cartões.');
    }

    return user;
  }
}
