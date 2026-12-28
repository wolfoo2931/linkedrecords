#!/usr/bin/env node
//
// Follows docs/content/docs/getting-started.mdx like a reader would: runs its shell
// commands, copies its code into the files it names, and checks in a real browser that
// the app does what the text promises after each section.
//
// Commands and code are taken from the guide itself, never repeated here. STEPS lists
// every code block of the guide in order, so adding, removing or moving a block fails
// the run until STEPS is updated. Text changes are NOT detected: if the guide promises
// different behaviour, the checks below have to be adapted by hand.
//
// Usage: npm run verify:getting-started [-- --published]
//
//   default      uses docker-compose.yml from this checkout. Docker uses the local
//                ghcr.io/wolfoo2931/linkedrecords:latest image if there is one, so build
//                that tag first to verify the server code of this checkout.
//   --published  downloads docker-compose.yml from GitHub, exactly as the guide says.
//
// The stack gets its own Docker Compose project name instead of the one in the guide,
// so that the cleanup can never delete the database of another stack.
//
// CHROME_PATH selects a browser binary other than the Chrome found by WebdriverIO.
//
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { remote } from 'webdriverio';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GUIDE = path.join(REPO, 'docs/content/docs/getting-started.mdx');
const COMPOSE_PROJECT = `lr-verify-guide-${process.pid}-${Date.now()}`;
const PUBLISHED = process.argv.includes('--published');
const TIMEOUT = 30_000;

const ALICE = 'alice@example.com';
const BOB = 'bob@example.com';

let workspace; // temporary directory in which the guide is followed
let cwd;
let appUrl;
const processes = [];
const browsers = {};

// --- Reading the guide -------------------------------------------------------------

// The docs site does not show these comments, so readers do not copy them.
const removeHighlightComments = (code) => code
  .replace(/[ \t]*(\{\/\*|\/\*|\/\/) \[!code [^\]]*\]( \*\/\}?)?/g, '');

function readCodeBlocks() {
  const blocks = [];
  let heading = '';
  let block = null;

  fs.readFileSync(GUIDE, 'utf8').split('\n').forEach((line, index) => {
    if (block) {
      if (line.trim() === '```') {
        blocks.push({ ...block, code: removeHighlightComments(block.lines.join('\n')) });
        block = null;
      } else {
        block.lines.push(line);
      }
    } else if (/^(\s*~~~|\s+```)/.test(line)) {
      assert.fail(`Line ${index + 1} of the guide starts a code block with "~~~" or indentation, use \`\`\` without indentation`);
    } else if (line.startsWith('```')) {
      block = {
        heading, lang: line.slice(3).trim(), line: index + 1, lines: [],
      };
    } else if (/^#+ /.test(line)) {
      heading = line.replace(/^#+ /, '');
    }
  });

  assert(!block, 'The guide contains an unclosed code block');
  return blocks;
}

// --- Following instructions --------------------------------------------------------

function runCommands({ code }) {
  const cwdFile = path.join(workspace, '.cwd');
  // The working directory is carried over because the guide uses `cd`.
  const { status } = spawnSync('bash', ['-ec', `${code}\npwd > "${cwdFile}"`], {
    cwd, stdio: ['ignore', 'inherit', 'inherit'],
  });
  assert.equal(status, 0, `Command failed with exit code ${status}`);
  cwd = fs.readFileSync(cwdFile, 'utf8').trim();
}

// Starts commands which keep running and waits until they print `pattern`.
function startCommands(code, pattern, timeout) {
  const child = spawn('bash', ['-ec', code], {
    cwd,
    detached: true, // own process group, so that stopping it also stops its children
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, NO_COLOR: '1' },
  });
  const entry = {
    child,
    name: code.trim().split('\n').pop(),
    output: '',
    // Unlike "exit", "close" also waits for the children of the shell.
    closed: new Promise((resolve) => { child.on('close', resolve); }),
  };
  processes.push(entry);

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`"${entry.name}" did not print ${pattern} within ${timeout / 1000}s`));
    }, timeout);
    const onData = (data) => {
      entry.output += data;
      const match = entry.output.match(pattern);
      if (match) {
        clearTimeout(timer);
        resolve(match);
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', (exitCode) => {
      clearTimeout(timer);
      reject(new Error(`"${entry.name}" exited early with code ${exitCode}`));
    });
  });
}

