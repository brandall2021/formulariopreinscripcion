import {
  AfterViewInit, ChangeDetectorRef, Component, ElementRef, EventEmitter, Input, OnDestroy, Output,
  ViewChild,
} from '@angular/core';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';

@Component({
  selector: 'app-editor-correo',
  standalone: true,
  styles: [`
    .barra { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
    .barra button { min-width: 44px; min-height: 44px; }
     .barra button[aria-pressed="true"] { font-weight: 700; color: var(--blue, #1f3763); background: #e7edf4; }
    .editor {
      min-width: 0; min-height: 190px; border: 1px solid var(--line, #aaa);
      border-radius: 8px; padding: 14px; overflow-wrap: anywhere;
    }
    .editor p { overflow-wrap: anywhere; }
    .editor:focus-within { outline: 2px solid var(--navy, #183754); outline-offset: 2px; }
    .enlace { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 8px; }
    .error { color: #8a0f19; }
  `],
  template: `
    <div role="toolbar" aria-label="Formato del cuerpo del correo" class="barra">
      <button type="button" aria-label="Negrita" [attr.aria-pressed]="activo('bold')"
              (click)="editor?.chain()?.focus()?.toggleBold()?.run()">Negrita</button>
      <button type="button" aria-label="Cursiva" [attr.aria-pressed]="activo('italic')"
              (click)="editor?.chain()?.focus()?.toggleItalic()?.run()">Cursiva</button>
      <button type="button" aria-label="Lista con viñetas" [attr.aria-pressed]="activo('bulletList')"
              (click)="editor?.chain()?.focus()?.toggleBulletList()?.run()">Lista con viñetas</button>
      <button type="button" aria-label="Lista numerada" [attr.aria-pressed]="activo('orderedList')"
              (click)="editor?.chain()?.focus()?.toggleOrderedList()?.run()">Lista numerada</button>
      <button type="button" aria-label="Enlace" [attr.aria-pressed]="activo('link')"
              (click)="abrirEnlace()">Enlace</button>
      <button type="button" aria-label="Quitar enlace" [disabled]="!activo('link')"
              (click)="quitarEnlace()">Quitar enlace</button>
    </div>
    @if (editandoEnlace) {
      <div class="enlace">
        <label>URL del enlace
          <input type="url" aria-label="URL del enlace" [value]="url"
                 (input)="url = $any($event.target).value">
        </label>
        <button type="button" aria-label="Aplicar enlace" (click)="aplicarEnlace()">Aplicar</button>
        <button type="button" aria-label="Cancelar enlace" (click)="editandoEnlace = false">Cancelar</button>
      </div>
    }
    @if (errorEnlace) { <p role="alert" class="error">{{ errorEnlace }}</p> }
    <div #host class="editor"></div>
  `,
})
export class EditorCorreoComponent implements AfterViewInit, OnDestroy {
  @Input() html = '';
  @Output() htmlChange = new EventEmitter<string>();
  @ViewChild('host', { static: true }) private host!: ElementRef<HTMLElement>;

  protected editor?: Editor;
  protected editandoEnlace = false;
  protected url = '';
  protected errorEnlace = '';

  constructor(private readonly cdr: ChangeDetectorRef) {}

  ngAfterViewInit(): void {
    this.editor = new Editor({
      element: this.host.nativeElement,
      extensions: [
        StarterKit.configure({
          heading: false, blockquote: false, code: false, codeBlock: false,
          horizontalRule: false, strike: false, underline: false, link: false,
        }),
        Link.configure({
          openOnClick: false, autolink: false, linkOnPaste: false,
          protocols: ['http', 'https'],
          isAllowedUri: href => {
            try {
              const protocolo = new URL(href).protocol;
              return protocolo === 'http:' || protocolo === 'https:';
            } catch {
              return false;
            }
          },
        }),
      ],
      content: this.html,
      editorProps: { attributes: { 'aria-label': 'Cuerpo del correo' } },
      onUpdate: ({ editor }) => {
        this.htmlChange.emit(editor.getHTML());
        this.cdr.markForCheck();
      },
      onSelectionUpdate: () => this.cdr.markForCheck(),
    });
  }

  ngOnDestroy(): void {
    this.editor?.destroy();
  }

  protected activo(marca: string): boolean {
    return this.editor?.isActive(marca) ?? false;
  }

  protected abrirEnlace(): void {
    this.url = this.editor?.getAttributes('link')['href'] ?? '';
    this.errorEnlace = '';
    this.editandoEnlace = true;
  }

  protected aplicarEnlace(): void {
    let valido = false;
    try {
      const protocolo = new URL(this.url.trim()).protocol;
      valido = protocolo === 'http:' || protocolo === 'https:';
    } catch {
      // Las URL relativas o mal formadas no se aceptan.
    }
    if (!valido) {
      this.errorEnlace = 'Ingresá una URL HTTP o HTTPS válida.';
      return;
    }
    this.editor?.chain().focus().setLink({ href: this.url.trim() }).run();
    this.errorEnlace = '';
    this.editandoEnlace = false;
  }

  protected quitarEnlace(): void {
    this.editor?.chain().focus().unsetLink().run();
    this.editandoEnlace = false;
    this.errorEnlace = '';
  }

  insertarVariable(token: string): void {
    this.editor?.chain().focus().insertContent(token).run();
  }

  obtenerHtml(): string {
    return this.editor?.getHTML() ?? this.html;
  }
}
