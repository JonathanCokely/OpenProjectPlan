import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

/** Renders user-written Markdown safely (raw HTML is not allowed). */
export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn("prose-plan", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children: linkText }) => (
            <a href={href} target="_blank" rel="noopener noreferrer nofollow">
              {linkText}
            </a>
          ),
          h1: ({ children: text }) => <h3>{text}</h3>,
          h2: ({ children: text }) => <h3>{text}</h3>,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
