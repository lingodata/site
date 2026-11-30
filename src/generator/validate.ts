import { join } from 'node:path';
import { parse } from 'yaml';
import semver from 'semver';
import type { Diagnostics } from './diagnostics.ts';
import type { CodeDef, Config, ParsedSpec, Rule, RuleRef, Section } from './types.ts';

const REQUIREMENTS = ['MUST', 'MUST NOT', 'SHOULD', 'SHOULD NOT', 'MAY'];
const CODE_PATTERN = /^[A-Z][A-Z0-9_]*$/;
const FRONTMATTER_BLOCK = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---/;

function isMissing(v: unknown): boolean {
  return v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
}

function show(v: unknown): string {
  return typeof v === 'string' ? JSON.stringify(v) : String(v);
}

/**
 * Validates parsed specs. Parse-level problems (YAML syntax, missing section/title)
 * are reported by the parser and are not repeated here.
 */
export function validateSpecs(specs: ParsedSpec[], config: Config, d: Diagnostics): void {
  const configured = new Set(config.specs.map((s) => s.name));
  const byName = new Map(specs.map((s) => [s.name, s]));

  // Rule codes per spec, for rule-ref resolution (first definition wins).
  const codesBySpec = new Map<string, Set<string>>();
  for (const spec of specs) {
    const codes = new Set<string>();
    for (const section of spec.sections) {
      for (const rule of section.rules) if (typeof rule.code === 'string' && rule.code !== '') codes.add(rule.code);
    }
    codesBySpec.set(spec.name, codes);
  }

  for (const spec of specs) {
    validateMeta(spec, config, configured, byName, d);
    const seen = new Map<string, Rule>();
    for (const section of spec.sections) {
      validateSectionHeader(section, spec, d);
      for (const rule of section.rules) validateRule(rule, seen, d);
      for (const ref of section.ruleRefs) validateRuleRef(ref, spec, configured, codesBySpec, d);
    }
    validateCodeDefs(spec, seen, d);
  }
}

/** Error and Warning codes: one definition per spec, and never the code of a rule of the spec (same anchor). */
function validateCodeDefs(spec: ParsedSpec, rules: Map<string, Rule>, d: Diagnostics): void {
  const seen = new Map<string, CodeDef>();
  for (const c of spec.sections.flatMap((s) => s.codes)) {
    const base = { file: c.file, line: c.line, code: c.code };
    const first = seen.get(c.code);
    if (first) d.error({ ...base, message: `duplicate error/Warning code definition, first defined at ${first.file}:${first.line}` });
    else seen.set(c.code, c);
    const rule = rules.get(c.code);
    if (rule) d.error({ ...base, message: `error/Warning code ${c.code} is also a rule code of spec ${spec.name} (${rule.file}:${rule.line}); both would use the anchor #${c.code}` });
  }
}

function validateMeta(
  spec: ParsedSpec,
  config: Config,
  configured: Set<string>,
  byName: Map<string, ParsedSpec>,
  d: Diagnostics,
): void {
  const file = join(spec.dir, 'spec.yaml');
  const { meta } = spec;

  for (const key of ['name', 'title', 'version', 'status', 'license', 'family'] as const) {
    if (typeof meta[key] === 'string' && meta[key].trim() !== '') continue;
    const raw = meta.raw[key];
    d.error({
      file,
      message: isMissing(raw) ? `spec.yaml is missing "${key}"` : `spec.yaml "${key}" must be a string (got ${show(raw)})`,
    });
  }

  if (typeof meta.name === 'string' && meta.name !== '' && meta.name !== spec.name) {
    d.error({ file, message: `spec.yaml name "${meta.name}" differs from the configured spec name "${spec.name}"` });
  }

  const versionOk = typeof meta.version === 'string' && semver.valid(meta.version) !== null;
  if (typeof meta.version === 'string' && meta.version.trim() !== '' && !versionOk) {
    d.error({ file, message: `spec.yaml "version" must be a SemVer version (got ${show(meta.version)})` });
  }

  // base: a range checked against the spec that plays the Base role.
  if (!isMissing(meta.raw.base)) {
    if (typeof meta.base !== 'string') {
      d.error({ file, message: `spec.yaml "base" must be a SemVer range string (got ${show(meta.raw.base)})` });
    } else if (semver.validRange(meta.base) === null) {
      d.error({ file, message: `spec.yaml "base" must be a valid SemVer range (got ${show(meta.base)})` });
    } else {
      const base = byName.get(config.baseSpec);
      const baseVersion = base?.meta.version;
      if (base && base !== spec && typeof baseVersion === 'string' && semver.valid(baseVersion) !== null) {
        if (!semver.satisfies(baseVersion, meta.base)) {
          d.warn({
            file,
            message: `base range ${show(meta.base)} is not satisfied by "${config.baseSpec}" version ${baseVersion}`,
          });
        }
      }
    }
  }

  // extensions: name -> range, checked against the configured spec of that name.
  const rawExt = meta.raw.extensions;
  if (rawExt !== undefined && rawExt !== null) {
    if (meta.extensions === undefined) {
      d.error({ file, message: 'spec.yaml "extensions" must be a mapping of spec name to SemVer range string' });
    } else {
      for (const [name, range] of Object.entries(meta.extensions)) {
        if (semver.validRange(range) === null) {
          d.error({ file, message: `spec.yaml extension "${name}" must be a valid SemVer range (got ${show(range)})` });
          continue;
        }
        if (!configured.has(name)) {
          d.warn({ file, message: `extension "${name}" is not a configured spec` });
          continue;
        }
        const target = byName.get(name);
        const version = target?.meta.version;
        if (typeof version === 'string' && semver.valid(version) !== null && !semver.satisfies(version, range)) {
          d.warn({
            file,
            message: `extension "${name}" range ${show(range)} is not satisfied by version ${version}`,
          });
        }
      }
    }
  }
}

