// Document chunking for the gardening knowledge base.
//
// Knowledge files are Markdown with optional front matter:
//
//   ---
//   title: Snake Plant care
//   topic: plant-care
//   plants: snake plant, sansevieria
//   ---
//   ## Watering
//   ...
//
// Strategy (kept simple on purpose):
//   1. split the body on "## " headings, so each chunk is about ONE subject;
//   2. a section longer than MAX_CHARS is split on paragraph boundaries, then
//      on sentences if one paragraph is still too long;
//   3. every chunk is prefixed with "<title> — <heading>" so a chunk such as
//      "Water every 2-3 weeks" still says which plant it is about once it is
//      retrieved on its own.
//
// bge-small reads up to 512 tokens (~2000 chars); 900 chars keeps chunks well
// inside that and focused enough for precise retrieval.

export const MAX_CHARS = 900;

export function parseFrontMatter(raw) {
  const text = String(raw).replace(/^﻿/, '').replace(/\r\n/g, '\n');
  const match = text.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!match) return { meta: {}, body: text };
  const meta = {};
  for (const line of match[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { meta, body: text.slice(match[0].length) };
}

function splitLong(text, max) {
  if (text.length <= max) return [text];
  const pieces = [];
  let current = '';
  const push = () => { if (current.trim()) pieces.push(current.trim()); current = ''; };
  for (const para of text.split(/\n{2,}/)) {
    // A single huge paragraph: fall back to sentences.
    const units = para.length > max ? para.split(/(?<=[.!?])\s+/) : [para];
    for (const unit of units) {
      if (current && current.length + unit.length + 2 > max) push();
      current += (current ? '\n\n' : '') + unit;
    }
  }
  push();
  return pieces;
}

/**
 * @param {string} raw    file contents
 * @param {string} source file name (stored with each chunk)
 * @returns {{source, chunkIndex, title, heading, content, metadata}[]}
 */
export function chunkDocument(raw, source) {
  const { meta, body } = parseFrontMatter(raw);
  const title = meta.title || source.replace(/\.md$/i, '').replace(/[-_]/g, ' ');
  const metadata = { ...meta };
  delete metadata.title;

  // Text before the first "## " heading is the introduction.
  const sections = [];
  let heading = 'Overview';
  let buffer = [];
  const flush = () => {
    const text = buffer.join('\n').trim();
    if (text) sections.push({ heading, text });
    buffer = [];
  };
  for (const line of body.split('\n')) {
    const h = line.match(/^##\s+(.+?)\s*$/);
    if (h) { flush(); heading = h[1]; } else if (!/^#\s/.test(line)) buffer.push(line);
  }
  flush();

  const chunks = [];
  for (const section of sections) {
    for (const piece of splitLong(section.text, MAX_CHARS)) {
      chunks.push({
        source,
        chunkIndex: chunks.length,
        title,
        heading: section.heading,
        content: `${title} — ${section.heading}\n${piece}`,
        metadata,
      });
    }
  }
  return chunks;
}