// The guide mentions this command in the text and not in a code block.
function checkAgentSkill() {
  const command = fs.readFileSync(GUIDE, 'utf8').match(/`npx (skills add) (\S+)`/);
  assert(command, 'Expected the guide to mention "npx skills add <repository>"');
  const [, add, repository] = command;
  const source = PUBLISHED ? repository : REPO;

  const { status } = spawnSync('npx', ['--yes', ...add.split(' '), source, '--yes'], {
    cwd,
    stdio: ['ignore', 'inherit', 'inherit'],
    env: { ...process.env, DISABLE_TELEMETRY: '1' },
  });
  assert.equal(status, 0, `Installing the skill failed with exit code ${status}`);

  const skill = path.join(cwd, '.agents/skills/linkedrecords');
  const text = fs.readFileSync(path.join(skill, 'SKILL.md'), 'utf8');
  const references = new Set(text.match(/references\/[\w-]+\.md/g));
  assert(references.size > 0, 'Expected the skill to mention reference files');
  references.forEach((file) => assert(fs.existsSync(path.join(skill, file)), `${file} was not installed`));
}

async function startBackend({ code }) {
  let commands = code;

  if (!PUBLISHED) {
    const download = /^curl .*\/docker-compose\.yml$/m;
    assert.match(code, download, 'Expected the guide to download docker-compose.yml with curl');
    commands = code.replace(download, () => `cp "${path.join(REPO, 'docker-compose.yml')}" .`);
  }

  const project = /(?<=^docker compose -p )\S+/m;
  assert.match(commands, project, 'Expected the guide to run "docker compose -p <project>"');
  commands = commands.replace(project, COMPOSE_PROJECT);
  await startCommands(commands, /LinkedRecords is running on port 6543/, 300_000);
}

async function startDevServer({ code }) {
  [, appUrl] = await startCommands(code, /(http:\/\/localhost:\d+)/, 60_000);
}

const appFile = (file) => path.join(cwd, file);

const replaceFile = (file) => ({ code }) => {
  assert(fs.existsSync(appFile(file)), `${file} does not exist in the scaffold`);
  fs.writeFileSync(appFile(file), `${code}\n`);
};

// Replaces the one part of App.tsx which matches `pattern`.
function replaceInApp(pattern, code) {
  const source = fs.readFileSync(appFile('src/App.tsx'), 'utf8');
  const count = [...source.matchAll(new RegExp(pattern, 'gm'))].length;
  assert.equal(count, 1, `Expected exactly one match for ${pattern} in App.tsx, found ${count}`);
  fs.writeFileSync(appFile('src/App.tsx'), source.replace(new RegExp(pattern, 'm'), () => code));
}

const replaceComponent = (name) => ({ code }) => {
  assert(code.startsWith(`function ${name}() {`), `Expected the code block to define ${name}`);
  replaceInApp(`^function ${name}\\(\\) \\{\\n[\\s\\S]*?^\\}$`, code);
};

const addAboveApp = ({ code }) => replaceInApp('^function App\\(\\) \\{$', `${code}\n\nfunction App() {`);

const replaceTermDeclaration = ({ code }) => {
  replaceInApp('^ {6}await lr\\.Fact\\.createAll\\(\\[\\n[\\s\\S]*?^ {6}\\]\\);$', code);
};

const replaceShareTodo = ({ code }) => {
  replaceInApp('^ {2}const \\[ , shareTodo \\][\\s\\S]*?^ {2}\\}, \\[ lr\\.Fact \\]\\);$', code);
};

// --- Using the app -----------------------------------------------------------------

