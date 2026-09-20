#!/usr/bin/env node
/**
 * check-eda-ddd-patterns.mjs
 * ---------------------------------------------------------------
 * AST-level linting for EDA/DDD architectural patterns.
 *
 * This script complements Biome (style) and dependency-cruiser
 * (import-level boundaries) by enforcing code-shape patterns
 * that those tools cannot express:
 *
 *   - Class in domain/aggregates/ MUST extend AggregateRoot
 *   - File in domain/aggregates/ MUST end with .aggregate.ts
 *   - Class in domain/aggregates/ MUST end with "Aggregate"
 *   - Class in domain/services/ MUST NOT have @Injectable() decorator
 *   - Class in application/use-cases/ MUST expose an execute() method
 *   - File in domain/ports/*-repository.port.ts MUST export a
 *     Symbol(...) DI token constant
 *   - Class in domain/events/*.event.ts MUST extend DomainEvent
 *   - Class in domain/value-objects/*.vo.ts MUST extend ValueObject
 *   - Repository impl MUST implement its corresponding <Name>RepositoryPort
 *   - Files in src/modules/<ctx>/controllers/ MUST end with .controller.ts
 *
 * Usage:
 *   node scripts/check-eda-ddd-patterns.mjs
 *   node scripts/check-eda-ddd-patterns.mjs --json
 *   node scripts/check-eda-ddd-patterns.mjs --verbose
 *   node scripts/check-eda-ddd-patterns.mjs --only <rule-id>
 *
 * Allowlist:
 *   scripts/check-eda-ddd-allowlist.txt
 *     <relative_path>|<rule_id>|<reason>|<expiry_date>
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.join(__dirname, '..');
const srcRoot = path.join(repoRoot, 'src');

// ---------------------------------------------------------------------------
// CLI options
// ---------------------------------------------------------------------------
const argv = process.argv.slice(2);
const flags = {
  json: argv.includes('--json'),
  verbose: argv.includes('--verbose'),
  only: (() => {
    const idx = argv.indexOf('--only');
    return idx >= 0 ? argv[idx + 1] : null;
  })(),
};

// ---------------------------------------------------------------------------
// Allowlist
// ---------------------------------------------------------------------------
const allowlistPath = path.join(__dirname, 'check-eda-ddd-allowlist.txt');
const allowlist = new Map(); // key: `${file}|${ruleId}` -> { reason, expiry }

if (fs.existsSync(allowlistPath)) {
  const lines = fs
    .readFileSync(allowlistPath, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
  for (const line of lines) {
    const [file, ruleId, reason, expiry] = line.split('|').map((s) => s.trim());
    if (file && ruleId) {
      allowlist.set(`${file}|${ruleId}`, {
        reason: reason || 'legacy-pending-refactor',
        expiry: expiry || '',
      });
    }
  }
}

function isAllowlisted(relFile, ruleId) {
  const entry = allowlist.get(`${relFile}|${ruleId}`);
  if (!entry) return false;
  if (!entry.expiry) return true;
  const expiry = Date.parse(entry.expiry);
  if (Number.isNaN(expiry)) return true;
  return Date.now() <= expiry;
}

// ---------------------------------------------------------------------------
// File walker
// ---------------------------------------------------------------------------
function walk(dir, files = []) {
  if (!fs.existsSync(dir)) return files;
  for (const name of fs.readdirSync(dir, { withFileTypes: true })) {
    if (name.name === 'node_modules' || name.name.startsWith('.')) continue;
    const full = path.join(dir, name.name);
    if (name.isDirectory()) walk(full, files);
    else if (name.isFile() && name.name.endsWith('.ts') && !name.name.endsWith('.d.ts')) {
      files.push(full);
    }
  }
  return files;
}

// ---------------------------------------------------------------------------
// Per-file escape hatch
// ---------------------------------------------------------------------------
function fileHasAllowMarker(source, ruleId) {
  const lines = source.split(/\r?\n/).slice(0, 20);
  const marker = `eda-ddd-allow: ${ruleId}`;
  return lines.some((l) => l.includes(marker));
}

// ---------------------------------------------------------------------------
// AST helpers
// ---------------------------------------------------------------------------
function parseFile(filePath) {
  const source = fs.readFileSync(filePath, 'utf8');
  const sourceFile = ts.createSourceFile(
    filePath,
    source,
    ts.ScriptTarget.Latest,
    /* setParentNodes */ true,
    ts.ScriptKind.TS,
  );
  return { source, sourceFile };
}

