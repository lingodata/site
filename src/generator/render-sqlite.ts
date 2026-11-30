import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import semver from 'semver';
import { sitePageUrl, specUrlPath } from './hrefs.ts';
import { plainSpecUrl } from './render-plain.ts';
import { ruleSince } from './parse.ts';
import type { GeneratedFile, Model, ReferenceRow } from './types.ts';

const SCHEMA = `
create table specs (
  name text primary key, title text, version text, status text, license text, family text,
  base_range text, mcp text, repo text, path text, ref text, sha text, source_mode text, dirty integer, position integer,
  url text, markdown text
);
create table spec_dependencies (
  spec text not null, depends_on text not null,
  kind text not null check (kind in ('base', 'extension')),
  range text, satisfied integer
);
create table sections (
  spec text not null, number text not null, title text, slug text, file text, reviewed text, position integer, url text,
  primary key (spec, number)
);
create table headings (spec text not null, section text not null, number text, title text, anchor text, depth integer);
create table rules (
  spec text not null, code text not null, requirement text, text text, since text, section text, heading text,
  position integer, extra text, file text, line integer, url text,
  primary key (spec, code)
);
create table codes (
  spec text not null, code text not null, section text, heading text, position integer, file text, line integer, url text,
  primary key (spec, code)
);
create table refs (
  id integer primary key autoincrement, from_spec text, from_section text, from_rule text, kind text, raw text,
  to_spec text, to_code text, to_section text, to_url text
);
create table build (key text primary key, value text);
create index rules_spec_section on rules (spec, section);
create index refs_to on refs (to_spec, to_code);
`;

let generatorId: string | undefined;

function generator(): string {
  if (generatorId === undefined) {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version?: string };
    generatorId = `lingodata-site ${pkg.version ?? 'unknown'}`;
  }
  return generatorId;
}

/** Builds the SQLite database of the specs and returns its bytes. `generatedAt` defaults to now (ISO 8601). */
export async function buildSqlite(model: Model, references: ReferenceRow[], generatedAt: string = new Date().toISOString()): Promise<Uint8Array> {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  try {
    db.run(SCHEMA);
    db.run('begin');
    const insert = (sql: string, rows: Iterable<(string | number | null)[]>): void => {
      const stmt = db.prepare(sql);
      try {
        for (const row of rows) stmt.run(row);
      } finally {
        stmt.free();
      }
    };
    const byName = new Map(model.specs.map((s) => [s.name, s]));

    insert(
      'insert into specs values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      model.specs.map((s, i) => [
        s.name, s.meta.title ?? null, s.meta.version ?? null, s.meta.status ?? null, s.meta.license ?? null, s.meta.family ?? null,
        s.meta.base ?? null, s.meta.mcp ?? null, s.source.repo, s.source.path, s.source.ref, s.source.sha, s.source.mode,
        s.source.dirty ? 1 : 0, i, `${specUrlPath(model.config, s.name)}/`, plainSpecUrl(model, s.name),
      ]),
    );

    const satisfied = (target: string, range: string): number | null => {
      const version = byName.get(target)?.meta.version;
      if (typeof version !== 'string' || semver.valid(version) === null || semver.validRange(range) === null) return null;
      return semver.satisfies(version, range) ? 1 : 0;
    };
    const deps: (string | number | null)[][] = [];
    for (const s of model.specs) {
      if (typeof s.meta.base === 'string') deps.push([s.name, model.config.baseSpec, 'base', s.meta.base, satisfied(model.config.baseSpec, s.meta.base)]);
      for (const [name, range] of Object.entries(s.meta.extensions ?? {})) {
        deps.push([s.name, name, 'extension', String(range), satisfied(name, String(range))]);
      }
    }
    insert('insert into spec_dependencies values (?,?,?,?,?)', deps);

    const sections: (string | number | null)[][] = [];
    const headings: (string | number | null)[][] = [];
    const rules: (string | number | null)[][] = [];
    const codes: (string | number | null)[][] = [];
    for (const s of model.specs) {
      let position = 0;
      const prefix = s.source.path.replace(/\/+$/, '');
      for (const sec of s.sections) {
        // Repo-relative path, as in the page footer; never the absolute local path.
        const file = [prefix, 'sections', sec.fileName].filter((p) => p !== '').join('/');
        const url = sitePageUrl(model.config, { spec: s.name, page: sec.slug });
        sections.push([s.name, sec.number, sec.title, sec.slug, file, sec.reviewed === undefined ? null : String(sec.reviewed), sec.position, url]);
        for (const h of sec.headings) headings.push([s.name, sec.number, h.number, h.text, h.slug, h.depth]);
        for (const r of sec.rules) {
          rules.push([
            s.name, r.code, r.requirement, r.text, ruleSince(r) ?? null, r.section, r.heading ?? null, position++, JSON.stringify(r.extra ?? {}),
            file, r.line, sitePageUrl(model.config, { spec: s.name, page: sec.slug, anchor: r.code }),
          ]);
        }
        for (const c of sec.codes) {
          codes.push([s.name, c.code, c.section, c.heading ?? null, codes.length, file, c.line, sitePageUrl(model.config, { spec: s.name, page: sec.slug, anchor: c.code })]);
        }
      }
    }
    insert('insert into sections values (?,?,?,?,?,?,?,?)', sections);
    insert('insert into headings values (?,?,?,?,?,?)', headings);
    insert('insert into rules values (?,?,?,?,?,?,?,?,?,?,?,?)', rules);
    insert('insert into codes values (?,?,?,?,?,?,?,?)', codes);

    insert(
      'insert into refs (from_spec, from_section, from_rule, kind, raw, to_spec, to_code, to_section, to_url) values (?,?,?,?,?,?,?,?,?)',
      references.map((r) => [r.fromSpec, r.fromSection, r.fromRule ?? null, r.kind, r.raw, r.toSpec, r.toCode ?? null, r.toSection ?? null, r.toUrl]),
    );
    insert('insert into build values (?,?)', [
      ['generated_at', generatedAt],
      ['generator', generator()],
    ]);
    db.run('commit');
    return db.export();
  } finally {
    db.close();
  }
}

export async function renderSqliteOutput(model: Model, references: ReferenceRow[], generatedAt?: string): Promise<GeneratedFile> {
  return { path: 'public/lingodata.sqlite', content: await buildSqlite(model, references, generatedAt) };
}
