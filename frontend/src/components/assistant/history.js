// What the chat sends back to the server as history. Errors and "unverified" fallback answers are not information, so
// they, and the question they failed to answer, stay out of it; so does any question left without an answer. The
// model must not see its own failed turns as facts, or an unanswered question as pending.
export function buildHistory(messages, max = 10) {
  const kept = [];
  for (const m of messages) {
    if (m.error || m.unverified) { if (kept.at(-1)?.role === 'user') kept.pop(); continue; }
    if (m.role === 'user' && kept.at(-1)?.role === 'user') kept.pop();   // previous question never got an answer
    kept.push({ role: m.role, content: m.content });
  }
  while (kept.at(-1)?.role === 'user') kept.pop();                      // the current question is sent separately
  return kept.slice(-max);
}
