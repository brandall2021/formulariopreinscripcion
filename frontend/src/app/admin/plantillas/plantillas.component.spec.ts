import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AdminPlantillasComponent } from './plantillas.component';

const respuesta = {
  plantillas: [
    { evento: 'OBSERVADA', asunto: 'Observaciones', cuerpo: 'Hola {{alumno_nombre}}', cuerpo_html: null, updated_at: null, updated_by: 'sistema' },
    { evento: 'APROBADA', asunto: 'Aprobada', cuerpo: 'Aprobada {{solicitud_numero}}', cuerpo_html: null, updated_at: null, updated_by: 'sistema' },
    { evento: 'RECHAZADA', asunto: 'Rechazada', cuerpo: 'Rechazada', cuerpo_html: null, updated_at: null, updated_by: 'sistema' },
  ],
  variables: [
    { nombre: 'alumno_nombre', descripcion: 'Nombre del alumno' },
    { nombre: 'solicitud_numero', descripcion: 'Número de la solicitud' },
  ],
};

describe('AdminPlantillasComponent', () => {
  let fixture: ComponentFixture<AdminPlantillasComponent>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminPlantillasComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(AdminPlantillasComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });

  function cargar(datos = respuesta) {
    http.expectOne(r => r.url.endsWith('/admin/plantillas')).flush(datos);
    fixture.detectChanges();
  }

  it('separa los campos, variables y acciones de la plantilla en móvil', () => {
    fixture.nativeElement.classList.add('admin-content');
    fixture.nativeElement.style.cssText = 'display:block;width:390px';
    cargar();
    const card: HTMLElement = fixture.nativeElement.querySelector('article');
    const form = card.querySelector('form') as HTMLElement;
    expect(getComputedStyle(form).display).toBe('grid');
    expect(parseFloat(getComputedStyle(form).rowGap)).toBeGreaterThanOrEqual(12);
    expect(card.textContent).toContain('Última edición: sistema');
    expect(card.querySelector('input[formControlName="asunto"]')).toBeTruthy();
    expect(card.querySelector('[contenteditable="true"]')).toBeTruthy();
    expect(card.querySelector('.variables button')).toBeTruthy();
    expect(card.querySelector('button[type="submit"]')).toBeTruthy();
    expect(fixture.nativeElement.scrollWidth).toBeLessThanOrEqual(fixture.nativeElement.clientWidth);
  });

  it('mantiene contraste en el botón de vista previa al mostrarla y ocultarla', () => {
    fixture.nativeElement.classList.add('admin-content');
    cargar();
    const card: HTMLElement = fixture.nativeElement.querySelector('article');
    const button = card.querySelector('.acciones button[type="button"]') as HTMLButtonElement;
    const expectContrast = () => {
      const style = getComputedStyle(button);
      expect(style.backgroundColor).toBe('rgb(255, 255, 255)');
      expect(style.color).toBe('rgb(31, 55, 99)');
      expect(style.borderTopWidth).toBe('1px');
      expect(style.borderTopStyle).toBe('solid');
      expect(style.borderTopColor).toBe('rgb(31, 55, 99)');
    };

    expect(button.textContent).toContain('Ver vista previa');
    expectContrast();
    button.click();
    http.expectOne(r => r.url.endsWith('/OBSERVADA/preview')).flush({
      asunto: 'Observaciones', cuerpo: 'Hola Ana Pérez', cuerpo_html: null,
    });
    fixture.detectChanges();
    expect(button.textContent).toContain('Ocultar vista previa');
    expectContrast();
    button.click();
    fixture.detectChanges();
    expect(button.textContent).toContain('Ver vista previa');
  });

  it('lista las tres plantillas con sus variables', () => {
    fixture.nativeElement.classList.add('admin-content');
    cargar();
    const texto = fixture.nativeElement.textContent as string;
    expect(texto).toContain('Documentación observada');
    expect(texto).toContain('Documentación aprobada');
    expect(texto).toContain('Solicitud rechazada');
    expect(texto).toContain('{{alumno_nombre}}');
    expect(fixture.nativeElement.querySelector('.admin-page')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('header.admin-page-header h1.admin-page-title'))
      .toBeTruthy();
    expect(fixture.nativeElement.querySelector('h1#plantillas-title')).toBeTruthy();
    expect(fixture.nativeElement.querySelectorAll('article.admin-panel').length).toBe(3);
    expect(fixture.nativeElement.querySelector('app-editor-correo.admin-editor')).toBeTruthy();
  });

  it('envuelve cuerpos de plantilla extensos sin desbordar en móvil', () => {
    fixture.nativeElement.classList.add('admin-content');
    fixture.nativeElement.style.cssText = 'display: block; width: 390px';
    cargar({
      ...respuesta,
      plantillas: [
        { ...respuesta.plantillas[0], cuerpo: 'contenido'.repeat(80) },
        ...respuesta.plantillas.slice(1),
      ],
    });

    const editor = fixture.nativeElement.querySelector('.editor') as HTMLElement;
    const page = fixture.nativeElement.querySelector('.admin-page') as HTMLElement;
    expect(getComputedStyle(editor).overflowWrap).toBe('anywhere');
    expect(getComputedStyle(page).minWidth).toBe('0px');
    expect(fixture.nativeElement.scrollWidth).toBeLessThanOrEqual(
      fixture.nativeElement.clientWidth,
    );
  });

  it('envuelve el asunto de preview y el editor en contenido móvil', () => {
    fixture.nativeElement.classList.add('admin-content');
    fixture.nativeElement.style.cssText = 'display: block; width: 390px';
    cargar({
      ...respuesta,
      plantillas: [
        { ...respuesta.plantillas[0], updated_by: `${'editor'.repeat(18)}@face.unt.edu.ar` },
        ...respuesta.plantillas.slice(1),
      ],
    });

    const card: HTMLElement = fixture.nativeElement.querySelector('article');
    (card.querySelector('.acciones button[type="button"]') as HTMLButtonElement).click();
    http.expectOne(r => r.url.endsWith('/OBSERVADA/preview')).flush({
      asunto: 'a'.repeat(200),
      cuerpo: 'Texto de prueba',
      cuerpo_html: null,
    });
    fixture.detectChanges();

    const asunto = card.querySelector('.vista-previa .asunto') as HTMLElement;
    const meta = card.querySelector('.meta') as HTMLElement;
    expect(getComputedStyle(asunto).overflowWrap).toBe('anywhere');
    expect(getComputedStyle(meta).overflowWrap).toBe('anywhere');
    expect(getComputedStyle(meta).minWidth).toBe('0px');
    expect(fixture.nativeElement.scrollWidth).toBeLessThanOrEqual(
      fixture.nativeElement.clientWidth,
    );
  });

  it('convierte la plantilla anterior en párrafos escapados con barra accesible', () => {
    cargar({ ...respuesta, plantillas: [
      { ...respuesta.plantillas[0], cuerpo: 'Hola <script>alert(1)</script>\n\nSegundo párrafo' },
      ...respuesta.plantillas.slice(1),
    ] });
    const card: HTMLElement = fixture.nativeElement.querySelector('article');
    const editor = card.querySelector('[contenteditable="true"]') as HTMLElement;
    expect(editor).toBeTruthy();
    expect(editor.querySelectorAll('p').length).toBe(2);
    expect(editor.textContent).toContain('<script>alert(1)</script>');
    expect(editor.querySelector('script')).toBeNull();
    expect(card.querySelector('[role="toolbar"] button[aria-label="Negrita"]')).toBeTruthy();
  });

  it('inserta una variable en la selección del cuerpo y envía HTML con el texto anterior', () => {
    cargar();
    const card: HTMLElement = fixture.nativeElement.querySelector('article');
    const editor = card.querySelector('[contenteditable="true"]') as HTMLElement;
    const node = editor.querySelector('p')!.firstChild!;
    const range = document.createRange();
    range.setStart(node, 0);
    range.setEnd(node, 4);
    editor.focus();
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
    const chip = Array.from(card.querySelectorAll('button.variable'))
      .find(b => b.textContent?.includes('solicitud_numero')) as HTMLButtonElement;
    expect(chip.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))).toBeFalse();
    chip.click();
    fixture.detectChanges();
    expect(editor.innerHTML).toBe('<p>{{solicitud_numero}} {{alumno_nombre}}</p>');

    const form = card.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    const put = http.expectOne(r => r.url.endsWith('/admin/plantillas/OBSERVADA') && r.method === 'PUT');
    expect(put.request.body.cuerpo).toBe('Hola {{alumno_nombre}}');
    expect(put.request.body.cuerpo_html).toBe('<p>{{solicitud_numero}} {{alumno_nombre}}</p>');
    put.flush({ ...respuesta.plantillas[0], cuerpo_html: put.request.body.cuerpo_html, updated_by: 'admin@face.unt.edu.ar' });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Plantilla guardada.');
  });

  it('solicita vista previa al servidor con HTML editado sin guardar y muestra su HTML saneado', () => {
    cargar();
    const card: HTMLElement = fixture.nativeElement.querySelector('article');
    const editor = card.querySelector('[contenteditable="true"]') as HTMLElement;
    const node = editor.querySelector('p')!.firstChild!;
    const range = document.createRange();
    range.setStart(node, 0);
    range.setEnd(node, 4);
    editor.focus();
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
    (card.querySelector('[aria-label="Negrita"]') as HTMLButtonElement).click();
    const boton = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((b: any) => b.textContent.includes('Ver vista previa')) as HTMLButtonElement;
    boton.click();
    fixture.detectChanges();
    expect(card.querySelector('.vista-previa [role="status"]')?.textContent).toContain('Cargando');
    const preview = http.expectOne(r => r.url.endsWith('/admin/plantillas/OBSERVADA/preview') && r.method === 'POST');
    expect(preview.request.body.cuerpo_html).toContain('<strong>Hola</strong>');
    preview.flush({ asunto: 'Observaciones', cuerpo: 'Hola Ana Pérez', cuerpo_html: '<p>Hola <strong>Ana Pérez</strong></p>' });
    fixture.detectChanges();
    const previa = fixture.nativeElement.querySelector('.vista-previa') as HTMLElement;
    expect(previa.querySelector('strong')).toBeTruthy();
    expect(previa.innerHTML).toContain('<strong>Ana Pérez</strong>');
    http.expectNone(r => r.method === 'PUT');
  });

  it('muestra texto plano de la respuesta cuando preview no devuelve HTML', () => {
    cargar();
    const card: HTMLElement = fixture.nativeElement.querySelector('article');
    (card.querySelector('.acciones button[type="button"]') as HTMLButtonElement).click();
    http.expectOne(r => r.url.endsWith('/OBSERVADA/preview')).flush({
      asunto: 'Observaciones', cuerpo: 'Hola Ana Pérez\nSegundo párrafo', cuerpo_html: null,
    });
    fixture.detectChanges();
    const texto = card.querySelector('.vista-previa .texto') as HTMLElement;
    expect(texto.textContent).toContain('Hola Ana Pérez\nSegundo párrafo');
    expect(getComputedStyle(texto).whiteSpace).toBe('pre-wrap');
    expect(card.querySelector('.vista-previa .contenido-html')).toBeNull();
  });

  it('oculta la vista previa al editar el asunto y no muestra una respuesta anterior', () => {
    cargar();
    const card: HTMLElement = fixture.nativeElement.querySelector('article');
    const boton = card.querySelector('.acciones button[type="button"]') as HTMLButtonElement;
    boton.click();
    const previaAnterior = http.expectOne(r => r.url.endsWith('/OBSERVADA/preview'));
    const asunto = card.querySelector('input[formControlName="asunto"]') as HTMLInputElement;
    asunto.value = 'Asunto actualizado';
    asunto.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(card.querySelector('.vista-previa')).toBeNull();
    previaAnterior.flush({ asunto: 'Asunto viejo', cuerpo: 'Viejo', cuerpo_html: '<p>Viejo</p>' });
    fixture.detectChanges();
    expect(card.querySelector('.vista-previa')).toBeNull();
    boton.click();
    const nueva = http.expectOne(r => r.url.endsWith('/OBSERVADA/preview'));
    expect(nueva.request.body.asunto).toBe('Asunto actualizado');
    nueva.flush({ asunto: 'Asunto actualizado', cuerpo: 'Nuevo', cuerpo_html: '<p>Nuevo</p>' });
    fixture.detectChanges();
    expect(card.querySelector('.vista-previa')?.textContent).toContain('Nuevo');
    expect(card.querySelector('.vista-previa')?.textContent).not.toContain('Viejo');
  });

  it('al editar HTML descarta una preview en vuelo aunque llegue después de la nueva', () => {
    cargar();
    const card: HTMLElement = fixture.nativeElement.querySelector('article');
    const boton = card.querySelector('.acciones button[type="button"]') as HTMLButtonElement;
    boton.click();
    const anterior = http.expectOne(r => r.url.endsWith('/OBSERVADA/preview'));
    const editor = card.querySelector('[contenteditable="true"]') as HTMLElement;
    editor.focus();
    (card.querySelector('button.variable') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(card.querySelector('.vista-previa')).toBeNull();
    boton.click();
    const nueva = http.expectOne(r => r.url.endsWith('/OBSERVADA/preview'));
    expect(nueva.request.body.cuerpo_html).toContain('{{alumno_nombre}}');
    nueva.flush({ asunto: 'Nuevo', cuerpo: 'Nuevo', cuerpo_html: '<p>Nuevo</p>' });
    anterior.flush({ asunto: 'Viejo', cuerpo: 'Viejo', cuerpo_html: '<p>Viejo</p>' });
    fixture.detectChanges();
    expect(card.querySelector('.vista-previa')?.textContent).toContain('Nuevo');
    expect(card.querySelector('.vista-previa')?.textContent).not.toContain('Viejo');
    (card.querySelector('button.variable') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(card.querySelector('.vista-previa')).toBeNull();
  });

  it('conserva la instancia del editor al actualizar el registro y separa los eventos', () => {
    cargar();
    const cards: NodeListOf<HTMLElement> = fixture.nativeElement.querySelectorAll('article');
    const primerEditor = cards[0].querySelector('[contenteditable="true"]') as HTMLElement;
    const segundoEditor = cards[1].querySelector('[contenteditable="true"]') as HTMLElement;
    primerEditor.focus();
    (cards[0].querySelector('button.variable') as HTMLButtonElement).click();
    cards[0].querySelector('form')!.dispatchEvent(new Event('submit'));
    const put = http.expectOne(r => r.url.endsWith('/OBSERVADA') && r.method === 'PUT');
    put.flush({ ...respuesta.plantillas[0], cuerpo_html: put.request.body.cuerpo_html });
    fixture.detectChanges();
    expect(cards[0].querySelector('[contenteditable="true"]')).toBe(primerEditor);
    expect(cards[1].querySelector('[contenteditable="true"]')).toBe(segundoEditor);
    expect(segundoEditor.innerHTML).toBe('<p>Aprobada {{solicitud_numero}}</p>');
  });

  it('mantiene la edición cuando el servidor devuelve 422 en preview y guardado', () => {
    cargar();
    const card: HTMLElement = fixture.nativeElement.querySelector('article');
    const editor = card.querySelector('[contenteditable="true"]') as HTMLElement;
    const chip = Array.from(card.querySelectorAll('button.variable'))
      .find(b => b.textContent?.includes('solicitud_numero')) as HTMLButtonElement;
    chip.click();
    fixture.detectChanges();
    const html = editor.innerHTML;
    (card.querySelector('.acciones button[type="button"]') as HTMLButtonElement).click();
    http.expectOne(r => r.url.endsWith('/OBSERVADA/preview')).flush({ detail: 'inválido' }, { status: 422, statusText: 'Unprocessable Entity' });
    fixture.detectChanges();
    expect(card.querySelector('[role="alert"]')?.textContent).toContain('Revisá');
    expect(editor.innerHTML).toBe(html);
    card.querySelector('form')!.dispatchEvent(new Event('submit'));
    http.expectOne(r => r.url.endsWith('/OBSERVADA') && r.method === 'PUT').flush(
      { detail: 'inválido' }, { status: 422, statusText: 'Unprocessable Entity' });
    fixture.detectChanges();
    expect(editor.innerHTML).toBe(html);
    expect(card.querySelector('[role="alert"]')?.textContent).toContain('Revisá');
  });

  it('inserta la variable en el asunto si está activo, sin modificar HTML', () => {
    cargar();
    const card: HTMLElement = fixture.nativeElement.querySelector('article');
    const editor = card.querySelector('[contenteditable="true"]') as HTMLElement;
    const original = editor.innerHTML;
    (card.querySelector('input[formControlName="asunto"]') as HTMLInputElement).dispatchEvent(new Event('focus'));
    (card.querySelector('button.variable') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect((card.querySelector('input[formControlName="asunto"]') as HTMLInputElement).value).toContain('{{alumno_nombre}}');
    expect(editor.innerHTML).toBe(original);
  });

  it('impide guardar o previsualizar si el asunto supera 200 o el HTML supera 5000 caracteres', () => {
    cargar();
    const card: HTMLElement = fixture.nativeElement.querySelector('article');
    const asunto = card.querySelector('input[formControlName="asunto"]') as HTMLInputElement;
    asunto.value = 'a'.repeat(201);
    asunto.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect((card.querySelector('button[type="submit"]') as HTMLButtonElement).disabled).toBeTrue();
    asunto.value = 'Asunto';
    asunto.dispatchEvent(new Event('input'));
    fixture.componentInstance.actualizarHtml('OBSERVADA', `<p>${'x'.repeat(5001)}</p>`);
    fixture.detectChanges();
    expect((card.querySelector('button[type="submit"]') as HTMLButtonElement).disabled).toBeTrue();
    (card.querySelector('.acciones button[type="button"]') as HTMLButtonElement).click();
    http.expectNone(r => r.url.endsWith('/OBSERVADA/preview'));
  });
});
