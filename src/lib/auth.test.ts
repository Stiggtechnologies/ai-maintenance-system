import { describe, it, expect, vi } from 'vitest';
import type { User } from '@supabase/supabase-js';
import { resolveAuthSource, signUp, type SignUpData } from './auth';

describe('Auth types', () => {
  it('SignUpData interface has required fields', () => {
    const data: SignUpData = {
      email: 'test@example.com',
      password: 'password123',
      fullName: 'Test User',
      company: 'Test Corp',
      role: 'admin',
      industry: 'tech',
    };

    expect(data.email).toBe('test@example.com');
    expect(data.fullName).toBe('Test User');
  });

  it('derives identity provenance from the verified user rather than browser flags', () => {
    const user = {
      id: 'entra-user',
      aud: 'authenticated',
      created_at: '2026-09-29T00:00:00Z',
      app_metadata: { provider: 'email', providers: ['email', 'azure'] },
      user_metadata: {},
      identities: [],
    } as unknown as User;

    expect(resolveAuthSource(user)).toBe('azure_ad');
  });
});

it('returns email confirmation to app sign-in without including the private draft URL', async () => {
  const { supabase } = await import('./supabase');
  const signup = vi.spyOn(supabase.auth, 'signUp').mockResolvedValue({
    data: { user: { id: 'evaluation-user' } as User, session: null },
    error: null,
  });
  const originalLocation = window.location.href;
  try {
    window.history.replaceState(null, '', '/?view=signup&returnTo=%2Fworkspace%2Fcases%2Fdraft-test');
    const result = await signUp({
      email: 'evaluator@example.test', password: 'fixture-only', fullName: 'Test Evaluator',
      company: 'Test Company', role: 'engineer', industry: 'manufacturing',
    });
    expect(signup).toHaveBeenCalledWith(expect.objectContaining({
      options: expect.objectContaining({ emailRedirectTo: window.location.origin + '/signin' }),
    }));
    expect(result).toEqual({ success: true, requiresConfirmation: true });
  } finally {
    signup.mockRestore();
    window.history.replaceState(null, '', originalLocation);
  }
});
