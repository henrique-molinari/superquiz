import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { criarApp } from './app.ts';
import { lerConfig, urlPublica } from './config.ts';

const arquivoEnv = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(arquivoEnv)) process.loadEnvFile(arquivoEnv);

const config = lerConfig();
const { app } = await criarApp({ config });

try {
  await app.listen({ port: config.porta, host: config.host });
} catch (erro) {
  if ((erro as NodeJS.ErrnoException).code === 'EADDRINUSE') {
    console.error(`A porta ${config.porta} já está em uso. Defina outra em PORT.`);
    process.exit(1);
  }
  throw erro;
}

const publica = urlPublica(config, config.porta);
console.log('SuperQuiz no ar.');
console.log(`  Telão (neste computador): http://localhost:${config.porta}/host`);
console.log(`  Endereço para os celulares (QR): ${publica}`);
if (process.env.RENDER && !config.senhaDono) {
  console.warn('Atenção: defina SENHA_DONO; sem ela, qualquer pessoa com o endereço cria sessões.');
}
if (!config.publicUrl && publica.includes('localhost')) {
  console.log('  Atenção: nenhuma rede local encontrada. Conecte-se ao Wi-Fi ou defina PUBLIC_URL.');
}

for (const sinal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(sinal, () => void app.close().then(() => process.exit(0)));
}
