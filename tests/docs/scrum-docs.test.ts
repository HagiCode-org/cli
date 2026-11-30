import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runCli } from '../../src/main';
import { createDependencies } from '../commands/testHelpers';

const root = path.resolve(__dirname, '../..');
const read = (relative: string) => readFileSync(path.join(root, relative), 'utf8');

const reference = read('skills/hagi/references/scrum.md');
const skill = read('skills/hagi/SKILL.md');
const readme = read('README.md');
const cliUsage = read('skills/hagi/references/cli-usage.md');

function section(markdown: string, heading: string): string {
  const start = markdown.indexOf(`\n${heading}\n`);
  expect(start, `heading ${heading}`).toBeGreaterThanOrEqual(0);
  const next = markdown.indexOf('\n## ', start + heading.length + 2);
  return markdown.slice(start, next < 0 ? undefined : next);
}

/** Every text that documents the Scrum commands: the whole reference, the whole skill and the README section. */
const scrumDocs: Array<[string, string]> = [
  ['skills/hagi/references/scrum.md', reference],
  ['skills/hagi/SKILL.md', skill],
  ['README.md', section(readme, '## Scrum Commands')],
];

async function help(...args: string[]): Promise<string> {
  const { dependencies, stdout } = createDependencies();
  expect(await runCli(['node', 'hagi', 'scrum', ...args, '--help'], dependencies)).toBe(0);
  return stdout.join('');
}

/** The subcommand names listed under `Commands:` in one command's help. The implicit `help` entry is left out. */
function subcommands(helpText: string): string[] {
  const lines = helpText.split('\n');
  const start = lines.findIndex(line => line === 'Commands:');
  if (start < 0) {
    return [];
  }

  const names: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === '') {
      break;
    }
    const entry = line.match(/^ {2}([a-z][a-z-]*)(?:\s|$)/);
    if (entry && entry[1] !== 'help') {
      names.push(entry[1]);
    }
  }
  return names;
}

// The real command tree, read from `hagi scrum --help` and every nested --help. Keyed by the words of the path.
const helpByPath = new Map<string, string>();

async function load(words: string[]): Promise<void> {
  const text = await help(...words);
  helpByPath.set(words.join(' '), text);
  for (const child of subcommands(text)) {
    await load([...words, child]);
  }
}

/** Follow the words through the tree; stop at a leaf (the rest are arguments). Fails on a word that is not a subcommand. */
function resolve(words: string[]): { ok: boolean; path: string[] } {
  const found: string[] = [];
  for (const word of words) {
    const children = subcommands(helpByPath.get(found.join(' '))!);
    if (children.length === 0) {
      break;
    }
    if (!children.includes(word)) {
      return { ok: false, path: found };
    }
    found.push(word);
  }
  return { ok: true, path: found };
}

const optionsIn = (text: string) => [...text.matchAll(/(?<![\w-])--[a-z][a-z-]*/g)].map(match => match[0]);

/** GitHub-style anchor for a heading. */
const slug = (heading: string) => heading.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-');

