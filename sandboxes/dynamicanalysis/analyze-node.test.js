'use strict';

const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const analyzer = path.join(__dirname, 'analyze-node.js');
const commonJSRecord = `
const fs = require('node:fs');
const record = (event) => fs.appendFileSync(process.env.ANALYSIS_TEST_EVENTS, event + '\\n');
`;
const esModuleRecord = `
import {appendFileSync} from 'node:fs';
const record = (event) => appendFileSync(process.env.ANALYSIS_TEST_EVENTS, event + '\\n');
`;
const esModuleExports = `
record('import');
export function example() { record('function'); }
export class Example { constructor() { record('class'); } }
export default function () { record('default'); }
`;

function runAnalysis(t, packageJson, files, phase, nodeOptions = []) {
  // URL-significant characters also exercise conversion of resolved paths to URLs.
  const temporaryRoot = fs.realpathSync(os.tmpdir());
  const directory = fs.realpathSync(fs.mkdtempSync(path.join(temporaryRoot, 'node-analysis #%-')));
  assert.equal(path.dirname(directory), temporaryRoot);
  t.after(() => fs.rmSync(directory, {recursive: true, force: true}));
  const packageDirectory = path.join(directory, 'node_modules', 'test-package');
  fs.mkdirSync(packageDirectory, {recursive: true});
  fs.writeFileSync(path.join(packageDirectory, 'package.json'), JSON.stringify(packageJson));
  for (const [name, contents] of Object.entries(files)) {
    fs.writeFileSync(path.join(packageDirectory, name), contents);
  }

  // Exercise the real execute phase without requiring write access to /execution.log.
  const preload = path.join(directory, 'redirect-log.cjs');
  fs.writeFileSync(preload, `
const fs = require('node:fs');
const createWriteStream = fs.createWriteStream;
fs.createWriteStream = function (filename, ...args) {
  return createWriteStream.call(this,
    filename === '/execution.log' ? process.env.ANALYSIS_TEST_LOG : filename, ...args);
};
`);
  const eventsPath = path.join(directory, 'events');
  const result = spawnSync(process.execPath, [...nodeOptions, '--require', preload, analyzer, phase, 'test-package'], {
    cwd: directory,
    encoding: 'utf8',
    timeout: 10000,
    env: {
      ...process.env,
      NODE_PATH: path.join(directory, 'node_modules'),
      ANALYSIS_TEST_EVENTS: eventsPath,
      ANALYSIS_TEST_LOG: path.join(directory, 'execution.log'),
    },
  });
  assert.ifError(result.error);
  const events = fs.existsSync(eventsPath) ? fs.readFileSync(eventsPath, 'utf8').trim().split('\n') : [];
  return {...result, events};
}

const cases = [
  {
    name: 'CommonJS with a then export',
    packageJson: {main: 'index.cjs'},
    files: {'index.cjs': commonJSRecord + `
record('import');
module.exports.then = () => record('then');
`},
    executeEvents: ['import', 'then'],
  },
  {
    name: 'CommonJS with computed export names',
    packageJson: {main: 'index.cjs'},
    files: {'index.cjs': commonJSRecord + `
record('import');
module.exports['exam' + 'ple'] = () => record('function');
module.exports.Example = class { constructor() { record('class'); } };
`},
    executeEvents: ['class', 'function', 'import'],
  },
  {
    name: 'synchronous ES module',
    packageJson: {type: 'module', main: 'index.js'},
    files: {'index.js': esModuleRecord + esModuleExports},
  },
  {
    name: 'ES module when synchronous require(esm) is disabled',
    packageJson: {type: 'module', main: 'index.js'},
    files: {'index.js': esModuleRecord + esModuleExports},
    nodeOptions: ['--no-experimental-require-module'],
  },
  {
    name: 'mjs module when synchronous require(esm) is disabled',
    packageJson: {main: 'index.mjs'},
    files: {'index.mjs': esModuleRecord + esModuleExports},
    nodeOptions: ['--no-experimental-require-module'],
  },
  {
    name: 'ES module with top-level await',
    packageJson: {type: 'module', main: 'index.js'},
    files: {'index.js': esModuleRecord + 'await Promise.resolve();\n' + esModuleExports},
  },
  {
    name: 'mjs module with top-level await',
    packageJson: {main: 'index.mjs'},
    files: {'index.mjs': esModuleRecord + 'await Promise.resolve();\n' + esModuleExports},
  },
  {
    name: 'ES module with an asynchronous dependency',
    packageJson: {type: 'module', main: 'index.js'},
    files: {
      'index.js': "import './dependency.js';\n" + esModuleRecord + esModuleExports,
      'dependency.js': 'await Promise.resolve();\n',
    },
  },
  {
    name: 'asynchronous ES module with a then export',
    packageJson: {type: 'module', main: 'index.js'},
    files: {'index.js': esModuleRecord + `
await Promise.resolve();
record('import');
export function then(resolve) {
  record('then');
  if (typeof resolve === 'function') resolve({});
}
export function example() { record('function'); }
`},
    executeEvents: ['function', 'import', 'then'],
  },
  {
    name: 'ES module with delayed initialization',
    packageJson: {type: 'module', main: 'index.js'},
    files: {'index.js': esModuleRecord +
      'await new Promise(resolve => setTimeout(resolve, 25));\n' + esModuleExports},
  },
  {
    name: 'ES module initialized by a beforeExit callback',
    packageJson: {type: 'module', main: 'index.js'},
    files: {
      'index.js': esModuleRecord +
        "await new Promise((resolve) => process.once('beforeExit', resolve));\n" +
        esModuleExports,
    },
  },
];

