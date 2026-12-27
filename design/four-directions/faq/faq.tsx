import {MotionConfig} from 'motion/react';
import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import Markdown from 'react-markdown';
import {BookOpen, RotateCcw} from 'lucide-react';
import {PromptInput} from '@/components/agents/prompt-input';
import {ThinkingShimmer} from '@/components/agents/loading-states/thinking-shimmer';
import {StreamingResponse, type StreamingResponseFeedback} from '@/components/agents/streaming-response';
import {SoundProvider} from '@/lib/sound';
import {readLines} from '../../../lib/portfolio-faq/lines.mjs';
import {sources as portfolioSources} from '../../../lib/portfolio-faq/sources.mjs';

const thinkingLines = ["Exploring the universe…","Parameterizing experience…","Decompressing…","Avoiding narcosis…","Surfacing"];
function ThinkingStatus() {
  const [line, setLine] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setLine(i => (i + 1) % thinkingLines.length), 2200);
    return () => window.clearInterval(timer);
  }, []);
  return <span aria-hidden="true"><ThinkingShimmer duration={1.8}>{thinkingLines[line]}</ThinkingShimmer></span>;
}

type Status = 'thinking' | 'streaming' | 'complete' | 'error' | 'cancelled';
type Turn = {
  question: string;
  answer: string;
  status: Status;
  id?: string;
  sources?: typeof portfolioSources;
  feedback?: StreamingResponseFeedback;
  error?: string;
};

const routes = new Set(portfolioSources.map(source => source.url));
const keepPortfolioLink = (url: string) => routes.has(url) ? url : '';
const renderLink = ({href, children}: {href?: string; children?: React.ReactNode}) => href ? <a href={href}>{children}</a> : <>{children}</>;

function track(event: string) {
  void import('/analytics.js').then(module => module.track(event)).catch(() => {});
}

