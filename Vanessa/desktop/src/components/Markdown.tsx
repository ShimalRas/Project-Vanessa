import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

export function Markdown({ content }: { content: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{
          // Never fetch a model-generated image or navigate to a model-selected URL.
          img: ({ alt }) => <span className="muted">[Image omitted{alt ? `: ${alt}` : ''}]</span>,
          a: ({ children }) => <span className="reference-link">{children}</span>,
          pre: ({ children }) => <pre tabIndex={0}>{children}</pre>,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