function iterateClasses(node) {
  const out = [];
  function visit(n) {
    if (ts.isClassDeclaration(n) && n.name) out.push(n);
    ts.forEachChild(n, visit);
  }
  visit(node);
  return out;
}

function getBaseClassName(classDecl) {
  if (!classDecl.heritageClauses) return null;
  for (const clause of classDecl.heritageClauses) {
    if (clause.token === ts.SyntaxKind.ExtendsKeyword) {
      const expr = clause.types[0]?.expression;
      if (expr && ts.isIdentifier(expr)) return expr.text;
      if (expr && ts.isPropertyAccessExpression(expr)) return expr.name.text;
    }
  }
  return null;
}

function classImplements(classDecl) {
  if (!classDecl.heritageClauses) return [];
  const result = [];
  for (const clause of classDecl.heritageClauses) {
    if (clause.token === ts.SyntaxKind.ImplementsKeyword) {
      for (const t of clause.types) {
        const expr = t.expression;
        if (ts.isIdentifier(expr)) result.push(expr.text);
        else if (ts.isPropertyAccessExpression(expr)) result.push(expr.name.text);
      }
    }
  }
  return result;
}

function hasDecorator(classDecl, decoratorName) {
  if (!classDecl.decorators) return false;
  return classDecl.decorators.some(
    (d) =>
      ts.isDecorator(d) &&
      ts.isCallExpression(d.expression) &&
      ts.isIdentifier(d.expression.expression) &&
      d.expression.expression.text === decoratorName,
  );
}

function hasMethod(classDecl, methodName) {
  if (!classDecl.members) return false;
  return classDecl.members.some(
    (m) =>
      (ts.isMethodDeclaration(m) || ts.isMethodSignature(m)) &&
      m.name &&
      ts.isIdentifier(m.name) &&
      m.name.text === methodName,
  );
}

function exportNamedSymbols(sourceFile) {
  const names = [];
  for (const stmt of sourceFile.statements) {
    if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name)) names.push(decl.name.text);
      }
    } else if (ts.isFunctionDeclaration(stmt) && stmt.name) {
      names.push(stmt.name.text);
    } else if (ts.isClassDeclaration(stmt) && stmt.name) {
      names.push(stmt.name.text);
    } else if (ts.isInterfaceDeclaration(stmt) && stmt.name) {
      names.push(stmt.name.text);
    } else if (ts.isTypeAliasDeclaration(stmt) && stmt.name) {
      names.push(stmt.name.text);
    }
  }
  return names;
}

function shouldSkip(ruleId, source, rel) {
  return fileHasAllowMarker(source, ruleId) || isAllowlisted(rel, ruleId);
}

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

/** Rule 1: class in domain/aggregates/*.ts MUST extend AggregateRoot */
function ruleAggregateMustExtendBase(file, { sourceFile, source }) {
  const violations = [];
  const rel = path.relative(repoRoot, file).replaceAll('\\', '/');
  if (shouldSkip('aggregate-must-extend-aggregateroot', source, rel)) return violations;
  for (const cls of iterateClasses(sourceFile)) {
    const base = getBaseClassName(cls);
    if (base !== 'AggregateRoot') {
      const { line } = sourceFile.getLineAndCharacterOfPosition(cls.getStart(sourceFile));
      violations.push({
        rule: 'aggregate-must-extend-aggregateroot',
        severity: 'error',
        line: line + 1,
        message: `Class '${cls.name.text}' MUST extend AggregateRoot (DDD AggregateRoot pattern).`,
        fix: `class ${cls.name.text} extends AggregateRoot { ... }`,
      });
    }
  }
  return violations;
}

