import GithubSlugger from 'github-slugger';

/** `03-general-rules.md` -> `general-rules`. */
export function sectionSlug(fileName: string): string {
  return fileName.replace(/\.md$/, '').replace(/^\d+-/, '');
}

/** Heading anchor generator. Create one per page: repeated texts get `-1`, `-2` suffixes. */
export function createSlugger(): (text: string) => string {
  const slugger = new GithubSlugger();
  return (text) => slugger.slug(text);
}
