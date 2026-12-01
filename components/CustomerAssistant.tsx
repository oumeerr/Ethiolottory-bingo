import React, { useState, useEffect, useRef } from "react";
import { Language, User } from "../types";
import { createTranslator } from "../services/i18n";
import {
  askCustomerAssistant,
  AssistantChatMessage,
} from "../services/geminiService";
import { getUserReferralId } from "../lib/utils";
import SupportChannels from "./SupportChannels";

interface CustomerAssistantProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Language;
  user?: User;
  isAuthenticated?: boolean;
}

const CustomerAssistant: React.FC<CustomerAssistantProps> = ({
  isOpen,
  onClose,
  lang,
  user,
  isAuthenticated = false,
}) => {
  const t = createTranslator(lang);
  const [messages, setMessages] = useState<AssistantChatMessage[]>([
    { role: "model", text: t("aiWelcomeMessage") },
  ]);
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showSupportLinks, setShowSupportLinks] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Keep welcome message cleanly synced to selected language if conversation hasn't started
  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].role === "model") {
        return [{ role: "model", text: t("aiWelcomeMessage") }];
      }
      return prev;
    });
  }, [lang]);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isTyping, isOpen]);

  const sendMessage = async (textOverride?: string) => {
    const trimmed = (textOverride ?? input).trim();
    if (!trimmed || isTyping) return;

    if (!textOverride) {
      setInput("");
    }
    setErrorMsg(null);

    const historySnapshot = messages;
    setMessages((prev) => [...prev, { role: "user", text: trimmed }]);
    setIsTyping(true);

    try {
      const reply = await askCustomerAssistant({
        message: trimmed,
        history: historySnapshot,
        lang,
        userContext:
          isAuthenticated && user
            ? {
                username: user.username,
                referralId: getUserReferralId(user),
                balance: user.balance,
                bonusBalance: user.bonus_balance,
                hasDeposited: user.has_deposited,
                gamesWonAfterDeposit: user.games_won_after_deposit,
                gamesPlayed: user.games_played,
                gamesWon: user.games_won,
              }
            : undefined,
      });

      setMessages((prev) => [...prev, { role: "model", text: reply }]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg);
      setShowSupportLinks(true);
    } finally {
      setIsTyping(false);
    }
  };

  const handleReset = () => {
    setMessages([{ role: "model", text: t("aiWelcomeMessage") }]);
    setErrorMsg(null);
  };

  if (!isOpen) return null;

  const quickQuestions = [
    t("aiQuick1"),
    t("aiQuick2"),
    t("aiQuick3"),
    t("aiQuick4"),
    t("aiQuick5"),
  ];

  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in duration-200">
      <div
        className="w-full max-w-md h-[88vh] sm:h-[640px] bg-[#0d1712] border border-hb-border rounded-t-[2rem] sm:rounded-[2rem] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#121212] px-5 py-4 border-b border-hb-border flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-hb-gold text-hb-blueblack flex items-center justify-center shadow-lg shrink-0">
              <i className="fas fa-robot text-lg"></i>
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-white truncate">
                {t("aiAssistantTitle")}
              </h3>
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-hb-emerald">
                <span className="w-1.5 h-1.5 rounded-full bg-hb-emerald animate-pulse"></span>
                <span className="truncate">{t("aiAssistantSub")}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleReset}
              title={t("aiClearChat")}
              className="px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10 text-[10px] font-black text-hb-muted hover:text-white transition-colors"
            >
              <i className="fas fa-rotate-right mr-1"></i>
              {t("aiClearChat")}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t("close")}
              className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 text-hb-muted hover:text-white flex items-center justify-center transition-colors"
            >
              <i className="fas fa-times text-sm"></i>
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5 no-scrollbar">
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[85%] px-4 py-3 rounded-2xl text-[13px] font-medium leading-relaxed whitespace-pre-wrap shadow-sm ${
                  msg.role === "user"
                    ? "bg-hb-gold text-hb-blueblack font-bold rounded-br-sm"
                    : "bg-hb-surface text-white border border-hb-border rounded-bl-sm"
                }`}
              >
                {msg.text}
              </div>
            </div>
          ))}

          {isTyping && (
            <div className="flex justify-start">
              <div className="bg-hb-surface border border-hb-border px-4 py-3 rounded-2xl rounded-bl-sm flex items-center gap-2 text-xs text-hb-gold font-bold">
                <span className="w-2 h-2 bg-hb-gold rounded-full animate-bounce"></span>
                <span>{t("aiThinking")}</span>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-3.5 text-xs text-red-300 space-y-2">
              <div className="font-bold">
                {t("aiErrorPrefix")} {errorMsg}
              </div>
            </div>
          )}

          {/* Starter Quick Questions */}
          {messages.length <= 2 && !isTyping && (
            <div className="pt-2 flex flex-wrap gap-2">
              {quickQuestions.map((q, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => void sendMessage(q)}
                  className="text-left text-[11px] font-bold px-3 py-2 rounded-xl bg-hb-surface/80 border border-hb-gold/25 text-hb-gold hover:bg-hb-gold hover:text-hb-blueblack transition-all"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {/* Toggleable Direct Human Support Channels */}
          {showSupportLinks && (
            <div className="pt-2 space-y-2">
              <p className="text-[10px] font-bold text-hb-muted px-1">
                {t("aiHumanSupportHint")}
              </p>
              <SupportChannels variant="dark" lang={lang} compact />
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Footer */}
        <div className="p-3 bg-[#121212] border-t border-hb-border space-y-2 shrink-0">
          <div className="flex items-center justify-between px-1">
            <button
              type="button"
              onClick={() => setShowSupportLinks((v) => !v)}
              className="text-[10px] font-bold text-hb-gold hover:underline flex items-center gap-1.5"
            >
              <i className="fas fa-headset"></i>
              {t("customerSupport")}
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t("aiInputPlaceholder")}
              className="flex-1 h-12 bg-[#1A1A1A] border border-hb-border rounded-2xl px-4 text-sm text-white placeholder:text-hb-muted/60 outline-none focus:border-hb-gold"
            />
            <button
              type="submit"
              disabled={!input.trim() || isTyping}
              className="px-4 h-12 bg-hb-gold text-hb-blueblack rounded-2xl font-black text-xs uppercase flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition-all disabled:opacity-40"
            >
              <i className="fas fa-paper-plane"></i>
              <span>{t("aiSend")}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default CustomerAssistant;