/** Rule 2: filename in domain/aggregates/ MUST end with .aggregate.ts */
function ruleAggregateFileNaming(file, sourceFile) {
  const violations = [];
  const rel = path.relative(repoRoot, file).replaceAll('\\', '/');
  const dir = path.dirname(file);
  if (path.basename(dir) !== 'aggregates') return violations;
  if (isAllowlisted(rel, 'aggregate-file-naming')) return violations;
  const fileName = path.basename(file);
  if (fileName.endsWith('.spec.ts')) return violations;
  if (!fileName.endsWith('.aggregate.ts')) {
    violations.push({
      rule: 'aggregate-file-naming',
      severity: 'error',
      line: 1,
      message: `File '${rel}' in domain/aggregates/ MUST end with '.aggregate.ts'.`,
      fix: `Rename file to ${fileName.replace(/\.ts$/, '.aggregate.ts')}`,
    });
  }
  return violations;
}

/** Rule 3: class name in domain/aggregates/ MUST end with 'Aggregate' */
function ruleAggregateClassNaming(file, { sourceFile, source }) {
  const violations = [];
  const rel = path.relative(repoRoot, file).replaceAll('\\', '/');
  if (shouldSkip('aggregate-class-naming', source, rel)) return violations;
  for (const cls of iterateClasses(sourceFile)) {
    const name = cls.name.text;
    if (!name.endsWith('Aggregate')) {
      const { line } = sourceFile.getLineAndCharacterOfPosition(cls.getStart(sourceFile));
      violations.push({
        rule: 'aggregate-class-naming',
        severity: 'warn',
        line: line + 1,
        message: `Class '${name}' in domain/aggregates/ SHOULD end with 'Aggregate'.`,
        fix: `Rename to ${name}Aggregate`,
      });
    }
  }
  return violations;
}

/** Rule 4: domain/services/*.ts MUST NOT have @Injectable() decorator */
function ruleNoInjectableInDomainServices(file, { sourceFile, source }) {
  const violations = [];
  const rel = path.relative(repoRoot, file).replaceAll('\\', '/');
  if (shouldSkip('no-injectable-in-domain-services', source, rel)) return violations;
  const segments = rel.split('/');
  if (
    segments.length < 5 ||
    segments[0] !== 'src' ||
    segments[1] !== 'modules' ||
    segments[3] !== 'domain' ||
    segments[4] !== 'services'
  ) {
    return violations;
  }
  for (const cls of iterateClasses(sourceFile)) {
    if (hasDecorator(cls, 'Injectable')) {
      const { line } = sourceFile.getLineAndCharacterOfPosition(cls.getStart(sourceFile));
      violations.push({
        rule: 'no-injectable-in-domain-services',
        severity: 'error',
        line: line + 1,
        message: `Class '${cls.name.text}' has @Injectable() decorator in domain/services/.`,
        fix: `Move class to src/modules/${segments[2]}/application/services/ (it's an application service, not a pure domain service).`,
      });
    }
  }
  return violations;
}

/** Rule 5a: application/use-cases/*.use-case.ts MUST have a class */
function ruleUseCaseMustHaveClass(file, { sourceFile, source }) {
  const violations = [];
  const rel = path.relative(repoRoot, file).replaceAll('\\', '/');
  const fileName = path.basename(file);
  if (!fileName.endsWith('.use-case.ts')) return violations;
  if (shouldSkip('use-case-must-have-class', source, rel)) return violations;
  const classes = iterateClasses(sourceFile);
  if (classes.length === 0) {
    violations.push({
      rule: 'use-case-must-have-class',
      severity: 'error',
      line: 1,
      message: `File '${rel}' does not export a class. Use-cases must be classes.`,
      fix: `Define a class that encapsulates the use case logic.`,
    });
  }
  return violations;
}

/** Rule 5b: use-case class MUST have execute() method
 *  Applies only to classes named *UseCase (data classes like *Command
 *  are excluded — they implement ICommandHandler via separate *UseCase class).
 */
function ruleUseCaseMustHaveExecute(file, { sourceFile, source }) {
  const violations = [];
  const rel = path.relative(repoRoot, file).replaceAll('\\', '/');
  const fileName = path.basename(file);
  if (!fileName.endsWith('.use-case.ts')) return violations;
  if (shouldSkip('use-case-must-have-execute', source, rel)) return violations;
  for (const cls of iterateClasses(sourceFile)) {
    if (!cls.name.text.endsWith('UseCase')) continue;
    if (!hasMethod(cls, 'execute')) {
      const { line } = sourceFile.getLineAndCharacterOfPosition(cls.getStart(sourceFile));
      violations.push({
        rule: 'use-case-must-have-execute',
        severity: 'error',
        line: line + 1,
        message: `Class '${cls.name.text}' in use-case file MUST have an 'execute()' method.`,
        fix: `Add public async execute(input: Input): Promise<Output> { ... }`,
      });
    }
  }
  return violations;
}

