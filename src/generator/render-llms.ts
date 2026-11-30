import { plainSpecUrl, renderPlainSpec } from './render-plain.ts';
import type { Model, NavGroup, ParsedSpec } from './types.ts';

const INTRO =
  'Each specification is available as a single Markdown file. Rules are marked with their code, requirement level (RFC 2119) and the version that introduced them.';

/** Spec names under a nav group: its own specs first, then its subgroups, recursively. */
function groupSpecs(g: NavGroup): string[] {
  return [...(g.specs ?? []), ...(g.groups ?? []).flatMap(groupSpecs)];
}

/** `llms.txt`: site title and description, then one section per top-level nav group. */
export function renderLlmsTxt(model: Model): string {
  const { site } = model.config;
  const base = site.url.replace(/\/+$/, '');
  const byName = new Map(model.specs.map((s) => [s.name, s]));
  const lines = [`# ${site.title}`, '', `> ${site.description}`, '', INTRO, ''];
  for (const group of model.config.nav) {
    const specs = groupSpecs(group)
      .map((n) => byName.get(n))
      .filter((s): s is ParsedSpec => s !== undefined);
    if (specs.length === 0) continue;
    lines.push(`## ${group.label}`, '');
    for (const s of specs) lines.push(`- [${s.meta.title ?? s.name}](${base}${plainSpecUrl(model, s.name)}): version ${s.meta.version}, ${s.meta.status}`);
    lines.push('');
  }
  lines.push('## Optional', '', `- [All specifications](${base}/llms-full.txt)`);
  return `${lines.join('\n')}\n`;
}

/** `llms-full.txt`: the plain Markdown of every spec, in config order, separated by a horizontal rule. */
export function renderLlmsFull(model: Model): string {
  const parts: string[] = [];
  for (const c of model.config.specs) {
    const spec = model.specs.find((s) => s.name === c.name);
    if (spec) parts.push(renderPlainSpec(spec, model, '/llms-full.txt').trimEnd());
  }
  return `${parts.join('\n\n---\n\n')}\n`;
}
