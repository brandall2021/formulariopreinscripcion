// Run with the Playwright browser_run_code_unsafe tool against the local Angular dev server.
async page => {
  const browser = page.context().browser();
  if (!browser) throw new Error('An isolated browser context is required');
  const context = await browser.newContext();
  let testPage;
  let originLoaded = false;
  const unexpected = [];
  const transfers = [];
  const block = { id: 4, nombre: 'Mañana', convocatoria_id: 1, carrera_id: 1,
    cupo_inicial: 20, activo: true, horarios: [] };
  const handler = async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let body;
    if (request.method() === 'GET' && path === '/admin/bloques') body = [block];
    else if (request.method() === 'GET' && path === '/admin/bloques/4/ocupacion') {
      body = { bloque_id: 4, cupo_inicial: 20, incrementos: 0, capacidad_efectiva: 20,
        ocupados: 1, disponibles: 19 };
    } else if (request.method() === 'POST' && path === '/admin/operaciones/solicitudes/9/bloque') {
      transfers.push(request.postDataJSON());
      body = { id: 1, solicitud_id: 9, bloque_anterior_id: 1, bloque_nuevo_id: 4,
        motivo: 'Motivo teclado', actor_usuario_id: 1, created_at: '2026-12-23T10:00:00Z' };
    } else {
      unexpected.push(`${request.method()} ${path}`);
      return route.fulfill({ status: 500, body: 'Unexpected API call' });
    }
    return route.fulfill({ status: 200, contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  };

  const results = [];
  try {
    await context.route('http://localhost:8000/**', handler);
    testPage = await context.newPage();
    await testPage.goto('http://127.0.0.1:4200/login', { waitUntil: 'domcontentloaded' });
    originLoaded = true;
    await testPage.evaluate(() => localStorage.setItem('face_token',
      `x.${btoa(JSON.stringify({ sub: 'admin@example.com', rol: 'admin' }))}.y`));
    for (const width of [320, 390]) {
      await testPage.setViewportSize({ width, height: 900 });
      await testPage.goto('http://127.0.0.1:4200/admin/operaciones/cambio-bloque/9',
        { waitUntil: 'networkidle' });
      const back = testPage.getByRole('link', { name: '← Volver a operaciones' });
      const blockSelect = testPage.getByLabel('Bloque destino');
      const reason = testPage.getByLabel('Motivo');
      const submit = testPage.getByRole('button', { name: 'Confirmar transferencia' });

      // Reach the back link through the browser's native tab order, not programmatic focus.
      let reachedBack = false;
      for (let n = 0; n < 20 && !reachedBack; n++) {
        await testPage.keyboard.press('Tab');
        reachedBack = await back.evaluate(el => el === document.activeElement);
      }
      if (!reachedBack) throw new Error(`${width}px: back link not in tab order`);
      await testPage.keyboard.press('Tab');
      if (!await blockSelect.evaluate(el => el === document.activeElement)) throw new Error(`${width}px: block select not next`);
      await testPage.keyboard.press('ArrowDown');
      await testPage.getByText('Cupos disponibles: 19').waitFor();
      await testPage.keyboard.press('Tab');
      if (!await reason.evaluate(el => el === document.activeElement)) throw new Error(`${width}px: reason not next`);
      await testPage.keyboard.type(' Motivo teclado ');
      if (!await submit.isEnabled()) throw new Error(`${width}px: submit not enabled`);
      await testPage.keyboard.press('Tab');
      if (!await submit.evaluate(el => el === document.activeElement)) throw new Error(`${width}px: submit not next`);
      await testPage.keyboard.press('Enter');
      await testPage.getByRole('alert').filter({ hasText: 'Transferencia realizada.' }).waitFor();
      const expected = JSON.stringify({ bloque_nuevo_id: 4, motivo: 'Motivo teclado' });
      if (JSON.stringify(transfers.at(-1)) !== expected) throw new Error(`${width}px: incorrect transfer payload`);
      results.push({ width, focus: ['back', 'block', 'reason', 'submit'], payload: transfers.at(-1) });
    }
    if (unexpected.length) throw new Error(`Unexpected API calls: ${unexpected.join(', ')}`);
    if (transfers.length !== 2) throw new Error(`Expected two intercepted transfers, got ${transfers.length}`);
    return results;
  } finally {
    try {
      if (originLoaded && testPage && !testPage.isClosed()) {
        await testPage.evaluate(() => localStorage.removeItem('face_token'));
      }
    } finally {
      try {
        await context.unroute('http://localhost:8000/**', handler);
      } finally {
        await context.close();
      }
    }
  }
}
