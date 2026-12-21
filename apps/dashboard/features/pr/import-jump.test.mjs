// Tests of the Cmd+click import jump of the diff view (import-jump.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importTarget, joinPath } from './import-jump.js';

const FROM = 'src/shared/dto/ai-corrective-action-proposal.dto.ts';
const TEXT = [
  "import { ApiPropertyOptional } from '@nestjs/swagger';",
  "import { CorrectiveActionStrength } from '../enums/corrective-action-strength.enum.js';",
  "import { AiActionProposalDto as Base } from './ai-action-proposal.dto.js';",
  "import * as helpers from './helpers';",
  'export class X extends Base { s?: CorrectiveActionStrength; h = helpers; local = 1; }',
].join('\n');
const PATHS = [
  'src/shared/enums/corrective-action-strength.enum.ts',
  'src/shared/dto/ai-action-proposal.dto.ts',
  'src/shared/dto/helpers/index.ts',
];
const at = (needle, n = 0) => {
  let i = -1;
  for (let k = 0; k <= n; k++) i = TEXT.indexOf(needle, i + 1);
  return i + 2;
};

test('a click on the import path opens the .ts file of a .js import', () => {
  assert.equal(importTarget(TEXT, at('../enums/'), FROM, PATHS), 'src/shared/enums/corrective-action-strength.enum.ts');
});

test('a click on an imported name opens its file, also at a later use', () => {
  assert.equal(importTarget(TEXT, at('CorrectiveActionStrength'), FROM, PATHS), PATHS[0]);
  assert.equal(importTarget(TEXT, at('CorrectiveActionStrength', 1), FROM, PATHS), PATHS[0]);
});

test('a renamed import and a namespace import find their files', () => {
  assert.equal(importTarget(TEXT, at('Base', 1), FROM, PATHS), 'src/shared/dto/ai-action-proposal.dto.ts');
  assert.equal(importTarget(TEXT, at('helpers;'), FROM, PATHS), 'src/shared/dto/helpers/index.ts');
});

test('a package import, a local name and a file outside the list give null', () => {
  assert.equal(importTarget(TEXT, at('@nestjs'), FROM, PATHS), null);
  assert.equal(importTarget(TEXT, at('local'), FROM, PATHS), null);
  assert.equal(importTarget(TEXT, at('../enums/'), FROM, []), null);
});

test('joinPath removes dot parts and refuses a path above the root', () => {
  assert.equal(joinPath('a/b', '../c/./d'), 'a/c/d');
  assert.equal(joinPath('a', '../../x'), null);
});
