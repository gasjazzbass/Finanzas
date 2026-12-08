const { test, expect } = require('@playwright/test');

/* Teléfono solo local, sin base. Cubre agregar, renombrar y borrar
   categorías, y que el formulario de un movimiento ofrezca las del tipo. */

function semilla(){
  const hoy=new Date().toISOString().slice(0,10);
  const mov=(id,type,cat,note,amount)=>({
    id,date:hoy,type,amount,cur:'ARS',cat,note,owner:'u1',scope:'personal'
  });
  return {
    v:3,
    users:[{id:'u1',name:'Gaspar',email:'g@test.com',salt:'s',hash:'x'}],
    settings:{},
    tx:[
      mov('t1','gasto','Supermercado','Coto',1000),
      mov('t2','ingreso','Supermercado','cruce',500),
      mov('t3','gasto','Vieja','borrada',200),
      mov('t4','gasto','Ropa','campera',50)
    ],
    rec:[{id:'r1',name:'Alquiler',type:'gasto',amount:100,cur:'ARS',day:1,aviso:3,
      cat:'Supermercado',owner:'u1',scope:'personal',active:true}],
    debts:[{id:'d1',name:'Heladera',cuota:100,cur:'ARS',cuotas:3,pagadas:0,owner:'u1',scope:'personal'}]
  };
}

async function preparar(page){
  const errores=[];
  const escrituras=[];
  page.on('pageerror', e => errores.push(String(e)));
  await page.route('**/*', route => {
    const u=route.request().url();
    if(/supabase\.co/.test(u)){
      if(route.request().method()!=='GET') escrituras.push(route.request().method()+' '+u);
      return route.abort();
    }
    if(/dolarapi\.com|data912\.com|coingecko\.com/.test(u)) return route.abort();
    return route.continue();
  });
  /* en un reload no se pisa lo que la app ya guardó */
  await page.addInitScript(json => {
    if(localStorage.getItem('orbit_sess')) return;
    localStorage.setItem('orbit_solo','si');
    localStorage.setItem('orbit_sess','u1');
    localStorage.setItem('orbit_fin_v1', json);
  }, JSON.stringify(semilla()));
  await page.goto('/');
  await expect(page.locator('#app')).toBeVisible();
  await expect(page.locator('#le')).toHaveCount(0);
  return {errores, escrituras};
}

const datos=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('orbit_fin_v1')));
const opciones=page=>page.locator('select[data-k=cat] option').evaluateAll(os=>os.map(o=>o.value));

async function irAjustes(page){
  await page.locator('#setBtn').click();
  await expect(page.getByText('Tocá un nombre para renombrarlo')).toBeVisible();
}

