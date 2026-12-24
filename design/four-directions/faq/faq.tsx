import {MotionConfig} from 'motion/react';
import {useLayoutEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import Markdown from 'react-markdown';
import {BookOpen, RotateCcw, Sparkle, X} from 'lucide-react';
import {PromptInput} from '@/components/agents/prompt-input';
import {ThinkingShimmer} from '@/components/agents/loading-states/thinking-shimmer';
import {StreamingResponse, type StreamingResponseFeedback} from '@/components/agents/streaming-response';
import {SoundProvider} from '@/lib/sound';
import {readLines} from '../../../lib/portfolio-faq/lines.mjs';
import {sources as portfolioSources} from '../../../lib/portfolio-faq/sources.mjs';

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

function Faq() {
  const [draft, setDraft] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [announcement, setAnnouncement] = useState('');
  const active = useRef<AbortController | null>(null);
  const ratingRequests = useRef(new Set<string>());
  const form = useRef<HTMLDivElement>(null);
  const running = turns.at(-1)?.status === 'thinking' || turns.at(-1)?.status === 'streaming';

  useLayoutEffect(() => {
    if (form.current?.closest('details')?.open) form.current.querySelector('textarea')?.focus({preventScroll: true});
  }, []);

  async function ask(question: string, replaceLast = false) {
    if (active.current || !question.trim()) return;
    const controller = new AbortController();
    active.current = controller;
    const preceding = replaceLast ? turns.slice(0, -1) : turns;
    const update = (changes: Partial<Turn>) => setTurns(current => [
      ...current.slice(0, -1), {...current[current.length - 1], ...changes},
    ]);
    setTurns([...preceding, {question, answer: '', status: 'thinking'}]);
    setDraft('');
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

  function close() {
    const panel = form.current?.closest('details');
    if (!panel) return;
    panel.open = false;
    panel.querySelector('summary')?.focus({preventScroll: true});
  }

  return (
    <div className="faq-ai" data-ph-no-capture onKeyDown={event => {
      if (event.key === 'Escape' && !event.nativeEvent.isComposing) close();
    }}>
      <div className="faq-ai-row" ref={form}>
        <Sparkle className="faq-ai-spark" size={16} aria-hidden="true" />
        <PromptInput
          aria-describedby="faq-ai-privacy"
          value={draft}
          onValueChange={setDraft}
          maxLength={600}
          minRows={1}
          maxRows={4}
          loading={running}
          onSubmit={question => ask(question)}
          onStop={() => active.current?.abort()}
          labels={{label: 'Question about Anshul', placeholder: turns.length ? 'Ask a follow-up…' : 'Ask me anything…', send: 'Send question'}}
        />
        <button type="button" className="faq-ai-close" aria-label="Close FAQ input" onClick={close}><X size={17} /></button>
      </div>
      <p id="faq-ai-privacy" className="faq-ai-privacy">AI answers from Anshul’s experience. Questions and answers are saved for review. Please avoid personal details.</p>
      <span className="sr-only" role="status">{announcement}</span>
      {turns.length > 0 && <div className="faq-ai-turns" aria-label="FAQ conversation">
        {turns.map((turn, index) => (
          <div className="faq-ai-turn" key={index}>
            <p className="faq-ai-question">{turn.question}</p>
            {turn.status === 'thinking' ? <ThinkingShimmer duration={1.8}>Thinking…</ThinkingShimmer> : (
              <StreamingResponse
                announce={false}
                status={turn.status === 'cancelled' ? 'error' : turn.status}
                copyText={turn.status === 'complete' ? turn.answer : undefined}
                onRetry={index === turns.length - 1 && !running ? () => void ask(turn.question, true) : undefined}
                sources={turn.sources?.map(source => ({...source, icon: <BookOpen size={14} />}))}
                feedback={turn.feedback ?? null}
                onFeedbackChange={turn.id ? feedback => void rate(turn, feedback) : undefined}
              >
                {turn.answer && <Markdown skipHtml allowedElements={['p', 'strong', 'em', 'ul', 'ol', 'li', 'a', 'pre', 'code', 'blockquote']} urlTransform={keepPortfolioLink} components={{a: renderLink}}>{turn.answer}</Markdown>}
                {turn.error && <p className="faq-ai-error">{turn.error}</p>}
              </StreamingResponse>
            )}
          </div>
        ))}
      </div>}
      {turns.length > 0 && <button type="button" className="faq-ai-reset" onClick={reset} disabled={running}><RotateCcw size={13} /> Reset</button>}
    </div>
  );
}

export function mount(node: Element) {
  createRoot(node).render(<MotionConfig reducedMotion="user"><SoundProvider enabled={false}><Faq /></SoundProvider></MotionConfig>);
}