async function newBrowser() {
  const browser = await remote({
    logLevel: 'warn',
    waitforTimeout: TIMEOUT,
    capabilities: {
      browserName: 'chrome',
      // Same reason and setting as in wdio.conf.ts; also needed to answer prompt().
      'wdio:enforceWebDriverClassic': true,
      'goog:chromeOptions': {
        args: ['--headless=new', '--window-size=1200,900'],
        ...(process.env.CHROME_PATH && { binary: process.env.CHROME_PATH }),
      },
    },
  });
  return browser;
}

// The app identifies the user and declares its terms after loading, and gives no sign
// when it is done. Leaving the page before that can log the user out, because the SDK
// takes the aborted /userinfo request for an expired session.
async function waitUntilSettled(browser) {
  await browser.pause(3000);
  assert(!await browser.$('vite-error-overlay').isExisting(), 'Vite reports an error in the app');
}

async function openApp(browser) {
  await browser.url(appUrl);
  await waitUntilSettled(browser);
}

async function login(email) {
  const browser = await newBrowser();
  browsers[email] = browser;
  await browser.url(appUrl);
  await browser.$(`//button[contains(., "${email}")]`).click();
  await browser.waitUntil(async () => await browser.getUrl() === `${appUrl}/`, {
    timeoutMsg: `Not back in the app after logging in as ${email}`,
  });
  await waitUntilSettled(browser);
  return browser;
}

const todo = (browser, title) => browser.$(`//li[.//span[normalize-space()="${title}"]]`);

// Active todos have an "Archive" button, archived ones a "Restore" button.
const todoWithButton = (browser, title, button) => browser.$(
  `//li[.//span[normalize-space()="${title}"]]//button[normalize-space()="${button}"]`,
);

async function addTodo(browser, title) {
  await browser.$('input[placeholder="What needs to be done?"]').setValue(title);
  await browser.$('button=Add').click();
  await todo(browser, title).waitForDisplayed();
}

async function completeTodo(browser, title) {
  const checkbox = () => todo(browser, title).$('input[type=checkbox]');
  await checkbox().click();
  await browser.waitUntil(() => checkbox().isSelected(), {
    timeoutMsg: `"${title}" was not marked as completed`,
  });
}

async function shareTodo(browser, title, email) {
  await todoWithButton(browser, title, 'Share').click();
  await browser.waitUntil(() => browser.isAlertOpen(), { timeoutMsg: 'No prompt for an email address' });
  await browser.sendAlertText(email);
  await browser.acceptAlert();
  await browser.pause(2000);
  assert(!await browser.isAlertOpen(), `Sharing with ${email} was answered with an alert`);
}

// --- Checks ------------------------------------------------------------------------

async function checkHelloWorld() {
  const browser = await newBrowser();
  browsers.anonymous = browser;
  await browser.url(appUrl);
  await browser.$('div*=LinkedRecords Hello World').waitForDisplayed();
}

async function checkTodoApp() {
  const alice = await login(ALICE); // "We will be prompted to login"
  await addTodo(alice, 'Buy milk');
  await completeTodo(alice, 'Buy milk');

  // "If we reload the page, all todos are persisted"
  await openApp(alice);
  await todo(alice, 'Buy milk').waitForDisplayed();
  assert(await todo(alice, 'Buy milk').$('input[type=checkbox]').isSelected(), 'Completed state is lost after a reload');

  // "If we log in as another user, we see different todos"
  const bob = await login(BOB);
  await addTodo(bob, 'Walk the dog');
  assert(!await todo(bob, 'Buy milk').isExisting(), 'Bob sees a todo of Alice');
  await openApp(alice);
  await todo(alice, 'Buy milk').waitForDisplayed();
  assert(!await todo(alice, 'Walk the dog').isExisting(), 'Alice sees a todo of Bob');
}

async function checkUserInfo() {
  for (const email of [ALICE, BOB]) {
    await openApp(browsers[email]);
    await browsers[email].$(`span=${email}`).waitForDisplayed();
  }
}

