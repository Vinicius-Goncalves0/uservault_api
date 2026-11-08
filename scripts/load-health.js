import 'dotenv/config';

const target = process.env.LOAD_TEST_URL ?? 'http://127.0.0.1:8080/health';
const totalRequests = Number(process.env.LOAD_TEST_REQUESTS ?? 100);
const concurrency = Number(process.env.LOAD_TEST_CONCURRENCY ?? 10);
const maxP95Ms = Number(process.env.LOAD_TEST_MAX_P95_MS ?? 1000);

if (!Number.isInteger(totalRequests) || totalRequests < 1) {
  throw new Error('LOAD_TEST_REQUESTS deve ser um inteiro maior que zero.');
}

if (!Number.isInteger(concurrency) || concurrency < 1) {
  throw new Error('LOAD_TEST_CONCURRENCY deve ser um inteiro maior que zero.');
}

const latencies = [];
const failures = [];
let nextRequest = 0;
let authorization;

if (process.env.LOAD_TEST_AUTH === 'true') {
  const loginUrl = new URL('/auth', target);
  const response = await fetch(loginUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: process.env.LOAD_TEST_AUTH_NAME ?? 'load-test-admin',
      password: process.env.LOAD_TEST_AUTH_PASSWORD ?? 'LoadTest@123',
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = await response.json();

  if (!response.ok || !body.token) {
    throw new Error(`Não foi possível autenticar a carga: HTTP ${response.status}`);
  }

  authorization = `Bearer ${body.token}`;
}

async function worker() {
  while (nextRequest < totalRequests) {
    const requestNumber = nextRequest;
    nextRequest += 1;
    const startedAt = performance.now();

    try {
      const response = await fetch(target, {
        headers: authorization ? { Authorization: authorization } : undefined,
        signal: AbortSignal.timeout(10_000),
      });
      const latency = performance.now() - startedAt;
      latencies.push(latency);

      if (!response.ok) {
        failures.push(`requisição ${requestNumber + 1}: HTTP ${response.status}`);
      }
    } catch (error) {
      latencies.push(performance.now() - startedAt);
      failures.push(`requisição ${requestNumber + 1}: ${error.message}`);
    }
  }
}

const startedAt = performance.now();
await Promise.all(Array.from({ length: Math.min(concurrency, totalRequests) }, worker));
const elapsedMs = performance.now() - startedAt;
const orderedLatencies = [...latencies].sort((left, right) => left - right);
const percentile = (fraction) => orderedLatencies[Math.ceil(orderedLatencies.length * fraction) - 1];
const p95 = percentile(0.95);

console.table({
  alvo: target,
  requisicoes: totalRequests,
  concorrencia: concurrency,
  falhas: failures.length,
  'limite p95 (ms)': maxP95Ms,
  'tempo total (ms)': elapsedMs.toFixed(2),
  'média (ms)': (latencies.reduce((total, value) => total + value, 0) / latencies.length).toFixed(2),
  'p95 (ms)': p95.toFixed(2),
  'requisições/s': (totalRequests / (elapsedMs / 1000)).toFixed(2),
});

if (failures.length > 0 || p95 > maxP95Ms) {
  console.error(
    failures.length > 0
      ? failures.slice(0, 10).join('\n')
      : `p95 de ${p95.toFixed(2)} ms excedeu o limite de ${maxP95Ms} ms.`,
  );
  process.exitCode = 1;
}