describe('scrum docs match the CLI help', () => {
  it('load the command tree from the real help', async () => {
    await load([]);
    const top = subcommands(helpByPath.get('')!);
    expect(top).toEqual(['brief', 'backlog', 'initiative', 'item', 'sprint', 'settings', 'feed', 'check']);
    expect(subcommands(helpByPath.get('item')!)).toEqual(
      expect.arrayContaining(['show', 'create', 'update', 'rank', 'set-status', 'assign', 'claim', 'close', 'reopen', 'archive', 'unarchive', 'link', 'unlink', 'adopt', 'hand-to-agent']),
    );
    expect(subcommands(helpByPath.get('sprint')!)).toEqual(
      expect.arrayContaining(['show', 'plan', 'update', 'add', 'remove', 'start', 'close', 'archive', 'unarchive']),
    );
  });

  it('names only commands that exist, and only options that the named command has', () => {
    for (const [file, text] of scrumDocs) {
      // Each `hagi scrum ...` mention: its words must walk the real tree, and the options up to the next mention must belong to it.
      const mentions = [...text.matchAll(/hagi scrum((?:[ \t]+[a-z][a-z-]*)*)/g)];
      for (let index = 0; index < mentions.length; index += 1) {
        const mention = mentions[index];
        const words = mention[1].trim().split(/\s+/).filter(Boolean);
        const resolved = resolve(words);
        expect(resolved.ok, `${file}: \`hagi scrum ${words.join(' ')}\` is not a command`).toBe(true);

        // The options of a mention are the ones on its own line (a table row or a code line), up to the next mention.
        const from = mention.index! + mention[0].length;
        const lineEnd = text.indexOf('\n', from);
        const nextMention = index + 1 < mentions.length ? mentions[index + 1].index! : Infinity;
        const to = Math.min(lineEnd < 0 ? text.length : lineEnd, nextMention);
        const own = helpByPath.get(resolved.path.join(' '))!;
        for (const option of new Set(optionsIn(text.slice(from, to)))) {
          expect(own, `${file}: \`hagi scrum ${resolved.path.join(' ')}\` ${option}`).toContain(option);
        }
      }
    }
  });

  it('has no delete command anywhere in the tree or in the docs', () => {
    const names = [...helpByPath.keys()].flatMap(key => key.split(' '));
    expect(names).not.toContain('delete');
    for (const [file, text] of scrumDocs) {
      expect(text, file).not.toMatch(/hagi scrum delete\b/);
    }
  });

  it('covers when to use Scrum, the standard agent moves, the item, proposal and Saga split, and trivial work', () => {
    for (const heading of [
      '## When to use Scrum',
      '## Items, proposals and Sagas',
      '## Do not create items for trivial work',
      '## Agent standard moves',
      '## Commands',
      '## No delete command',
    ]) {
      expect(reference, heading).toContain(`\n${heading}\n`);
    }

    const moves = section(reference, '## Agent standard moves');
    for (const step of ['scrum brief', 'item claim', 'set-status', '--outcome', '--note', 'item archive']) {
      expect(moves, step).toContain(step);
    }
    expect(reference).toMatch(/Do not create an item for a small change/);
    expect(reference).toMatch(/Saga/);
    expect(reference).toMatch(/proposal/);
  });

  it('tells the agent what to do on `unknown command`', () => {
    expect(reference).toContain('scrum brief');
    expect(reference).toContain('unknown command');
    expect(reference).toContain('npx @hagicode/cli@latest');
    expect(reference).toMatch(/npm install -g @hagicode\/cli@latest/);
  });

  it('links only to anchors that exist', () => {
    for (const [, target] of reference.matchAll(/\]\(cli-usage\.md#([\w-]+)\)/g)) {
      const anchors = cliUsage.split('\n').filter(line => line.startsWith('#')).map(line => slug(line.replace(/^#+\s*/, '')));
      expect(anchors, `cli-usage.md#${target}`).toContain(target);
    }
    for (const [, target] of reference.matchAll(/\]\(#([\w-]+)\)/g)) {
      const anchors = reference.split('\n').filter(line => line.startsWith('#')).map(line => slug(line.replace(/^#+\s*/, '')));
      expect(anchors, `#${target}`).toContain(target);
    }
  });
});

describe('scrum skill and README wiring', () => {
  it('mentions Scrum in the first six lines of SKILL.md, and its description has Scrum, Backlog and Sprint', () => {
    const head = skill.split('\n').slice(0, 6).join('\n');
    expect(head).toMatch(/scrum/i);

    const description = skill.match(/^description: (.*)$/m)?.[1] ?? '';
    for (const word of ['Scrum', 'Backlog', 'Sprint']) {
      expect(description, word).toContain(word);
    }
  });

  it('links the reference from SKILL.md (scope, command families, workflow list and references)', () => {
    expect(skill).toContain('references/scrum.md');
    expect(skill).toMatch(/- `scrum`/);
    expect(section(skill, '## Choose the workflow')).toContain('references/scrum.md');
    expect(section(skill, '## References')).toContain('references/scrum.md');
  });

  it('has a README section that names the command family and links the reference', () => {
    const scrumSection = section(readme, '## Scrum Commands');
    expect(readme).toContain('hagi scrum');
    expect(scrumSection).toContain('hagi scrum brief');
    expect(scrumSection).toContain('skills/hagi/references/scrum.md');
    expect(readme).toMatch(/\|-- scrum\s/);
  });
});
