import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkDirective from 'remark-directive';
import type { Root } from 'mdast';

const processor = unified().use(remarkParse).use(remarkGfm).use(remarkDirective);

/** Parses Markdown (GFM + `:::` directives) into an mdast tree. Positions are relative to `src`. */
export function parseMarkdown(src: string): Root {
  return processor.parse(src) as Root;
}

interface TextLike {
  value?: unknown;
  alt?: unknown;
  children?: unknown[];
}

/** Plain text of a node: text, inline code and image alt, concatenated (same idea as mdast-util-to-string). */
export function toPlainText(node: TextLike): string {
  if (typeof node.value === 'string') return node.value;
  if (node.children) return node.children.map((c) => toPlainText(c as TextLike)).join('');
  if (typeof node.alt === 'string') return node.alt;
  return '';
}
