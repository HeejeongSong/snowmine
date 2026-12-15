import React from 'react';

interface MarkdownMessageProps {
  content: string;
  dark?: boolean;
  className?: string;
}

/**
 * Render inline markdown safely as React elements:
 * **bold**, __bold__, *italic*, `inline code`, [label](url)
 */
function renderInline(text: string, dark: boolean): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRegex =
    /(\*\*[^*\n]+\*\*|__[^_\n]+__|`[^`\n]+`|\*[^*\n]+\*|\[[^\]\n]+\]\(https?:\/\/[^)\s]+\))/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    if (
      (token.startsWith('**') && token.endsWith('**')) ||
      (token.startsWith('__') && token.endsWith('__'))
    ) {
      nodes.push(
        <strong
          key={`b-${keyIdx++}`}
          className={dark ? 'font-bold text-white' : 'font-bold text-slate-900'}
        >
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`c-${keyIdx++}`}
          className={`px-1 py-0.5 rounded font-mono text-[0.9em] ${
            dark
              ? 'bg-slate-700/80 text-sky-200 border border-slate-600/70'
              : 'bg-slate-100 text-indigo-800 border border-slate-200/80'
          }`}
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={`i-${keyIdx++}`} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
      if (linkMatch) {
        nodes.push(
          <a
            key={`a-${keyIdx++}`}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className={dark ? 'underline text-sky-300' : 'underline text-blue-700'}
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        nodes.push(token);
      }
    } else {
      nodes.push(token);
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.startsWith('|') && !trimmed.includes('|')) return false;
  const cells = trimmed.replace(/^\|/, '').replace(/\|$/, '').split('|');
  return cells.length >= 2 && cells.every((c) => /^:?-{2,}:?$/.test(c.trim()));
}

function splitTableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

export const MarkdownMessage: React.FC<MarkdownMessageProps> = ({
  content,
  dark = false,
  className = '',
}) => {
  if (!content) return null;

  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    // Blank line
    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing ```
      blocks.push(
        <div
          key={`code-${blockKey++}`}
          className={`my-2 rounded-xl overflow-hidden border ${
            dark ? 'border-slate-700 bg-slate-950' : 'border-slate-200 bg-slate-900'
          }`}
        >
          {lang && (
            <div className="px-3 py-1 text-[10px] font-mono uppercase tracking-wider text-slate-400 bg-slate-800/80 border-b border-slate-700">
              {lang}
            </div>
          )}
          <pre className="p-3 text-[11px] font-mono text-slate-100 overflow-x-auto whitespace-pre-wrap leading-relaxed">
            {codeLines.join('\n')}
          </pre>
        </div>
      );
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(
        <hr
          key={`hr-${blockKey++}`}
          className={`my-2.5 border-t ${dark ? 'border-slate-700' : 'border-slate-200'}`}
        />
      );
      i += 1;
      continue;
    }

    // Heading (# ~ ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2].trim();
      const sizeClass =
        level === 1
          ? 'text-sm font-extrabold mt-2 mb-1'
          : level === 2
          ? 'text-[13px] font-bold mt-2 mb-1'
          : 'text-xs font-bold mt-1.5 mb-0.5';
      blocks.push(
        <div
          key={`h-${blockKey++}`}
          className={`${sizeClass} ${dark ? 'text-white' : 'text-slate-900'}`}
        >
          {renderInline(headingText, dark)}
        </div>
      );
      i += 1;
      continue;
    }

    // Markdown table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const headers = splitTableCells(rawLine);
      i += 2; // skip header + separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(splitTableCells(lines[i]));
        i += 1;
      }
      blocks.push(
        <div
          key={`tbl-${blockKey++}`}
          className={`my-2 overflow-x-auto rounded-lg border ${
            dark ? 'border-slate-700' : 'border-slate-200'
          }`}
        >
          <table className="w-full text-left border-collapse text-[11px]">
            <thead className={dark ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-800'}>
              <tr>
                {headers.map((h, hIdx) => (
                  <th
                    key={hIdx}
                    className={`px-2.5 py-1.5 font-bold border-b ${
                      dark ? 'border-slate-700' : 'border-slate-200'
                    }`}
                  >
                    {renderInline(h, dark)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className={
                    dark
                      ? rIdx % 2 === 1
                        ? 'bg-slate-900/50'
                        : ''
                      : rIdx % 2 === 1
                      ? 'bg-slate-50/70'
                      : 'bg-white'
                  }
                >
                  {headers.map((_, cIdx) => (
                    <td
                      key={cIdx}
                      className={`px-2.5 py-1.5 align-top border-b last:border-b-0 ${
                        dark ? 'border-slate-800 text-slate-200' : 'border-slate-100 text-slate-700'
                      }`}
                    >
                      {renderInline(row[cIdx] || '', dark)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`q-${blockKey++}`}
          className={`my-1.5 pl-3 border-l-2 space-y-1 ${
            dark
              ? 'border-red-500/60 text-slate-300'
              : 'border-indigo-400 text-slate-600'
          }`}
        >
          {quoteLines.map((ql, qIdx) => (
            <p key={qIdx}>{renderInline(ql, dark)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const listItems: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        listItems.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${blockKey++}`} className="my-1.5 list-disc pl-4 space-y-1">
          {listItems.map((item, liIdx) => (
            <li key={liIdx}>{renderInline(item, dark)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const listItems: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        listItems.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${blockKey++}`} className="my-1.5 list-decimal pl-4 space-y-1">
          {listItems.map((item, liIdx) => (
            <li key={liIdx}>{renderInline(item, dark)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Normal paragraph (merge consecutive plain lines until blank or next block syntax)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i];
      const curTrim = cur.trim();
      if (
        !curTrim ||
        curTrim.startsWith('```') ||
        /^#{1,4}\s+/.test(curTrim) ||
        /^[-*+]\s+/.test(curTrim) ||
        /^\d+\.\s+/.test(curTrim) ||
        curTrim.startsWith('>') ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(curTrim) ||
        (curTrim.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(cur);
      i += 1;
    }
    blocks.push(
      <p key={`p-${blockKey++}`} className="leading-relaxed">
        {paraLines.map((pl, pIdx) => (
          <React.Fragment key={pIdx}>
            {pIdx > 0 && <br />}
            {renderInline(pl, dark)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return <div className={`space-y-1.5 break-words ${className}`}>{blocks}</div>;
};