/** Rule 6: domain/ports/*-repository.port.ts SHOULD export a Symbol(...) constant
 *  (or colocated injection-tokens.ts MUST export the matching token).
 *
 *  Many modules co-locate DI tokens in `injection-tokens.ts` next to ports.
 *  We treat this as warn (not error) so legacy modules don't immediately fail.
 */
function rulePortMustExportSymbol(file, { sourceFile, source }, ctx) {
  const violations = [];
  const rel = path.relative(repoRoot, file).replaceAll('\\', '/');
  const fileName = path.basename(file);
  if (!fileName.endsWith('-repository.port.ts')) return violations;
  if (shouldSkip('port-must-export-symbol', source, rel)) return violations;
  const names = exportNamedSymbols(sourceFile);
  if (names.some((n) => n.endsWith('_REPOSITORY'))) return violations;

  // Token may live in a sibling injection-tokens.ts file.
  const dir = path.dirname(file);
  const tokenFile = path.join(dir, 'injection-tokens.ts');
  if (fs.existsSync(tokenFile)) {
    try {
      const tokenSf = ts.createSourceFile(
        tokenFile,
        fs.readFileSync(tokenFile, 'utf8'),
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TS,
      );
      const tokenNames = exportNamedSymbols(tokenSf);
      if (tokenNames.some((n) => n.endsWith('_REPOSITORY'))) return violations;
    } catch {
      // fall through to violation
    }
  }

  violations.push({
    rule: 'port-must-export-symbol',
    severity: 'warn',
    line: 1,
    message: `Repository port '${rel}' (or a sibling injection-tokens.ts) SHOULD export a DI token constant ending in '_REPOSITORY'.`,
    fix: `Add to injection-tokens.ts: export const <NAME>_REPOSITORY = Symbol('<NAME>_REPOSITORY');`,
  });
  return violations;
}

/** Rule 7: domain/events/*.event.ts MUST extend DomainEvent */
function ruleDomainEventMustExtendBase(file, { sourceFile, source }) {
  const violations = [];
  const rel = path.relative(repoRoot, file).replaceAll('\\', '/');
  const segments = rel.split('/');
  if (
    segments.length < 6 ||
    segments[0] !== 'src' ||
    segments[1] !== 'modules' ||
    segments[3] !== 'domain' ||
    segments[4] !== 'events'
  ) {
    return violations;
  }
  if (shouldSkip('domain-event-must-extend-base', source, rel)) return violations;
  for (const cls of iterateClasses(sourceFile)) {
    const base = getBaseClassName(cls);
    if (base !== 'DomainEvent') {
      const { line } = sourceFile.getLineAndCharacterOfPosition(cls.getStart(sourceFile));
      violations.push({
        rule: 'domain-event-must-extend-base',
        severity: 'error',
        line: line + 1,
        message: `Domain event '${cls.name.text}' MUST extend DomainEvent.`,
        fix: `class ${cls.name.text} extends DomainEvent { ... }`,
      });
    }
  }
  return violations;
}

/** Rule 8: value-objects/*.vo.ts MUST extend ValueObject */
function ruleValueObjectMustExtendBase(file, { sourceFile, source }) {
  const violations = [];
  const rel = path.relative(repoRoot, file).replaceAll('\\', '/');
  const segments = rel.split('/');
  if (
    segments.length < 6 ||
    segments[0] !== 'src' ||
    segments[1] !== 'modules' ||
    segments[3] !== 'domain' ||
    segments[4] !== 'value-objects'
  ) {
    return violations;
  }
  if (shouldSkip('value-object-must-extend-base', source, rel)) return violations;
  for (const cls of iterateClasses(sourceFile)) {
    const base = getBaseClassName(cls);
    if (base !== 'ValueObject') {
      const { line } = sourceFile.getLineAndCharacterOfPosition(cls.getStart(sourceFile));
      violations.push({
        rule: 'value-object-must-extend-base',
        severity: 'error',
        line: line + 1,
        message: `Value object '${cls.name.text}' SHOULD extend ValueObject<TProps>.`,
        fix: `class ${cls.name.text} extends ValueObject<Props> { ... }`,
      });
    }
  }
  return violations;
}