test('agregar, renombrar y borrar una categoría', async ({ page }) => {
  const {errores, escrituras}=await preparar(page);
  await irAjustes(page);

  await page.locator('[data-act=addcat][data-t=G]').click();
  await page.locator('input[data-k=c]').fill('  Mascotas  ');
  await page.locator('[data-x=ok]').click();
  await expect(page.locator('[data-act=rencat][data-t=G][data-c="Mascotas"]')).toBeVisible();

  await page.locator('[data-act=addcat][data-t=G]').click();
  await page.locator('input[data-k=c]').fill('máscotas');
  await page.locator('[data-x=ok]').click();
  await expect(page.locator('#ferr')).toContainText('Mascotas');
  await page.locator('input[data-k=c]').fill('educacion');
  await page.locator('[data-x=ok]').click();
  await expect(page.locator('#ferr')).toContainText('Educación');
  await page.locator('input[data-k=c]').fill('   ');
  await page.locator('[data-x=ok]').click();
  await expect(page.locator('#ferr')).toContainText('vacío');
  await page.locator('[data-x=cancel]').click();

  /* el mismo nombre en el otro tipo sí se puede */
  await page.locator('[data-act=addcat][data-t=I]').click();
  await page.locator('input[data-k=c]').fill('Mascotas');
  await page.locator('[data-x=ok]').click();
  await expect(page.locator('[data-act=rencat][data-t=I][data-c="Mascotas"]')).toBeVisible();

  await page.locator('[data-act=addcat][data-t=G]').click();
  await page.locator('input[data-k=c]').fill('Coto  Norte');
  await page.locator('[data-x=ok]').click();
  await expect(page.locator('[data-act=rencat][data-c="Coto Norte"]')).toBeVisible();
  await page.locator('[data-act=delcat][data-c="Coto Norte"]').click();
  await expect(page.locator('.modal')).toContainText('No la usa ningún movimiento ni fijo');
  await expect(page.locator('.modal')).toContainText('conservan la categoría');
  await page.locator('[data-x=ok]').click();
  await expect(page.locator('[data-act=rencat][data-c="Coto Norte"]')).toHaveCount(0);

  /* sin usos no pregunta: solo cambia la lista */
  await page.locator('[data-act=rencat][data-t=G][data-c="Mascotas"]').click();
  await page.locator('input[data-k=c]').fill('Veterinaria');
  await page.locator('[data-x=ok]').click();
  await expect(page.locator('[data-act=rencat][data-c="Veterinaria"]')).toBeVisible();
  await expect(page.locator('.modal')).toHaveCount(0);

  /* cancelar no toca nada */
  await page.locator('[data-act=rencat][data-c="Supermercado"]').click();
  await page.locator('input[data-k=c]').fill('Super');
  await page.locator('[data-x=ok]').click();
  await expect(page.locator('.modal')).toContainText('gasto');
  await expect(page.locator('.modal')).toContainText('1 movimiento');
  await expect(page.locator('.modal')).toContainText('1 fijo');
  await page.locator('[data-x=cancel]').click();
  await expect(page.locator('[data-act=rencat][data-t=G][data-c="Supermercado"]')).toBeVisible();

  await page.locator('[data-act=rencat][data-c="Supermercado"]').click();
  await page.locator('input[data-k=c]').fill('Super');
  await page.locator('[data-x=ok]').click();
  await page.getByRole('button', {name:'Sí, actualizar los existentes'}).click();
  let s=await datos(page);
  expect(s.tx.find(t=>t.id==='t1').cat).toBe('Super');
  expect(s.rec.find(r=>r.id==='r1').cat).toBe('Super');
  /* el ingreso cruzado no es un gasto: se queda con el nombre viejo */
  expect(s.tx.find(t=>t.id==='t2').cat).toBe('Supermercado');
  expect(s.settings.catG).toContain('Super');
  expect(s.settings.catG).not.toContain('Supermercado');

  /* decir que no: la lista cambia y los movimientos quedan */
  await page.locator('[data-act=rencat][data-c="Ropa"]').click();
  await page.locator('input[data-k=c]').fill('Indumentaria');
  await page.locator('[data-x=ok]').click();
  await expect(page.locator('.modal')).toContainText('1 movimiento');
  await expect(page.locator('.modal')).toContainText('Ningún fijo');
  await page.getByRole('button', {name:'No, solo la lista'}).click();
  s=await datos(page);
  expect(s.tx.find(t=>t.id==='t4').cat).toBe('Ropa');
  expect(s.settings.catG).toContain('Indumentaria');
  expect(s.settings.catG).not.toContain('Ropa');

  await page.locator('[data-act=rencat][data-c="Tarjetas"]').click();
  await page.locator('input[data-k=c]').fill('Visa');
  await page.locator('[data-x=ok]').click();
  await page.reload();
  await irAjustes(page);
  await expect(page.locator('[data-act=rencat][data-c="Visa"]')).toBeVisible();
  await expect(page.locator('[data-act=rencat][data-c="Tarjetas"]')).toHaveCount(0);
  s=await datos(page);
  expect(s.settings.catNuevas).toContain('Tarjetas');
  expect(s.settings.catG).not.toContain('Tarjetas');

  await page.locator('[data-act=rencat][data-c="Cuotas / Deudas"]').click();
  await page.locator('input[data-k=c]').fill('Cuotas');
  await page.locator('[data-x=ok]').click();
  s=await datos(page);
  expect(s.settings.catCuotas).toBe('Cuotas');
  await page.locator('#nav button[data-view=fijos]').click();
  await page.getByRole('button', {name:'Registrar cuota pagada'}).click();
  s=await datos(page);
  expect(s.tx.find(t=>/cuota/.test(t.note||'')).cat).toBe('Cuotas');

  await irAjustes(page);
  await page.locator('[data-act=delcat][data-c="Veterinaria"]').click();
  await page.locator('[data-x=cancel]').click();
  await expect(page.locator('[data-act=rencat][data-c="Veterinaria"]')).toBeVisible();
  await page.locator('[data-act=delcat][data-c="Veterinaria"]').click();
  await page.locator('[data-x=ok]').click();
  await expect(page.locator('[data-act=rencat][data-c="Veterinaria"]')).toHaveCount(0);

  await page.locator('[data-act=delcat][data-c="Super"]').click();
  await expect(page.locator('.modal')).toContainText('1 movimiento');
  await expect(page.locator('.modal')).toContainText('1 fijo');
  await expect(page.locator('.modal')).toContainText('conservan la categoría');
  await page.locator('[data-x=ok]').click();
  await expect(page.locator('[data-act=rencat][data-c="Super"]')).toHaveCount(0);
  s=await datos(page);
  expect(s.tx.find(t=>t.id==='t1').cat).toBe('Super');
  expect(s.rec.find(r=>r.id==='r1').cat).toBe('Super');

  expect(errores, errores.join('\n')).toEqual([]);
  expect(escrituras, 'no hay que escribir en la base').toEqual([]);
});

