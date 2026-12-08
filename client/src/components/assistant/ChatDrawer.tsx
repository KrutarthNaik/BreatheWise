import React, { useState, useRef, useEffect } from 'react';
import {
  Send,
  X,
  Bot,
  User,
  Sparkles,
  Loader2,
  AlertCircle,
  ExternalLink,
  ShieldCheck,
  Leaf,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
} from 'lucide-react';
import { AirQualityData } from '../../types/airQuality';
import { HouseholdProfile } from '../../types/profile';
import { AssistantStructuredResponse, ChatMessage, sendAssistantChat } from '../../services/api';
import { useI18n } from '../../i18n/I18nContext';

interface ChatDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  airQuality: AirQualityData;
  profile: HouseholdProfile;
}

interface MessageItem {
  id: string;
  role: 'user' | 'assistant';
  userText?: string;
  structured?: AssistantStructuredResponse;
  timestamp: string;
  isError?: boolean;
}

const QUICK_PROMPTS = [
  'Is it advisable for my child to play outdoors today?',
  'Do indoor snake plants help reduce winter smog?',
  'What commute precautions should I take on a two-wheeler?',
  'How should I position my air purifier at night?',
  'Which type of mask actually protects against PM2.5?',
];

export const ChatDrawer: React.FC<ChatDrawerProps> = ({
  isOpen,
  onClose,
  airQuality,
  profile,
}) => {
  const { t } = useI18n();
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [input, setInput] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [lastFailedText, setLastFailedText] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const activeCity = profile.cityName || airQuality.city || 'your area';
  const livePm25 =
    typeof airQuality.current?.pm2_5 === 'number' && Number.isFinite(airQuality.current.pm2_5)
      ? airQuality.current.pm2_5
      : null;

  const welcomeStructured: AssistantStructuredResponse = {
    summary: `Hello! I am BreatheWise, your clean-air and pollution-awareness assistant. Current context is grounded for ${activeCity}.`,
    pollutionContext:
      livePm25 !== null
        ? `Current PM2.5 in ${activeCity} is ${livePm25} μg/m³ (${
            airQuality.isFallback
              ? 'Simulated demo scenario — not live sensor data'
              : airQuality.isStale
              ? 'Stale cached Open-Meteo model estimate'
              : 'Open-Meteo European/US dispersion model'
          }).`
        : `Live PM2.5 data for ${activeCity} is currently unavailable.`,
    recommendations: [
      {
        action: 'Prioritize Certified N95 Filtration Outdoors',
        reason: 'Winter inversion traps diesel and combustion soot near ground level.',
        personalExposureImpact: 'Prevents fine particulates from reaching deep alveolar lung sacs.',
        communityImpact: 'Neutral (Personal protective barrier; does not alter ambient city air).',
        effort: 'Low',
      },
      {
        action: 'Review Your Personalized Routine & Forecast Ventilation Window',
        reason: 'Airing rooms only when hourly outdoor pollutant forecasts dip limits smog ingress into living zones, while kitchen exhaust handles cooking fumes.',
        personalExposureImpact: 'Supports fresh-air exchange when needed while limiting outdoor PM2.5 entry.',
        communityImpact: 'Neutral',
        effort: 'Low',
      },
    ],
    precautions: [
      'Vulnerable household members (infants, asthmatics, seniors) should minimize outdoor morning exposure.',
      'BreatheWise provides environmental exposure mitigation, not medical diagnosis.',
    ],
    sources: [
      {
        title: 'WHO Ambient Air Quality Guidelines',
        url: 'https://www.who.int/news-room/fact-sheets/detail/ambient-(outdoor)-air-quality-and-health',
      },
    ],
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, isOpen, loading]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const handleSend = async (textToSend?: string) => {
    const text = (textToSend || input).trim();
    if (!text || loading) return;

    if (text.length > 2000) {
      setInputError('Message exceeds maximum limit of 2,000 characters.');
      return;
    }

    setInputError(null);
    const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userMsg: MessageItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      userText: text,
      timestamp: nowStr,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);
    setLastFailedText(null);

    try {
      const recentHistory: ChatMessage[] = messages
        .filter((m) => !m.isError)
        .slice(-4)
        .map((m) => ({
          role: m.role,
          content: m.role === 'user' ? m.userText || '' : m.structured?.summary || '',
        }))
        .filter((m) => m.content.trim().length > 0);
      const boundedMessages: ChatMessage[] = [...recentHistory, { role: 'user', content: text }];

      const response = await sendAssistantChat({
        message: text,
        messages: boundedMessages,
        profile,
        airQuality,
      });

      const assistantMsg: MessageItem = {
        id: `${Date.now() + 1}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        structured: response,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      setLastFailedText(text);
      const errorMsg: MessageItem = {
        id: `${Date.now() + 1}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        isError: true,
        structured: {
          summary: 'Unable to communicate with the BreatheWise server at this moment.',
          pollutionContext: 'Connection or timeout issue.',
          recommendations: [],
          precautions: ['Please check that the backend server is running and try again.'],
          sources: [],
          demoMode: true,
          errorNotice: err?.message || 'Network error',
        },
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  const renderStructuredCard = (
    struct: AssistantStructuredResponse,
    badgeMode: 'ready' | 'response'
  ) => (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-4 space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
        <span className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-sky-600 shrink-0" />
          {t('chat.synthesisHeading')}
        </span>

        {badgeMode === 'ready' ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-200">
            <CheckCircle2 className="w-3 h-3 text-sky-600" />
            Ready
          </span>
        ) : struct.responseSource === 'rule_based' || struct.demoMode ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
            <AlertTriangle className="w-3 h-3 text-amber-600" />
            Rule-Based Local Guidance
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            AI-Generated (Google Gemini)
          </span>
        )}
      </div>

      <p className="text-slate-800 leading-relaxed font-medium text-xs bg-slate-50/80 p-2.5 rounded-xl border border-slate-100">
        {struct.summary}
      </p>

      {struct.pollutionContext && (
        <div className="p-2.5 rounded-xl bg-sky-50/60 border border-sky-100 text-[11px] text-sky-950 flex items-start gap-2">
          <ShieldCheck className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
          <span>
            <strong>Pollution Context:</strong> {struct.pollutionContext}
          </span>
        </div>
      )}

      {struct.recommendations && struct.recommendations.length > 0 && (
        <div className="space-y-2.5 pt-1">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Tailored Action Recommendations
          </h4>

          <div className="space-y-2">
            {struct.recommendations.map((rec, rIdx) => (
              <div
                key={rIdx}
                className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <h5 className="font-bold text-xs text-slate-900 leading-snug">
                    {rIdx + 1}. {rec.action}
                  </h5>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md uppercase shrink-0 ${
                      rec.effort === 'Low'
                        ? 'bg-emerald-100 text-emerald-800'
                        : rec.effort === 'Medium'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-purple-100 text-purple-800'
                    }`}
                  >
                    {rec.effort} Effort
                  </span>
                </div>

                <p className="text-[11px] text-slate-600 leading-relaxed">{rec.reason}</p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px]">
                  <div className="p-2 rounded-lg bg-sky-50/90 border border-sky-100 text-sky-950 flex items-start gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
                    <div>
                      <strong className="block text-[10px] uppercase tracking-wider text-sky-700">
                        {t('chat.personalShield')}
                      </strong>
                      <span>{rec.personalExposureImpact}</span>
                    </div>
                  </div>

                  <div className="p-2 rounded-lg bg-emerald-50/90 border border-emerald-100 text-emerald-950 flex items-start gap-1.5">
                    <Leaf className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <strong className="block text-[10px] uppercase tracking-wider text-emerald-700">
                        {t('chat.communityImpact')}
                      </strong>
                      <span>{rec.communityImpact}</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {struct.precautions && struct.precautions.length > 0 && (
        <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200/80 text-[11px] text-amber-950 space-y-1">
          <div className="flex items-center gap-1.5 font-bold text-amber-900">
            <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>{t('chat.safetyBoundary')}</span>
          </div>
          <ul className="list-disc list-inside space-y-0.5 text-amber-900/90">
            {struct.precautions.map((p, pIdx) => (
              <li key={pIdx}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      {struct.sources && struct.sources.length > 0 && (
        <div className="pt-1 border-t border-slate-100 flex items-center gap-2 flex-wrap text-[10px] text-slate-500">
          <span className="font-semibold text-slate-400">Sources:</span>
          {struct.sources.map((src, sIdx) =>
            src.url ? (
              <a
                key={sIdx}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sky-600 hover:text-sky-800 hover:underline flex items-center gap-0.5 font-medium"
              >
                <span>{src.title}</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            ) : (
              <span key={sIdx}>{src.title}</span>
            )
          )}
        </div>
      )}

      {struct.usedExternalAi && struct.sharedContextFields && struct.sharedContextFields.length > 0 && (
        <div className="text-[10px] text-emerald-900 bg-emerald-50/70 px-2.5 py-1.5 rounded-lg border border-emerald-200/70">
          External AI disclosure: Sent only {struct.sharedContextFields.join(', ')} and current pollutant summary to Google Gemini.
        </div>
      )}

      {struct.errorNotice && (
        <div className="text-[10px] text-rose-700 bg-rose-50 p-2 rounded-lg border border-rose-200">
          {struct.errorNotice}
        </div>
      )}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-sm transition-all animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-label="BreatheWise Clean-Air Advisor"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-xl bg-white h-[100dvh] shadow-2xl flex flex-col border-l border-slate-200 overflow-hidden">
        {/* Chat Header */}
        <div className="p-3.5 sm:p-4 border-b border-slate-200/80 flex items-center justify-between gap-2 bg-gradient-to-r from-sky-50 via-teal-50 to-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-sky-600 to-teal-600 flex items-center justify-center text-white shadow-md shadow-sky-600/20 shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-slate-900 truncate">{t('chat.title')}</h3>
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" aria-hidden="true" />
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                Grounded with {activeCity} • PM2.5: {livePm25 !== null ? `${livePm25} µg/m³` : t('aqi.unavailable')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/50 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            aria-label={t('chat.closeAria')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* External AI & Privacy Disclosure */}
        <div className="px-3.5 py-2 bg-sky-50/90 border-b border-sky-200/70 text-[11px] text-sky-950 flex items-start gap-2">
          <AlertCircle className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
          <span className="break-words">
            {t('chat.disclosure')}
          </span>
        </div>

        {/* Messages Body */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-4 space-y-4 sm:space-y-5 bg-slate-50/40">
          {/* Dynamic grounded welcome card */}
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-sky-100 text-sky-700 border border-sky-200 flex items-center justify-center shrink-0 text-xs mt-1">
              <Bot className="w-3.5 h-3.5" />
            </div>
            <div className="space-y-3 min-w-0 flex-1">
              {renderStructuredCard(welcomeStructured, 'ready')}
            </div>
          </div>

          {messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="flex items-start gap-2.5 flex-row-reverse min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-slate-800 text-white flex items-center justify-center shrink-0 text-xs">
                    <User className="w-3.5 h-3.5" />
                  </div>
                  <div className="space-y-1 max-w-[85%] min-w-0 text-right">
                    <div className="p-3 sm:p-3.5 rounded-2xl bg-sky-600 text-white text-xs leading-relaxed rounded-tr-none shadow-sm text-left whitespace-pre-wrap break-words">
                      {msg.userText}
                    </div>
                    <span className="text-[10px] text-slate-400 font-mono pr-1">{msg.timestamp}</span>
                  </div>
                </div>
              );
            }

            if (!msg.structured) return null;

            return (
              <div key={msg.id} className="flex items-start gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-sky-100 text-sky-700 border border-sky-200 flex items-center justify-center shrink-0 text-xs mt-1">
                  <Bot className="w-3.5 h-3.5" />
                </div>

                <div className="space-y-3 min-w-0 flex-1">
                  {renderStructuredCard(msg.structured, 'response')}
                  <span className="text-[10px] text-slate-400 font-mono pl-1">{msg.timestamp}</span>
                </div>
              </div>
            );
          })}

          {/* Thinking / Loading State */}
          {loading && (
            <div className="flex items-start gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-sky-100 text-sky-700 border border-sky-200 flex items-center justify-center shrink-0 text-xs">
                <Bot className="w-3.5 h-3.5" />
              </div>
              <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-sm text-xs text-slate-600 flex items-center gap-2.5">
                <Loader2 className="w-4 h-4 text-sky-600 animate-spin" />
                <span>BreatheWise is analyzing pollution context and household profile...</span>
              </div>
            </div>
          )}

          {/* Retry Button if last message failed */}
          {lastFailedText && !loading && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => handleSend(lastFailedText)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold text-xs hover:bg-rose-100 transition-all shadow-sm"
              >
                <RotateCcw className="w-3 h-3 text-rose-600" />
                <span>Retry sending: "{lastFailedText.slice(0, 30)}..."</span>
              </button>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Quick Prompts Bar */}
        <div className="p-3 border-t border-slate-100 bg-slate-50/70">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1.5 flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-sky-500" /> {t('chat.suggestedInquiries')}
          </span>
          <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {QUICK_PROMPTS.map((prompt, idx) => (
              <button
                type="button"
                key={idx}
                onClick={() => handleSend(prompt)}
                disabled={loading}
                className="text-[11px] bg-white border border-slate-200 hover:border-sky-300 hover:text-sky-700 text-slate-600 px-2.5 py-1 rounded-lg whitespace-nowrap transition-colors shadow-2xs disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>

        {/* Input Bar */}
        <div className="p-3 border-t border-slate-200 bg-white">
          {inputError && (
            <p role="alert" className="text-[11px] text-rose-600 font-medium mb-1.5">{inputError}</p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1">
              <label htmlFor="advisor-chat-input" className="sr-only">
                {t('chat.inputLabel')}
              </label>
              <input
                id="advisor-chat-input"
                type="text"
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  if (inputError) setInputError(null);
                }}
                placeholder={t('chat.inputPlaceholder')}
                aria-label={t('chat.inputLabel')}
                className="w-full text-xs px-3.5 py-2.5 pr-14 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
              />
              {input.length > 0 && (
                <span
                  className={`absolute right-3 top-3 text-[10px] font-mono ${
                    input.length > 2000 ? 'text-rose-600 font-bold' : 'text-slate-400'
                  }`}
                >
                  {input.length}/2000
                </span>
              )}
            </div>

            <button
              type="submit"
              disabled={!input.trim() || loading}
              aria-label={t('chat.sendTitle')}
              className="p-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-teal-600 text-white font-bold disabled:opacity-50 hover:from-sky-700 hover:to-teal-700 transition-all shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              title={t('chat.sendTitle')}
            >
              <Send className="w-4 h-4" />
            </button>
          </form>

          <p className="text-[10px] text-slate-400 mt-2 text-center flex items-center justify-center gap-1 break-words">
            <AlertCircle className="w-3 h-3 text-slate-400 shrink-0" />
            <span>{t('chat.footerMedical')}</span>
          </p>
        </div>
      </div>
    </div>
  );
};
