import { TestBed } from '@angular/core/testing';
import { Editor } from '@tiptap/core';
import { EditorCorreoComponent } from './editor-correo.component';
import { textoAHtml } from './texto-a-html';

describe('textoAHtml', () => {
  it('escapa caracteres HTML y conserva párrafos y saltos simples', () => {
    expect(textoAHtml('  A & <b> "hola" \'sí\'\nsegunda línea\n\nOtra  ')).toBe(
      '<p>A &amp; &lt;b&gt; &quot;hola&quot; &#39;sí&#39;<br>segunda línea</p><p>Otra</p>',
    );
  });

  it('no produce párrafos para texto vacío', () => {
    expect(textoAHtml(' \n \n ')).toBe('');
  });
});

describe('EditorCorreoComponent', () => {
  it('mantiene los botones de formato como objetivos táctiles completos', () => {
    const fixture = crear();
    const button = fixture.nativeElement.querySelector('button[aria-label="Negrita"]') as HTMLButtonElement;
    expect(getComputedStyle(button).minWidth).toBe('44px');
    expect(getComputedStyle(button).minHeight).toBe('44px');
    fixture.destroy();
  });

  function crear(html = '<p>Hola <strong>FACE</strong></p>') {
    const fixture = TestBed.createComponent(EditorCorreoComponent);
    fixture.componentRef.setInput('html', html);
    fixture.detectChanges();
    return fixture;
  }

  function seleccionarTexto(editor: HTMLElement, texto: string) {
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const offset = node.textContent?.indexOf(texto) ?? -1;
      if (offset < 0) continue;
      const range = document.createRange();
      range.setStart(node, offset);
      range.setEnd(node, offset + texto.length);
      editor.focus();
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
      document.dispatchEvent(new Event('selectionchange'));
      return;
    }
    fail(`No se encontró el texto ${texto}`);
  }

  it('carga HTML con negrita, expone barra accesible y admite variables', () => {
    const fixture = crear();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('[role="toolbar"]')).toBeTruthy();
    expect(root.querySelector('[contenteditable="true"] strong')?.textContent).toBe('FACE');
    fixture.componentInstance.insertarVariable('{{alumno_nombre}}');
    expect(fixture.componentInstance.obtenerHtml()).toContain('{{alumno_nombre}}');
    fixture.destroy();
  });

  it('mantiene la carga inicial aunque cambie el input html en la misma instancia', () => {
    const fixture = crear('<p>Original</p>');
    fixture.componentRef.setInput('html', '<p>Nuevo</p>');
    fixture.detectChanges();
    expect(fixture.componentInstance.obtenerHtml()).toBe('<p>Original</p>');
    fixture.destroy();
  });

  it('descarta enlaces no HTTP(S) y formatos extra al cargar HTML', () => {
    const fixture = crear(
      '<h1>Título</h1><p><a href="mailto:test@example.org">Correo</a> ' +
      '<a href="https://face.unt.edu.ar/">Portal</a> <u>subrayado</u></p>',
    );
    const html = fixture.componentInstance.obtenerHtml();
    expect(html).not.toContain('<h1');
    expect(html).not.toContain('<u>');
    expect(html).not.toContain('mailto:');
    expect(html).toContain('href="https://face.unt.edu.ar/"');
    fixture.destroy();
  });

  it('ofrece botones etiquetados con estado y aplica solo formato permitido', () => {
    const fixture = crear('<p>Hola</p>');
    const root: HTMLElement = fixture.nativeElement;
    const nombres = ['Negrita', 'Cursiva', 'Lista con viñetas', 'Lista numerada', 'Enlace'];
    for (const nombre of nombres) {
      const boton = root.querySelector(`button[aria-label="${nombre}"]`);
      expect(boton).withContext(nombre).toBeTruthy();
      expect(boton?.getAttribute('aria-pressed')).withContext(nombre).toBe('false');
    }
    const editable = root.querySelector('[contenteditable="true"]') as HTMLElement;
    seleccionarTexto(editable, 'Hola');
    (root.querySelector('[aria-label="Negrita"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.obtenerHtml()).toContain('<strong>Hola</strong>');
    expect(root.querySelector('[aria-label="Negrita"]')?.getAttribute('aria-pressed')).toBe('true');
    fixture.destroy();
  });

  it('respeta el panel de edición administrativo y los objetivos táctiles', () => {
    const fixture = crear('<p>Contenido de plantilla</p>');
    const root: HTMLElement = fixture.nativeElement;
    const editor = root.querySelector('.editor') as HTMLElement;
    const button = root.querySelector('button[aria-label="Negrita"]') as HTMLButtonElement;

    expect(getComputedStyle(editor).borderRadius).toBe('8px');
    expect(getComputedStyle(editor).padding).toBe('14px');
    expect(getComputedStyle(button).minHeight).toBe('44px');
    fixture.destroy();
  });

  it('inserta la variable en la selección, no al final, y emite htmlChange', () => {
    const fixture = crear('<p>Hola mundo</p>');
    const emitidos: string[] = [];
    fixture.componentInstance.htmlChange.subscribe(html => emitidos.push(html));
    seleccionarTexto(fixture.nativeElement.querySelector('[contenteditable="true"]'), 'mundo');
    fixture.componentInstance.insertarVariable('{{alumno_nombre}}');
    expect(fixture.componentInstance.obtenerHtml()).toBe('<p>Hola {{alumno_nombre}}</p>');
    expect(emitidos.at(-1)).toBe('<p>Hola {{alumno_nombre}}</p>');
    fixture.destroy();
  });

  it('conserva la posición del cursor al recuperar foco después de pulsar un chip', () => {
    const fixture = crear('<p>Hola mundo</p>');
    const editable = fixture.nativeElement.querySelector('[contenteditable="true"]') as HTMLElement;
    seleccionarTexto(editable, 'mundo');
    editable.blur();
    fixture.componentInstance.insertarVariable('{{solicitud_numero}}');
    expect(fixture.componentInstance.obtenerHtml()).toBe('<p>Hola {{solicitud_numero}}</p>');
    fixture.destroy();
  });

  it('rechaza enlaces no HTTP(S) y permite crear y quitar un enlace HTTPS', () => {
    const fixture = crear('<p>Portal</p>');
    const root: HTMLElement = fixture.nativeElement;
    const editable = root.querySelector('[contenteditable="true"]') as HTMLElement;
    seleccionarTexto(editable, 'Portal');
    (root.querySelector('[aria-label="Enlace"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const input = root.querySelector('input[aria-label="URL del enlace"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    input.value = 'javascript:alert(1)';
    input.dispatchEvent(new Event('input'));
    (root.querySelector('[aria-label="Aplicar enlace"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.obtenerHtml()).not.toContain('<a ');
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('HTTP');

    input.value = 'https://face.unt.edu.ar/';
    input.dispatchEvent(new Event('input'));
    (root.querySelector('[aria-label="Aplicar enlace"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.obtenerHtml()).toContain('href="https://face.unt.edu.ar/"');

    seleccionarTexto(editable, 'Portal');
    (root.querySelector('[aria-label="Quitar enlace"]') as HTMLButtonElement).click();
    expect(fixture.componentInstance.obtenerHtml()).not.toContain('<a ');
    fixture.destroy();
  });

  it('destruye el editor y sus listeners junto con el componente', () => {
    const destroy = spyOn(Editor.prototype, 'destroy').and.callThrough();
    const fixture = crear();
    fixture.destroy();
    expect(destroy).toHaveBeenCalledTimes(1);
  });
});
