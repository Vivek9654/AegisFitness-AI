import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { Button, Card, EmptyState, Field, Loading, Notice, PageHeader, StatusTag, TextArea, formatDate } from '../components/ui.jsx';
import { api, formatApiError } from '../services/api.js';

export function CoachPage() {
  const { token } = useAuth();
  const [status, setStatus] = useState(null);
  const [report, setReport] = useState(null);
  const [messages, setMessages] = useState([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [reportLoading, setReportLoading] = useState(false);
  const [consentBusy, setConsentBusy] = useState(false);
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const messageEnd = useRef(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [providerStatus, reportResult] = await Promise.all([api.coachStatus(token), api.coachReport(token)]);
      setStatus(providerStatus); setReport(reportResult.report);
    } catch (issue) { setError(formatApiError(issue)); }
    finally { setLoading(false); }
  }, [token]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { messageEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages]);

  async function send(event) {
    event.preventDefault();
    const question = message.trim();
    if (!question || sending) return;
    setSending(true); setError(''); setSuccess('');
    setMessages((current) => [...current, { role: 'user', text: question }]);
    setMessage('');
    try {
      const result = await api.coachChat(token, { message: question });
      setMessages((current) => [...current, { role: 'assistant', text: result.answer, source: result.source, provider: result.provider, safetyNote: result.safetyNote }]);
    } catch (issue) {
      setError(formatApiError(issue));
      setMessages((current) => [...current, { role: 'assistant', text: 'The coach could not reach your saved analytics right now. Check your connection and try again.', source: 'local-rule-based', error: true }]);
    } finally { setSending(false); }
  }

  async function refreshReport() {
    setReportLoading(true); setError(''); setSuccess('');
    try { const result = await api.coachReport(token); setReport(result.report); setSuccess(result.generation?.endsWith('-assisted') ? 'AI-assisted report refreshed from your saved analytics.' : 'Local report refreshed from your saved analytics.'); }
    catch (issue) { setError(formatApiError(issue)); }
    finally { setReportLoading(false); }
  }

  async function grantConsent() {
    if (!consentConfirmed || consentBusy || !status?.provider?.providerId || !status?.provider?.policyVersion) return;
    setConsentBusy(true); setError(''); setSuccess('');
    try {
      await api.setCoachConsent(token, { consent: true, providerId: status.provider.providerId, policyVersion: status.provider.policyVersion });
      setConsentConfirmed(false);
      setSuccess('External coaching consent saved. Personalized requests will still follow the server safety and eligibility checks.');
      await load();
    } catch (issue) { setError(formatApiError(issue)); }
    finally { setConsentBusy(false); }
  }

  async function revokeConsent() {
    if (consentBusy) return;
    setConsentBusy(true); setError(''); setSuccess('');
    try {
      await api.revokeCoachConsent(token);
      setConsentConfirmed(false);
      setSuccess('External coaching consent revoked. Your local Coach remains available.');
      await load();
    } catch (issue) { setError(formatApiError(issue)); }
    finally { setConsentBusy(false); }
  }

  const canOfferExternalConsent = Boolean(status?.provider?.enabled && status?.userEligibleForExternalProvider);
  const consentPanel = status?.storedConsent
    ? <section className="coach-provider-consent"><h3>Optional Groq data sharing</h3><p>{status.provider?.disclosure ?? 'The submitted question and permitted summaries may be processed by Groq when provider access is enabled.'}</p><p className="subtle">Groq processes eligible questions and permitted context to produce a response. ZDR can reduce retention for certain provider logs; it does not stop processing or eliminate all privacy risks.</p><Notice tone={status.currentConsent && canOfferExternalConsent ? 'success' : 'warning'}>{status.currentConsent && canOfferExternalConsent ? 'Your separate, purpose-specific consent is active. Each request is checked again for age eligibility, consent, provider configuration, and safety restrictions.' : 'External sharing is not currently authorized. Local coaching remains available.'}</Notice>{canOfferExternalConsent && !status.currentConsent && <><label className="checkbox-field"><input type="checkbox" checked={consentConfirmed} onChange={(event) => setConsentConfirmed(event.target.checked)}/><span>I explicitly opt in to sending my question and the question-relevant summaries described above to Groq. This is optional and separate from using AegisFit.</span></label><Button type="button" onClick={grantConsent} disabled={!consentConfirmed || consentBusy}>{consentBusy ? 'Saving…' : 'Grant external AI consent'}</Button></>}<Button variant="secondary" type="button" onClick={revokeConsent} disabled={consentBusy}>{consentBusy ? 'Updating…' : 'Revoke external AI consent'}</Button></section>
    : canOfferExternalConsent && <section className="coach-provider-consent"><h3>Optional Groq data sharing</h3><p>{status.provider.disclosure}</p><p className="subtle">Groq processes eligible questions and permitted context to produce a response. ZDR can reduce retention for certain provider logs; it does not stop processing or eliminate all privacy risks.</p><label className="checkbox-field"><input type="checkbox" checked={consentConfirmed} onChange={(event) => setConsentConfirmed(event.target.checked)}/><span>I explicitly opt in to sending my question and the question-relevant summaries described above to Groq. This is optional and separate from using AegisFit.</span></label><Button type="button" onClick={grantConsent} disabled={!consentConfirmed || consentBusy}>{consentBusy ? 'Saving…' : 'Grant external AI consent'}</Button></section>;

  return <div className="page-stack"><PageHeader eyebrow="Personal fitness workspace" title="Fitness Coach" description="Chat about your saved fitness records and review a report. Local coaching is available to every supported age; eligible adults can separately opt in to external AI."/><Notice tone="error">{error}</Notice><Notice tone="success">{success}</Notice>
    <Card><div className="panel-heading"><div><p className="eyebrow">Data and provider status</p><h2>Local coaching is always available</h2></div><StatusTag tone={status?.provider?.enabled && status?.userEligibleForExternalProvider ? 'warning' : 'accent'}>{status?.provider?.enabled && status?.userEligibleForExternalProvider ? 'External AI eligible' : 'Local coaching'}</StatusTag></div><p>{status?.provider?.reason ?? 'Personalized AI-provider access is disabled.'}</p><p className="subtle">AegisFit remains available to all supported ages. External Groq processing is limited to users who self-declare that they are 18 or older, have no conflicting recorded age, and give separate consent. Under-18 or unknown-age accounts continue to use the local Coach. Conversations are held only in this page’s current memory and are not saved.</p>{consentPanel}</Card>
    <Card className="coach-chat"><div className="panel-heading"><div><p className="eyebrow">Private session</p><h2>Ask your coach</h2></div><Button variant="secondary" type="button" onClick={() => setMessages([])} disabled={!messages.length || sending}>Clear conversation</Button></div><div className="coach-messages" aria-live="polite">{messages.length ? messages.map((entry, index) => <article className={`coach-message coach-message-${entry.role}`} key={`${index}-${entry.role}`}><strong>{entry.role === 'user' ? 'You' : 'Fitness Coach'}{entry.role === 'assistant' && <StatusTag tone={entry.source === 'provider-generated' ? 'warning' : 'accent'}>{entry.source === 'provider-generated' ? 'Provider AI' : 'Local rule-based'}</StatusTag>}</strong><p>{entry.text}</p>{entry.role === 'assistant' && entry.safetyNote && <small>{entry.safetyNote}</small>}</article>) : <EmptyState title="Start with a question">Ask about recent logged activity, recorded trends, or the gaps in your progress history.</EmptyState>}{sending && <Loading label="Reviewing your saved analytics…"/>}<div ref={messageEnd}/></div><form className="form-stack" onSubmit={send}><Field label="Message" hint={`${message.length}/1000 characters`}><TextArea value={message} onChange={(event) => setMessage(event.target.value.slice(0, 1000))} maxLength={1000} rows={3} placeholder="For example: summarize the activity I recorded this week" disabled={sending}/></Field><div className="form-footer"><span className="subtle">Responses are informational and not medical advice.</span><Button type="submit" disabled={sending || !message.trim()}>{sending ? 'Reviewing…' : 'Send message'}</Button></div></form></Card>
    <Card><div className="panel-heading"><div><p className="eyebrow">Personal report</p><h2>Recorded facts and next steps</h2></div><Button variant="secondary" type="button" onClick={refreshReport} disabled={reportLoading}>{reportLoading ? 'Refreshing…' : 'Refresh report'}</Button></div>{loading && !report ? <Loading label="Loading your authorized analytics…"/> : report ? <><p className="subtle">{report.generationSource?.endsWith('-assisted') ? 'AI-assisted report' : 'Generated locally with deterministic rules'} · {report.dateRange ? `${formatDate(report.dateRange.start)} – ${formatDate(report.dateRange.end)} UTC` : 'Date range unavailable'}</p>{report.aiAnalysis && <section className="coach-ai-analysis"><h3>AI analysis</h3><p>{report.aiAnalysis}</p></section>}<div className="report-grid"><section><h3>Recorded facts</h3>{report.recordedFacts.length ? <ul className="report-list">{report.recordedFacts.map((item, index) => <li key={`${item.label}-${index}`}><strong>{item.label}</strong>: {item.text} <small>Source: {item.source}</small></li>)}</ul> : <p className="subtle">No recorded facts for the report period.</p>}</section><section><h3>Calculations</h3>{report.calculations.length ? <ul className="report-list">{report.calculations.map((item, index) => <li key={`${item.label}-${index}`}><strong>{item.label}</strong>: {item.value}<small>{item.method}</small></li>)}</ul> : <p className="subtle">No calculations can be made from the available records.</p>}</section><section><h3>Local suggestions</h3>{report.suggestions.length ? <ul className="report-list">{report.suggestions.map((item, index) => <li key={`${index}-${item.text}`}>{item.text}</li>)}</ul> : <p className="subtle">No additional local next steps are suggested from this report.</p>}</section>{report.aiSuggestions?.length > 0 && <section><h3>AI suggestions</h3><ul className="report-list">{report.aiSuggestions.map((item, index) => <li key={`${index}-${item.text}`}>{item.text}</li>)}</ul></section>}<section><h3>Data gaps and limitations</h3>{report.dataGaps.length ? <ul className="report-list">{report.dataGaps.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul> : <p className="subtle">No report-specific data gaps were detected.</p>}<ul className="report-list">{report.limitations.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul></section></div></> : <EmptyState title="Report unavailable">Your authorized progress analytics could not be loaded.</EmptyState>}</Card>
  </div>;
}