async function checkArchive() {
  const alice = browsers[ALICE];
  await openApp(alice);
  await todoWithButton(alice, 'Buy milk', 'Archive').click();
  await todoWithButton(alice, 'Buy milk', 'Restore').waitForDisplayed();
  await todoWithButton(alice, 'Buy milk', 'Archive').waitForExist({ reverse: true });
  await alice.$('h2=Archived').waitForDisplayed();

  await todoWithButton(alice, 'Buy milk', 'Restore').click();
  await todoWithButton(alice, 'Buy milk', 'Archive').waitForDisplayed();
  await alice.$('h2=Archived').waitForExist({ reverse: true });
}

// "can see it and even check/uncheck the completed checkbox, but they cannot archive"
async function checkShareWithoutRefine() {
  const alice = browsers[ALICE];
  const bob = browsers[BOB];
  await openApp(alice);
  await addTodo(alice, 'Plan party');
  await shareTodo(alice, 'Plan party', BOB);

  await openApp(bob);
  await todo(bob, 'Plan party').waitForDisplayed();
  await completeTodo(bob, 'Plan party');
  await openApp(alice);
  await alice.waitUntil(() => todo(alice, 'Plan party').$('input[type=checkbox]').isSelected(), {
    timeoutMsg: 'Alice does not see that Bob completed the shared todo',
  });

  await todoWithButton(bob, 'Plan party', 'Archive').click();
  await bob.pause(3000);
  await openApp(bob);
  await todoWithButton(bob, 'Plan party', 'Archive').waitForDisplayed();
  assert(!await todoWithButton(bob, 'Plan party', 'Restore').isExisting(), 'Bob archived a todo without $canRefine');
}

// "the user would need to share it again", "Now the shared user can archive and unarchive"
async function checkShareWithRefine() {
  const alice = browsers[ALICE];
  const bob = browsers[BOB];
  await openApp(alice);
  await shareTodo(alice, 'Plan party', BOB);

  await openApp(bob);
  await todoWithButton(bob, 'Plan party', 'Archive').click();
  await todoWithButton(bob, 'Plan party', 'Restore').waitForDisplayed();
  await todoWithButton(bob, 'Plan party', 'Restore').click();
  await todoWithButton(bob, 'Plan party', 'Archive').waitForDisplayed();
}

// --- The guide, one entry per code block ---------------------------------------------
// [heading above the block, language, what the reader does with it, check afterwards]

const STEPS = [
  ['Quick Start', 'bash', startBackend],
  ['Setup React Using Vite', 'sh', runCommands, checkAgentSkill],
  ['Clean up Scaffold App', 'sh', runCommands],
  ['Clean up Scaffold App', 'tsx', replaceFile('src/App.tsx')],
  ['Install NPM Packages', 'sh', runCommands],
  ['Add Tailwind CSS', 'ts', replaceFile('vite.config.ts')],
  ['Add Tailwind CSS', 'css', replaceFile('src/index.css')],
  ['Start the Development Server', 'sh', startDevServer, checkHelloWorld],
  ['Implement a Simple todo App', 'tsx', replaceFile('src/main.tsx')],
  ['Implement a Simple todo App', 'tsx', replaceFile('src/App.tsx'), checkTodoApp],
  ['Display the Logged-in User', 'tsx', addAboveApp],
  ['Display the Logged-in User', 'tsx', replaceComponent('App'), checkUserInfo],
  ['Declare the New Terms First', 'tsx', replaceTermDeclaration],
  ['Update the TodoList Component', 'tsx', replaceComponent('TodoList'), checkArchive],
  ['Add a "Share" feature', 'tsx', replaceComponent('TodoList'), checkShareWithoutRefine],
  ['Understanding Permission Limitations', 'tsx', replaceShareTodo, checkShareWithRefine],
];