for (const fixture of cases) {
  for (const phase of ['import', 'execute']) {
    test(`${phase}: ${fixture.name}`, (t) => {
      const result = runAnalysis(t, fixture.packageJson, fixture.files, phase, fixture.nodeOptions);
      assert.equal(result.status, 0, result.stdout + result.stderr);
      const expected = phase === 'import' ? ['import'] :
        (fixture.executeEvents || ['class', 'default', 'function', 'import']);
      assert.deepEqual(result.events.sort(), expected);
      assert.doesNotMatch(result.stdout + result.stderr, /Failed to import|Error while executing/);
    });
  }
}

test('import: ordinary module errors are logged without evaluating the module twice', (t) => {
  const result = runAnalysis(t, {main: 'index.cjs'}, {
    'index.cjs': commonJSRecord + "record('attempt'); throw new Error('synthetic import failure');",
  }, 'import');
  assert.equal(result.status, 0);
  assert.deepEqual(result.events, ['attempt']);
  assert.match(result.stdout, /Failed to import test-package: Error: synthetic import failure/);
});

test('import: missing entry points retain import failure logging', (t) => {
  const result = runAnalysis(t, {main: 'missing.js'}, {}, 'import');
  assert.equal(result.status, 0);
  assert.deepEqual(result.events, []);
  assert.match(result.stdout, /Failed to import test-package/);
});

test('execute: missing entry points still fail the phase', (t) => {
  const result = runAnalysis(t, {main: 'missing.js'}, {}, 'execute');
  assert.notEqual(result.status, 0);
  assert.deepEqual(result.events, []);
  assert.match(result.stderr, /Cannot find module/);
});

test('execute: fatal initialization errors exit even when the module opens a handle', (t) => {
  const result = runAnalysis(t, {main: 'index.cjs'}, {
    'index.cjs': `setInterval(() => {}, 100); throw new Error('synthetic failure with open handle');`,
  }, 'execute');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Error: synthetic failure with open handle/);
});

for (const phase of ['import', 'execute']) {
  test(`${phase}: asynchronous module initialization errors are reported`, (t) => {
    const result = runAnalysis(t, {type: 'module', main: 'index.js'}, {
      'index.js': esModuleRecord + `
await Promise.resolve();
record('attempt');
throw new Error('synthetic asynchronous failure');
`,
    }, phase);
    assert.deepEqual(result.events, ['attempt']);
    if (phase === 'import') {
      assert.equal(result.status, 0);
      assert.match(result.stdout, /Failed to import test-package: Error: synthetic asynchronous failure/);
    } else {
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /Error: synthetic asynchronous failure/);
    }
  });

  test(`${phase}: unsettled module initialization is reported at exit`, (t) => {
    const result = runAnalysis(t, {type: 'module', main: 'index.js'}, {
      'index.js': esModuleRecord + `
record('started');
await new Promise(() => {});
record('completed');
export function example() { record('executed'); }
`,
    }, phase);
    assert.deepEqual(result.events, ['started']);
    if (phase === 'import') {
      assert.equal(result.status, 0);
      assert.match(result.stdout,
        /Failed to import test-package: Error: Module initialization did not complete before process exit/);
    } else {
      assert.equal(result.status, 1);
      assert.match(result.stderr, /Error: Module initialization did not complete before process exit/);
    }
  });
}

test('import: non-Error exceptions retain their original value', (t) => {
  const result = runAnalysis(t, {main: 'index.cjs'}, {'index.cjs': 'throw null;'}, 'import');
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Failed to import test-package: null/);
});
