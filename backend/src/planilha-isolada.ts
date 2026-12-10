// Lê a planilha em uma thread separada, com teto de memória e de tempo.
// Um arquivo minúsculo pode pedir uma matriz de bilhões de células; sem isolamento,
// isso derrubaria o servidor e todas as partidas em andamento.

import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { lerPlanilha, type ResultadoPlanilha } from './planilha.ts';

const MARCA = 'superquis-planilha';
const LIMITE = { memoriaMb: 192, tempoMs: 8000 };

const recusada: ResultadoPlanilha = {
  ok: false,
  erros: [{
    linha: 0,
    coluna: '',
    mensagem: 'A planilha é grande ou complexa demais. Copie só as perguntas para o modelo e envie de novo.',
  }],
};

export function lerPlanilhaIsolada(dados: Buffer): Promise<ResultadoPlanilha> {
  return new Promise((resolver) => {
    const worker = new Worker(new URL(import.meta.url), {
      workerData: { marca: MARCA, dados },
      resourceLimits: { maxOldGenerationSizeMb: LIMITE.memoriaMb },
    });
    const terminar = (resultado: ResultadoPlanilha) => {
      clearTimeout(prazo);
      resolver(resultado);
      void worker.terminate();
    };
    const prazo = setTimeout(() => terminar(recusada), LIMITE.tempoMs);
    worker.once('message', terminar);
    worker.once('error', () => terminar(recusada));
    worker.once('exit', () => terminar(recusada));
  });
}

if (!isMainThread && workerData?.marca === MARCA) {
  parentPort!.postMessage(await lerPlanilha(Buffer.from(workerData.dados)));
}