function validateSectionHeader(section: Section, spec: ParsedSpec, d: Diagnostics): void {
  const { file } = section;
  const block = FRONTMATTER_BLOCK.exec(section.body.slice(0, section.frontmatterEnd));
  if (block) {
    let fm: unknown;
    try {
      fm = parse(block[1] ?? '');
    } catch {
      fm = undefined; // syntax errors were reported by the parser
    }
    if (typeof fm === 'object' && fm !== null && !Array.isArray(fm)) {
      const declared = (fm as Record<string, unknown>).spec;
      if (declared !== spec.name) {
        const lines = (block[1] ?? '').split('\n');
        const idx = lines.findIndex((l) => /^spec\s*:/.test(l));
        d.error({
          file,
          line: idx === -1 ? 1 : idx + 2,
          message:
            declared === undefined
              ? `frontmatter is missing "spec" (expected "${spec.name}")`
              : `frontmatter spec ${show(declared)} must equal the spec name "${spec.name}"`,
        });
      }
    }
  }

  const h1 = section.headings.find((h) => h.depth === 1);
  if (h1 && h1.number !== '' && h1.number !== section.number) {
    d.warn({
      file,
      line: h1.line,
      message: `heading number "${h1.number}" differs from frontmatter section "${section.number}"`,
    });
  }
}

function validateRule(rule: Rule, seen: Map<string, Rule>, d: Diagnostics): void {
  const { file, line } = rule;
  const raw = rule as unknown as Record<string, unknown>;
  const code = typeof rule.code === 'string' && rule.code.trim() !== '' ? rule.code : undefined;
  const base = code === undefined ? { file, line } : { file, line, code };

  for (const field of ['code', 'requirement', 'text'] as const) {
    const v = raw[field];
    if (isMissing(v)) d.error({ ...base, message: `rule is missing "${field}"` });
    else if (typeof v !== 'string') d.error({ ...base, message: `rule "${field}" must be a string (got ${show(v)})` });
  }

  if (typeof rule.requirement === 'string' && rule.requirement.trim() !== '' && !REQUIREMENTS.includes(rule.requirement)) {
    d.error({
      ...base,
      message: `rule requirement ${show(rule.requirement)} must be one of ${REQUIREMENTS.join(', ')}`,
    });
  }

  // `since` is optional; when present it must be a SemVer string.
  if (!isMissing(raw.since) && typeof raw.since !== 'string') {
    d.error({ ...base, message: `rule "since" must be a string (got ${show(raw.since)})` });
  } else if (typeof rule.since === 'string' && rule.since.trim() !== '' && semver.valid(rule.since) === null) {
    d.error({ ...base, message: `rule "since" must be a SemVer version (got ${show(rule.since)})` });
  }

  if (code !== undefined) {
    if (!CODE_PATTERN.test(code)) {
      d.error({ ...base, message: `rule code ${show(code)} must be an uppercase identifier (A-Z, 0-9, _)` });
    }
    const first = seen.get(code);
    if (first) {
      d.error({ ...base, message: `duplicate rule code, first defined at ${first.file}:${first.line}` });
    } else {
      seen.set(code, rule);
    }
  }
}

function validateRuleRef(
  ref: RuleRef,
  spec: ParsedSpec,
  configured: Set<string>,
  codesBySpec: Map<string, Set<string>>,
  d: Diagnostics,
): void {
  const { file, line } = ref;
  if (isMissing(ref.code) || typeof ref.code !== 'string') {
    d.error({ file, line, message: 'rule-ref is missing "code"' });
    return;
  }
  const code = ref.code;
  let target = spec.name;
  if (ref.spec !== undefined) {
    if (typeof ref.spec !== 'string' || !configured.has(ref.spec)) {
      d.error({ file, line, code, message: `rule-ref targets unknown spec ${show(ref.spec)}` });
      return;
    }
    target = ref.spec;
  }
  const codes = codesBySpec.get(target);
  if (codes && !codes.has(code)) {
    d.error({ file, line, code, message: `rule-ref targets unknown rule "${code}" in spec "${target}"` });
  }
}