function assertGuideMatchesSteps(blocks) {
  const describe = (heading, lang) => (heading === undefined ? '(nothing)' : `${lang} block under "${heading}"`);

  for (let i = 0; i < Math.max(blocks.length, STEPS.length); i += 1) {
    const actual = describe(blocks[i]?.heading, blocks[i]?.lang);
    const expected = describe(STEPS[i]?.[0], STEPS[i]?.[1]);
    assert.equal(actual, expected, [
      `Code block ${i + 1} of the guide${blocks[i] ? ` (line ${blocks[i].line})` : ''} is not the one this script expects.`,
      `  guide:  ${actual}`,
      `  script: ${expected}`,
      'Update STEPS and the checks in bin/verify-getting-started.mjs to match the guide.',
    ].join('\n'));
  }
}

async function printDiagnostics() {
  for (const [name, browser] of Object.entries(browsers)) {
    try {
      if (await browser.isAlertOpen()) {
        console.error(`\n--- Browser of ${name} shows an alert: ${await browser.getAlertText()}`);
        await browser.dismissAlert();
      }
      console.error(`\n--- Browser of ${name} (${await browser.getUrl()})\n${await browser.$('body').getText()}`);
      const logs = await browser.getLogs('browser');
      console.error(logs.map(({ level, message }) => `[${level}] ${message}`).join('\n'));
    } catch (error) {
      console.error(`\n--- Browser of ${name}: ${error.message}`);
    }
  }
  for (const { name, output } of processes) {
    console.error(`\n--- Output of "${name}"\n${output.split('\n').slice(-100).join('\n')}`);
  }
}

async function stopProcess({ child, closed }) {
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    // has exited already
  }
  await closed;
}

// Returns false if the stack could not be removed.
async function cleanUp() {
  await Promise.allSettled(Object.values(browsers).map((browser) => browser.deleteSession()));
  await Promise.all(processes.map(stopProcess));

  const down = ['compose', '-p', COMPOSE_PROJECT, 'down', '-v'];
  const { status, error } = spawnSync('docker', down, { cwd: workspace, stdio: 'inherit' });

  if (status !== 0) {
    console.error(`\nCould not remove the Docker Compose stack (${error?.message ?? `exit code ${status}`}). Remove it with:`);
    console.error(`  cd ${workspace} && docker ${down.join(' ')}`);
    return false;
  }

  fs.rmSync(workspace, { recursive: true, force: true });
  return true;
}

let interrupted = false;
let current;

async function followGuide(blocks) {
  for (const [index, [heading, , follow, check]] of STEPS.entries()) {
    // Commands block the event loop, so give a signal received meanwhile a chance.
    await new Promise((resolve) => { setImmediate(resolve); });
    if (interrupted) return;

    const block = blocks[index];
    current = `"${heading}" (getting-started.mdx:${block.line})`;
    console.log(`\n=== ${index + 1}/${STEPS.length} ${current}`);
    await follow(block);
    if (check) {
      await check();
      console.log(`${check.name} passed`);
    }
  }
}

const blocks = readCodeBlocks();
assertGuideMatchesSteps(blocks);
workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'lr-getting-started-'));
cwd = workspace;

const interruption = new Promise((resolve) => {
  // Handlers stay registered, so that a second signal does not abort the cleanup.
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      interrupted = true;
      resolve();
    });
  }
});

let failed = false;

try {
  await Promise.race([followGuide(blocks), interruption]);
} catch (error) {
  failed = true;
  // Ctrl+C also stops the running command, which is no problem of the guide.
  await new Promise((resolve) => { setImmediate(resolve); });
  if (!interrupted) {
    await printDiagnostics();
    console.error(`\nThe getting started guide is broken at ${current}:\n${error.stack}`);
  }
}

if (interrupted) {
  failed = true;
  console.error('\nInterrupted, cleaning up.');
} else if (!failed) {
  console.log('\nThe getting started guide works.');
}

const cleanedUp = await cleanUp();

process.exit(failed || !cleanedUp ? 1 : 0);
