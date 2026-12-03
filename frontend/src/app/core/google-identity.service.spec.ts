import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { GoogleIdentityService } from './google-identity.service';


describe('GoogleIdentityService', () => {
  let originalClientId: string | undefined;

  beforeEach(() => {
    originalClientId = (environment as { googleClientId?: string }).googleClientId;
  });

  afterEach(() => {
    (environment as { googleClientId?: string }).googleClientId = originalClientId;
    delete (window as unknown as { google?: unknown }).google;
    TestBed.resetTestingModule();
  });

  it('inicializa GIS, renderiza el botón y entrega solo la credencial', async () => {
    (environment as { googleClientId?: string }).googleClientId = 'cliente-google';
    let googleCallback: ((response: { credential: string }) => void) | undefined;
    const initialize = jasmine.createSpy('initialize').and.callFake(
      (options: { callback: (response: { credential: string }) => void }) => {
        googleCallback = options.callback;
      },
    );
    const renderButton = jasmine.createSpy('renderButton');
    (window as unknown as { google: unknown }).google = {
      accounts: { id: { initialize, renderButton } },
    };
    const service = TestBed.inject(GoogleIdentityService);
    const element = document.createElement('div');
    const credentials: string[] = [];

    await service.renderButton(element, credential => credentials.push(credential));
    googleCallback?.({ credential: 'id-token' });

    expect(initialize).toHaveBeenCalledWith(jasmine.objectContaining({
      client_id: 'cliente-google',
    }));
    expect(renderButton).toHaveBeenCalledOnceWith(
      element,
      jasmine.objectContaining({ type: 'standard' }),
    );
    expect(credentials).toEqual(['id-token']);
  });

  it('rechaza una configuración sin Client ID antes de inicializar', async () => {
    (environment as { googleClientId?: string }).googleClientId = '';
    const initialize = jasmine.createSpy('initialize');
    (window as unknown as { google: unknown }).google = {
      accounts: { id: { initialize, renderButton: jasmine.createSpy('renderButton') } },
    };
    const service = TestBed.inject(GoogleIdentityService);

    await expectAsync(
      service.renderButton(document.createElement('div'), () => undefined),
    ).toBeRejectedWithError('Google Client ID no configurado.');
    expect(initialize).not.toHaveBeenCalled();
  });
});