/** Rule 9: *.repository.impl.ts MUST implement its corresponding <Name>RepositoryPort */
function ruleRepoImplMustImplementPort(file, { sourceFile, source }) {
  const violations = [];
  const rel = path.relative(repoRoot, file).replaceAll('\\', '/');
  const fileName = path.basename(file);
  const match = fileName.match(/^(.+)\.repository\.impl\.ts$/);
  if (!match) return violations;
  if (shouldSkip('repo-impl-must-implement-port', source, rel)) return violations;
  // Convert kebab-case filename to PascalCase port name (e.g. wallet-ledger → WalletLedger).
  const pascalFromKebab = match[1]
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join('');
  // Build candidate port names. Allow shorter variants by dropping prefix
  // segments (e.g. admin-wallet-adjustment may implement
  // AdminAdjustmentRepositoryPort when the "wallet" segment is dropped).
  const candidatePorts = new Set();
  const kebabParts = match[1].split('-');
  // Continuous prefixes from start
  for (let start = 0; start < kebabParts.length; start += 1) {
    const variant = kebabParts
      .slice(start)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
      .join('');
    candidatePorts.add(`${variant}RepositoryPort`);
  }
  // Drop individual middle segments (e.g. admin-wallet-adjustment → admin-adjustment)
  for (let skip = 1; skip < kebabParts.length - 1; skip += 1) {
    const variant = kebabParts
      .filter((_, idx) => idx !== skip)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
      .join('');
    candidatePorts.add(`${variant}RepositoryPort`);
  }
  // Also try matching the class name's "RepositoryImpl" suffix directly
  // (the file may use one naming convention while the class uses another).
  for (const cls of iterateClasses(sourceFile)) {
    if (cls.name?.text && /RepositoryImpl$/.test(cls.name.text)) {
      const fromClassName = cls.name.text.replace(/RepositoryImpl$/, 'RepositoryPort');
      candidatePorts.add(fromClassName);
    }
  }
  let found = false;
  let matchedPort = '';
  for (const cls of iterateClasses(sourceFile)) {
    const impls = classImplements(cls);
    for (const impl of impls) {
      if (candidatePorts.has(impl)) {
        found = true;
        matchedPort = impl;
        break;
      }
    }
    if (found) break;
  }
  if (!found) {
    violations.push({
      rule: 'repo-impl-must-implement-port',
      severity: 'warn',
      line: 1,
      message: `Repository impl '${rel}' does not 'implements ${pascalFromKebab}RepositoryPort'.`,
      fix: `class ${path.basename(fileName, '.impl.ts')} implements ${pascalFromKebab}RepositoryPort { ... }`,
    });
  }
  return violations;
}

/** Rule 10: files in src/modules/<ctx>/controllers/ MUST end with .controller.ts */
function ruleControllerFileNaming(file) {
  const violations = [];
  const rel = path.relative(repoRoot, file).replaceAll('\\', '/');
  const segments = rel.split('/');
  if (
    segments.length < 5 ||
    segments[0] !== 'src' ||
    segments[1] !== 'modules' ||
    segments[3] !== 'controllers'
  ) {
    return violations;
  }
  if (isAllowlisted(rel, 'controller-file-naming')) return violations;
  const fileName = path.basename(file);
  if (!fileName.endsWith('.controller.ts')) {
    violations.push({
      rule: 'controller-file-naming',
      severity: 'warn',
      line: 1,
      message: `File '${rel}' in controllers/ SHOULD end with '.controller.ts'.`,
      fix: `Rename file to ${fileName.replace(/\.ts$/, '.controller.ts')}`,
    });
  }
  return violations;
}

