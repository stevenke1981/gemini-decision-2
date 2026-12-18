import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { session } from '../src/mcp.js';
import { limit } from '../src/google.js';
import route from '../examples/route.json' with { type: 'json' };

const bin = 'bin/gemini-decision-2.js';
function cli(args, input = '', script = bin) {
  const result = spawnSync(process.execPath, [script, ...args], {
    input, encoding: 'utf8', windowsHide: true, timeout: 15000,
    env: { ...process.env, GEMINI_API_KEY: '', GOOGLE_API_KEY: '' },
  });
  assert.ifError(result.error);
  return result;
}
test('all JSON examples and the MCP client run offline', () => {
  for (const file of ['support', 'image', 'choice', 'noul', 'score', 'route', 'skills', 'locate']) {
    const name = ['support', 'image'].includes(file) ? 'decide' : file;
    const result = cli([name, '--file', 'examples/' + file + '.json', '--dry-run']);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).status, 'preview');
  }
  assert.equal(cli(['--dry-run'], '', 'examples/mcp-client.js').status, 0);
});

test('CLI handles BOM, stdin, help, flags, missing credentials and exit codes', () => {
  const args = ['route', '--file', '-'];
  const data = JSON.stringify(route);
  assert.equal(cli([...args, '--dry-run'], '\uFEFF' + data).status, 0);
  assert.equal(cli(['noul', '--input', '中文', '--instructions', '中文嗎？', '--dry-run']).status, 0);
  assert.equal(cli(['doctor']).status, 0);
  assert.equal(cli(['doctor', '--live']).status, 1);
  assert.equal(JSON.parse(cli(args, data).stderr).error.code, 'NO_KEY');
  assert.match(cli(['help', 'choice']).stdout, /criteria/);
  assert.match(cli(['--version']).stdout, /^\d+\.\d+\.\d+/);
  for (const result of [
    cli(args, '{'), cli(['route', '--file', 'missing.json']), cli(['unknown']),
    cli([...args, '--dry-run', '--live'], data), cli(args, JSON.stringify({ ...route, live: true })),
  ]) {
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.equal(JSON.parse(result.stderr).error.code, 'INVALID_INPUT');
  }
});

const message = (method, id, params = {}) => ({ jsonrpc: '2.0', method, id, params });
const init = message('initialize', 0, { protocolVersion: '2025-11-25' });
const ready = message('notifications/initialized');
const call = (id, args) => message('tools/call', id, { name: 'gd2_route', arguments: args });

test('real stdio lifecycle, parse errors, tools, failed call and recovery', () => {
  const input = [message('tools/list', -1), init, ready, message('tools/list', 1),
    call(2, route), call(3, { ...route, live: false }), message('no-method', 4),
    message('ping', 5)].map(x => JSON.stringify(x)).join('\r\n');
  const result = cli(['mcp'], '{\n' + input);
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const replies = result.stdout.trim().split('\n').map(s => JSON.parse(s));
  assert.equal(replies.length, 8);
  assert.equal(replies[0].error.code, -32700);
  assert.equal(replies[1].error.code, -32002);
  assert.equal(replies[2].result.protocolVersion, '2025-11-25');
  assert.equal(replies[3].result.tools.length, 9);
  assert.equal(replies[4].result.isError, true);
  assert.equal(replies[4].result.structuredContent.error.code, 'NO_KEY');
  assert.equal(replies[5].result.structuredContent.status, 'preview');
  assert.equal(replies[6].error.code, -32601);
  assert.deepEqual(replies[7].result, {});
});

test('misplaced live options cannot trigger a billable MCP call', async () => {
  let calls = 0;
  const handle = session({ env: { GOOGLE_API_KEY: 'mock' }, send: () => { calls++; } });
  await handle(init);
  await handle(ready);
  const msg = call(4, route);
  for (const request of [{ ...msg, live: false }, { ...msg, params: { ...msg.params, live: false } },
    { ...msg, params: { ...msg.params, dryRun: true } }]) {
    assert.equal((await handle(request)).error.code, -32602);
  }
  assert.equal((await handle(call(5, { ...route, live: 'false' }))).result.isError, true);
  assert.equal(calls, 0);
});

test('stdio rejects oversized frames and processes next request', () => {
  const result = cli(['mcp'], 'a'.repeat(limit + 1) + '\n' + JSON.stringify(message('ping', 1)) + '\n');
  assert.equal(result.status, 0);
  const [first, second] = result.stdout.trim().split('\n').map(s => JSON.parse(s));
  assert.equal(first.error.code, -32600);
  assert.deepEqual(second.result, {});
});
