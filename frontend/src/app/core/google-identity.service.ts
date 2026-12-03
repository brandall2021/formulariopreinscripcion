import { Injectable } from '@angular/core';
import { environment } from '../../environments/environment';


@Injectable({ providedIn: 'root' })
export class GoogleIdentityService {
  private scriptPromise?: Promise<void>;

  async renderButton(
    element: HTMLElement,
    callback: (credential: string) => void,
  ): Promise<void> {
    if (!environment.googleClientId) {
      throw new Error('Google Client ID no configurado.');
    }
    await this.loadScript();
    const googleId = window.google?.accounts.id;
    if (!googleId) {
      throw new Error('No se pudo cargar el acceso con Google.');
    }
    googleId.initialize({
      client_id: environment.googleClientId,
      callback: response => {
        if (response.credential) callback(response.credential);
      },
    });
    googleId.renderButton(element, {
      type: 'standard',
      theme: 'outline',
      size: 'large',
      text: 'continue_with',
      width: 280,
    });
  }

  private loadScript(): Promise<void> {
    if (window.google?.accounts.id) return Promise.resolve();
    if (this.scriptPromise) return this.scriptPromise;
    this.scriptPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(
        'script[data-google-identity]',
      );
      const script = existing ?? document.createElement('script');
      script.addEventListener('load', () => resolve(), { once: true });
      script.addEventListener(
        'error',
        () => reject(new Error('No se pudo cargar el acceso con Google.')),
        { once: true },
      );
      if (!existing) {
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        script.dataset['googleIdentity'] = 'true';
        document.head.appendChild(script);
      }
    });
    return this.scriptPromise;
  }
}