// ---------------------------------------------------------------------------
// Rule registry
// ---------------------------------------------------------------------------
const ALL_RULES = [
  { id: 'aggregate-must-extend-aggregateroot', fn: ruleAggregateMustExtendBase, applies: (f) => f.includes('/domain/aggregates/') && !f.endsWith('.spec.ts') },
  { id: 'aggregate-file-naming', fn: ruleAggregateFileNaming, applies: (f) => f.includes('/domain/aggregates/') },
  { id: 'aggregate-class-naming', fn: ruleAggregateClassNaming, applies: (f) => f.includes('/domain/aggregates/') && !f.endsWith('.spec.ts') },
  { id: 'no-injectable-in-domain-services', fn: ruleNoInjectableInDomainServices, applies: (f) => f.includes('/domain/services/') && !f.endsWith('.spec.ts') },
  { id: 'use-case-must-have-class', fn: ruleUseCaseMustHaveClass, applies: (f) => f.includes('/application/use-cases/') && !f.endsWith('.spec.ts') },
  { id: 'use-case-must-have-execute', fn: ruleUseCaseMustHaveExecute, applies: (f) => f.includes('/application/use-cases/') && !f.endsWith('.spec.ts') },
  { id: 'port-must-export-symbol', fn: rulePortMustExportSymbol, applies: (f) => f.includes('/domain/ports/') && !f.endsWith('.spec.ts') },
  { id: 'domain-event-must-extend-base', fn: ruleDomainEventMustExtendBase, applies: (f) => f.includes('/domain/events/') && !f.endsWith('.spec.ts') },
  { id: 'value-object-must-extend-base', fn: ruleValueObjectMustExtendBase, applies: (f) => f.includes('/domain/value-objects/') && !f.endsWith('.spec.ts') },
  { id: 'repo-impl-must-implement-port', fn: ruleRepoImplMustImplementPort, applies: (f) => f.includes('.repository.impl.ts') && !f.endsWith('.spec.ts') },
  { id: 'controller-file-naming', fn: ruleControllerFileNaming, applies: (f) => f.includes('/controllers/') },
];

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------
function toForwardSlash(p) {
  return p.replaceAll('\\', '/');
}

const startedAt = Date.now();
const allFiles = walk(srcRoot);
const violations = [];
let filesScanned = 0;
let parseErrors = 0;

for (const file of allFiles) {
  filesScanned++;
  let ctx;
  try {
    ctx = parseFile(file);
  } catch (err) {
    parseErrors++;
    if (flags.verbose) {
      console.error(`[parse-error] ${path.relative(repoRoot, file)}: ${err.message}`);
    }
    continue;
  }
  // Normalize to forward-slash so rule.applies() can use '/foo/' style includes on Windows.
  const fileForMatching = toForwardSlash(file);
  for (const rule of ALL_RULES) {
    if (flags.only && flags.only !== rule.id) continue;
    if (!rule.applies(fileForMatching)) continue;
    try {
      const found = rule.fn(file, ctx);
      for (const v of found) {
        violations.push({
          file: toForwardSlash(path.relative(repoRoot, file)),
          ...v,
        });
      }
    } catch (err) {
      if (flags.verbose) {
        console.error(`[rule-error] ${rule.id} on ${file}: ${err.message}`);
      }
    }
  }
}

const duration = (Date.now() - startedAt) / 1000;
const errors = violations.filter((v) => v.severity === 'error');
const warnings = violations.filter((v) => v.severity === 'warn');

// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------
if (flags.json) {
  process.stdout.write(
    JSON.stringify(
      {
        summary: {
          errors: errors.length,
          warnings: warnings.length,
          filesScanned,
          parseErrors,
          durationSeconds: duration,
        },
        violations,
      },
      null,
      2,
    ) + '\n',
  );
} else {
  if (violations.length === 0) {
    console.log('[OK] EDA/DDD pattern check passed');
    console.log(`     ${filesScanned} files scanned in ${duration}s`);
  } else {
    const byFile = new Map();
    for (const v of violations) {
      if (!byFile.has(v.file)) byFile.set(v.file, []);
      byFile.get(v.file).push(v);
    }
    for (const [file, vs] of byFile.entries()) {
      console.log(`\n${file}`);
      for (const v of vs) {
        const tag = v.severity === 'error' ? '[ERROR]' : '[WARN] ';
        console.log(`  ${tag} line ${v.line}: ${v.rule}`);
        console.log(`    ${v.message}`);
        if (v.fix) console.log(`    Fix: ${v.fix}`);
      }
    }
    console.log(
      `\nSummary: ${errors.length} errors, ${warnings.length} warnings, ${filesScanned} files scanned in ${duration}s${parseErrors ? `, ${parseErrors} parse errors` : ''}`,
    );
  }
}

process.exit(errors.length > 0 ? 1 : 0);
