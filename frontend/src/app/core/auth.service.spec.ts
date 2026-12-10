import { AuthService } from './auth.service';

function token(rol: 'admin' | 'auditor' | 'superadmin'): string {
  const payload = btoa(JSON.stringify({ sub: `${rol}@face.unt.edu.ar`, rol }))
    .replace(/=+$/, '');
  return `x.${payload}.y`;
}

describe('AuthService roles', () => {
  const auth = new AuthService();

  afterEach(() => auth.clear());

  it('treats superadmin as admin without granting the reverse privilege', () => {
    auth.setToken(token('superadmin'));
    expect(auth.hasRole('admin')).toBeTrue();
    expect(auth.hasRole('superadmin')).toBeTrue();

    auth.setToken(token('admin'));
    expect(auth.hasRole('admin')).toBeTrue();
    expect(auth.hasRole('superadmin')).toBeFalse();

    auth.setToken(token('auditor'));
    expect(auth.hasRole('admin')).toBeFalse();
    expect(auth.hasRole('superadmin')).toBeFalse();
  });
});
