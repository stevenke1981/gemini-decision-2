#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { createReadStream } from 'node:fs';
import { help, run, version } from '../src/core.js';
import { commands, isObject } from '../src/schema.js';
import { readLimited } from '../src/google.js';
import { DecisionError, failure, invalid } from '../src/errors.js';
import { serve } from '../src/mcp.js';

async function fromFile(file) {
  let text;
  try {
    text = await readLimited(file === '-' ? process.stdin : createReadStream(file));
  } catch (err) {
    if (err instanceof DecisionError) throw err;
    invalid('Cannot read input file');
  }
  let args;
  try { args = JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch { invalid('Expected UTF-8 JSON'); }
  if (!isObject(args) || Object.hasOwn(args, 'live')) invalid('Use an object without live. For offline preview use --dry-run');
  return args;
}

async function main(argv) {
  if (!argv.length || argv.includes('--help') || argv.includes('-h') || argv[0] === 'help') {
    const name = argv.find(v => v !== 'help' && !v.startsWith('-'));
    if (!name || name === 'mcp') return console.log(help);
    if (!Object.hasOwn(commands, name)) invalid('Unknown command');
    return console.log(commands[name].description + '\n' + JSON.stringify(commands[name].inputSchema, null, 2));
  }
  if (argv.length === 1 && ['--version', '-v'].includes(argv[0])) return console.log(version);
  if (argv.length === 1 && argv[0] === 'mcp') return serve();
  const [name, ...args] = argv;
  let flags;
  try {
    const str = { type: 'string' }, bool = { type: 'boolean' };
    flags = parseArgs({ args, options: {
      file: str, input: str, instructions: str, live: bool, 'dry-run': bool,
    } }).values;
  } catch { invalid('Invalid command arguments'); }
  const { file, live, 'dry-run': preview, ...inline } = flags;
  if (live && preview) invalid('Choose either --live or --dry-run');
  if (file !== undefined && Object.keys(inline).length) invalid('Do not mix file and inline inputs');
  const data = file !== undefined ? await fromFile(file) : inline;
  if (live) data.live = true;
  if (preview) data.live = false;
  console.log(JSON.stringify(await run(name, data), null, 2));
}

main(process.argv.slice(2)).catch(err => {
  const result = failure(err);
  console.error(JSON.stringify(result));
  process.exitCode = result.error.code === 'INVALID_INPUT' ? 2 : 1;
});
