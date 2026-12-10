import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarApp } from '../src/app.ts';
import { lerConfig } from '../src/config.ts';

async function pedir(app: Awaited<ReturnType<typeof criarApp>>['app'], senha?: string) {
  const r = await app.inject({ method: 'POST', url: '/api/sessoes', ...(senha === undefined ? {} : { payload: { senha } }) });
  return r.statusCode;
}

test('com SENHA_DONO, só cria sessão quem sabe a senha, e há limite de tentativas', async () => {
  const { app, sessoes } = await criarApp({ config: lerConfig({ SENHA_DONO: 'segredo-do-dono' }) });
  try {
    assert.equal(await pedir(app), 401);
    assert.equal(await pedir(app, 'errada'), 401);
    assert.equal(sessoes.size, 0);
    assert.equal(await pedir(app, 'segredo-do-dono'), 201);
    for (let i = 0; i < 9; i++) assert.equal(await pedir(app, 'errada'), 401);
    assert.equal(await pedir(app, 'segredo-do-dono'), 429);
    assert.equal(sessoes.size, 1);
  } finally {
    await app.close();
  }
});

test('no Render, o endereço público vem do ambiente, e PUBLIC_URL tem prioridade', () => {
  const render = { RENDER_EXTERNAL_URL: 'https://exemplo.onrender.com' };
  assert.equal(lerConfig(render).publicUrl, 'https://exemplo.onrender.com');
  assert.equal(lerConfig({ ...render, PUBLIC_URL: 'https://quiz.exemplo.com/' }).publicUrl, 'https://quiz.exemplo.com');
});
