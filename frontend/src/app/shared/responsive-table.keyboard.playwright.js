// Run with Playwright browser_run_code_unsafe against the local Angular dev server.
async originalPage => {
  const context = await originalPage.context().browser().newContext();
  const page = await context.newPage();
  const unexpected = [];
  const results = [];
  const convocatoria = { id: 1, nombre: 'Ingreso', anio: 2027,
    fecha_apertura: '2027-01-01', fecha_cierre: '2027-02-01', activa: true };
  const bloque = { id: 4, convocatoria_id: 1, carrera_id: 1, nombre: 'Mañana',
    cupo_inicial: 20, activo: true, horarios: [] };
  const solicitud = { id: 9, numero: 'FACE-9', dni: '30123456', carrera: 'Sistemas',
    estado: 'EN_AUDITORIA', bloque: 'Mañana', horarios: [] };
  try {
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url()), path = url.pathname;
      let body;
      if (url.origin === 'http://127.0.0.1:4200' && request.method() === 'GET') return route.continue();
      if (url.origin !== 'http://localhost:8000') {
        unexpected.push(`${request.method()} ${request.url()}`);
        return route.abort();
      }
      if (request.method() !== 'GET') {
        unexpected.push(`${request.method()} ${path}`);
        return route.fulfill({ status: 500, body: 'Unexpected mutation' });
      }
      if (path === '/admin/convocatorias') body = [convocatoria];
      else if (path === '/admin/bloques') body = [bloque];
      else if (path === '/admin/materias') body = [{ id: 1, nombre: 'Matemática', activa: true }];
      else if (path === '/catalogos/carreras') body = [{ id: 1, nombre: 'Sistemas', activa: true }];
      else if (path === '/admin/usuarios') body = [{ id: 1, email: 'usuario@example.com', rol: 'admin', activo: true }];
      else if (path === '/auditorias/aprobaciones') body = [{ auditoria_id: 1, documento_id: 7,
        solicitud: 'FACE-9', alumno: 'Ana', documento: 'DNI', version: 1,
        auditor: 'auditor@example.com', resultado: 'RECHAZADO', motivo: 'Motivo', fecha: '2026-12-23T10:00:00Z' }];
      else if (path === '/auditorias/solicitudes') body = [solicitud];
      else if (path === '/alumnos') body = { items: [{ id: 1, apellido: 'Pérez', nombres: 'Ana',
        dni: '30123456', email: 'ana@example.com', fecha_nacimiento: null, celular: null,
        domicilio: null, discapacidad: false, activo: true, solicitudes: [], notificaciones: [] }],
        page: 1, page_size: 25, total: 1, pages: 1 };
      else {
        unexpected.push(`${request.method()} ${path}`);
        return route.fulfill({ status: 500, body: 'Unexpected API request' });
      }
      return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify(body) });
    });
    await page.addInitScript(() => localStorage.setItem('face_token',
      `x.${btoa(JSON.stringify({ sub: 'admin@example.com', rol: 'superadmin' }))}.y`));
    for (const viewport of [320, 390]) {
      await page.setViewportSize({ width: viewport, height: 900 });
      for (const path of ['/admin/convocatorias', '/admin/bloques', '/admin/usuarios',
        '/admin/auditoria/historial', '/admin/auditoria/exportaciones',
        '/admin/auditoria/pendientes', '/admin/alumnos']) {
        await page.goto(`http://127.0.0.1:4200${path}`, { waitUntil: 'networkidle' });
        await page.locator('app-responsive-table table').first().waitFor();
        const scroller = page.locator('app-responsive-table .responsive-table').first();
        let reached = false;
        for (let n = 0; n < 80 && !reached; n++) {
          await page.keyboard.press('Tab');
          reached = await scroller.evaluate(el => el === document.activeElement);
        }
        const before = await scroller.evaluate(el => ({ startLeft: el.scrollLeft, clientWidth: el.clientWidth,
          scrollWidth: el.scrollWidth, focused: el === document.activeElement,
          focusVisible: el.matches(':focus-visible'), name: el.getAttribute('aria-label'),
          role: el.getAttribute('role'), outline: getComputedStyle(el).outlineStyle,
          nestedScroller: Array.from(el.querySelectorAll('*')).some(child =>
            ['auto', 'scroll'].includes(getComputedStyle(child).overflowX) && child.scrollWidth > child.clientWidth),
          deadOuter: (() => { let parent = el.parentElement;
            while (parent) {
              if (parent.tabIndex >= 0) return true;
              if (parent.tagName === 'APP-RESPONSIVE-TABLE') break;
              parent = parent.parentElement;
            }
            return false;
          })(),
          documentWidth: document.documentElement.scrollWidth }));
        for (let n = 0; n < 4; n++) await page.keyboard.press('ArrowRight');
        await page.waitForTimeout(250);
        const right = await scroller.evaluate(el => el.scrollLeft);
        for (let n = 0; n < 4; n++) await page.keyboard.press('ArrowLeft');
        await page.waitForTimeout(250);
        const left = await scroller.evaluate(el => el.scrollLeft);
        const overflowRequired = !path.endsWith('/pendientes') && !path.endsWith('/alumnos');
        results.push({ viewport, path, reached, ...before, right, left, overflowRequired });
      }
    }
    const failures = results.filter(r => !r.reached || !r.focused || !r.focusVisible ||
      !r.name || r.role !== 'region' || r.outline === 'none' || r.nestedScroller || r.deadOuter ||
      r.documentWidth > r.viewport ||
      (r.overflowRequired && (r.scrollWidth <= r.clientWidth || r.right <= r.startLeft || r.left >= r.right)));
    if (unexpected.length || failures.length) throw new Error(JSON.stringify({ failures, unexpected, results }));
    return { results, unexpected };
  } finally {
    await context.close();
  }
}