function Faq({initial, focus, submit}: {initial: string; focus: boolean; submit: boolean}) {
  const [draft, setDraft] = useState(initial);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [announcement, setAnnouncement] = useState('');
  const active = useRef<AbortController | null>(null);
  const ratingRequests = useRef(new Set<string>());
  const form = useRef<HTMLDivElement>(null);
  const turn = turns.at(-1);
  const running = turn?.status === 'thinking' || turn?.status === 'streaming';

  useLayoutEffect(() => {
    if (focus) form.current?.querySelector('textarea')?.focus({preventScroll: true});
    if (submit) void ask(initial);
  }, []);

  async function ask(question: string, replaceLast = false) {
    if (active.current || !question.trim()) return;
    const controller = new AbortController();
    active.current = controller;
    const preceding = replaceLast ? turns.slice(0, -1) : turns;
    const update = (changes: Partial<Turn>) => setTurns(current => [
      ...current.slice(0, -1), {...current[current.length - 1], ...changes},
    ]);
    setTurns([...preceding.slice(-3), {question, answer: '', status: 'thinking'}]);
    setDraft(question);
    setAnnouncement('Thinking');
    track('faq_question_submitted');
    try {
      const response = await fetch('/api/ask', {
        method: 'POST', signal: controller.signal,
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({question, previous: preceding.slice(-3).map(turn => turn.question)}),
      });
      if (!response.ok || !response.body) {
        const error = await response.json().catch(() => null);
        throw new Error(error?.error || 'The FAQ is temporarily unavailable. Please try again later.');
      }
      let answer = '';
      for await (const line of readLines(response.body)) {
        if (!line) continue;
        const event = JSON.parse(line);
        if (event.type === 'delta') {
          answer += event.text;
          update({answer, status: 'streaming'});
        } else if (event.type === 'complete') {
          update({status: 'complete', id: event.id, sources: event.sources});
          setAnnouncement('Answer ready');
          track('faq_answer_completed');
          return;
        } else if (event.type === 'error') {
          throw new Error(event.message);
        }
      }
      throw new Error('The answer was interrupted. Please retry.');
    } catch (error) {
      if (controller.signal.aborted) {
        update({status: 'cancelled', error: 'Answer stopped.'});
        setAnnouncement('Answer stopped');
        track('faq_answer_cancelled');
      } else {
        const message = error instanceof Error ? error.message : 'Something went wrong. Please retry.';
        update({status: 'error', error: message});
        setAnnouncement(message);
        track('faq_answer_failed');
      }
    } finally {
      active.current = null;
    }
  }

  async function rate(turn: Turn, feedback: StreamingResponseFeedback) {
    if (!turn.id || ratingRequests.current.has(turn.id)) return;
    ratingRequests.current.add(turn.id);
    const update = (rating: StreamingResponseFeedback) => setTurns(current => current.map(item =>
      item.id === turn.id ? {...item, feedback: rating} : item,
    ));
    update(feedback);
    try {
      const response = await fetch('/api/ask', {
        method: 'PATCH', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({id: turn.id, feedback}),
      });
      if (!response.ok) throw new Error('Feedback could not be saved');
    } catch {
      update(turn.feedback ?? null);
      setAnnouncement('Feedback could not be saved');
    } finally {
      ratingRequests.current.delete(turn.id);
    }
  }

  function reset() {
    if (active.current) return;
    setTurns([]);
    setDraft('');
    setAnnouncement('Conversation cleared');
    form.current?.querySelector('textarea')?.focus();
  }

  const unchanged = turn?.question === draft.trim();
  // Sending the unchanged question already replaces the last turn.
  const retrying = unchanged && (turn?.status === 'error' || turn?.status === 'cancelled');
  return (
    <div className="faq-ai" data-ph-no-capture>
      <div className="faq-ai-row" ref={form}>
        <PromptInput
          aria-describedby="faq-ai-privacy"
          value={draft}
          onValueChange={setDraft}
          readOnly={running}
          placeholder="Ask anything else…"
          onClick={() => {
            if (unchanged && !running) form.current?.querySelector('textarea')?.select();
          }}
          maxLength={600}
          minRows={1}
          maxRows={4}
          loading={running}
          onSubmit={question => ask(question, unchanged)}
          onStop={() => active.current?.abort()}
          labels={{label: 'Question about Anshul', send: retrying ? 'Retry question' : 'Send question'}}
        />
      </div>
      <span className="sr-only" role="status">{announcement}</span>
      {turn && unchanged && <div className="faq-ai-turns" aria-label="FAQ conversation">
        <div className="faq-ai-turn" key={turn.question}>
          {turn.status === 'thinking' ? <ThinkingStatus /> : (
            <StreamingResponse
              announce={false}
              status={turn.status === 'cancelled' ? 'error' : turn.status}
              copyText={turn.status === 'complete' ? turn.answer : undefined}
              sources={turn.sources?.map(source => ({...source, icon: <BookOpen size={14} />}))}
              feedback={turn.feedback ?? null}
              onFeedbackChange={turn.id ? feedback => void rate(turn, feedback) : undefined}
            >
              {turn.answer && <Markdown skipHtml allowedElements={['p', 'strong', 'em', 'ul', 'ol', 'li', 'a', 'pre', 'code', 'blockquote']} urlTransform={keepPortfolioLink} components={{a: renderLink}}>{turn.answer}</Markdown>}
              {turn.error && <p className="faq-ai-error">{turn.error}</p>}
              {turn.status === 'error' && <p className="faq-ai-fallback">Browse <a href="#projects">projects</a> or <a href="#experience">experience</a> instead.</p>}
            </StreamingResponse>
          )}
        </div>
      </div>}
      {turn && unchanged && !running && <button type="button" className="faq-ai-reset" onClick={reset}><RotateCcw size={13} /> Reset</button>}
    </div>
  );
}

export function mount(node: Element, initial: string, focus: boolean, submit: boolean) {
  createRoot(node).render(<MotionConfig reducedMotion="user"><SoundProvider enabled={false}><Faq initial={initial} focus={focus} submit={submit} /></SoundProvider></MotionConfig>);
}