test('el formulario muestra las categorías del tipo', async ({ page }) => {
  /* en el monitor el botón + está oculto: la app se usa en el teléfono */
  await page.setViewportSize({width:390, height:844});
  const {errores, escrituras}=await preparar(page);

  await page.locator('#nav button[data-view=mov]').click();
  await page.locator('[data-act=edittx]', {hasText:'borrada'}).click();
  await expect(page.locator('select[data-k=cat]')).toHaveValue('Vieja');
  let opts=await opciones(page);
  expect(opts).toContain('Vieja');
  expect(opts).toContain('Supermercado');
  expect(opts).not.toContain('Sueldo');
  await page.locator('[data-seg=type] [data-v=ingreso]').click();
  opts=await opciones(page);
  expect(opts).toContain('Sueldo');
  expect(opts).not.toContain('Vieja');
  expect(opts).not.toContain('Supermercado');
  await page.locator('[data-seg=type] [data-v=gasto]').click();
  await expect(page.locator('select[data-k=cat]')).toHaveValue('Vieja');
  await page.locator('[data-x=ok]').click();
  let s=await datos(page);
  expect(s.tx.find(t=>t.id==='t3').cat).toBe('Vieja');

  await page.locator('[data-act=edittx]', {hasText:'cruce'}).click();
  await expect(page.locator('select[data-k=cat]')).toHaveValue('Supermercado');
  opts=await opciones(page);
  expect(opts).toContain('Sueldo');
  expect(opts).toContain('Supermercado');
  expect(opts).not.toContain('Alquiler / Expensas');
  await page.locator('[data-x=cancel]').click();

  await page.locator('[data-act=newtx]').click();
  opts=await opciones(page);
  expect(opts).toContain('Supermercado');
  expect(opts).not.toContain('Sueldo');
  await page.locator('[data-seg=type] [data-v=ingreso]').click();
  opts=await opciones(page);
  expect(opts).toContain('Sueldo');
  expect(opts).not.toContain('Supermercado');
  await page.locator('[data-x=cancel]').click();

  await page.locator('#nav button[data-view=fijos]').click();
  await page.locator('[data-act=editrec]', {hasText:'Alquiler'}).locator('.rtitle').click();
  await expect(page.locator('select[data-k=cat]')).toHaveValue('Supermercado');
  opts=await opciones(page);
  expect(opts).not.toContain('Sueldo');
  await page.locator('[data-seg=type] [data-v=ingreso]').click();
  opts=await opciones(page);
  expect(opts).toContain('Sueldo');
  expect(opts).not.toContain('Supermercado');
  await page.locator('[data-x=cancel]').click();

  await page.locator('[data-act=newrec]').click();
  opts=await opciones(page);
  expect(opts).toContain('Servicios');
  expect(opts).not.toContain('Sueldo');
  await page.locator('[data-x=cancel]').click();

  expect(errores, errores.join('\n')).toEqual([]);
  expect(escrituras, 'no hay que escribir en la base').toEqual([]);
});
