import React, { useState, useRef, useEffect } from "react";
import { User, Language, PaymentProofItem } from "../types";
import { createTranslator } from "../services/i18n";
import { askCustomerAssistant } from "../services/geminiService";
import { APP_CONFIG } from "../config";
import { getUserReferralId } from "../lib/utils";
import { safeReadJson } from "../lib/safeJson";
import SupportChannels from "./SupportChannels";

interface Message {
  role: "user" | "model";
  text: string;
}

interface PaymentProofViewProps {
  user: User;
  lang: Language;
  syncedProofs?: PaymentProofItem[];
  onSyncNow?: () => Promise<void> | void;
}

const PaymentProofView: React.FC<PaymentProofViewProps> = ({
  user,
  lang,
  syncedProofs = [],
  onSyncNow,
}) => {
  const t = createTranslator(lang);
  const [activeTab, setActiveTab] = useState<"upload" | "chat">("upload");
  const [provider, setProvider] = useState<"telebirr" | "cbe_birr">("telebirr");
  const [amount, setAmount] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [refId, setRefId] = useState("");
  const [notes, setNotes] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      role: "model",
      text: t("aiWelcomeMessage"),
    },
  ]);
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].role === "model") {
        return [{ role: "model", text: t("aiWelcomeMessage") }];
      }
      return prev;
    });
  }, [lang]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
    }
  };

  useEffect(() => {
    void onSyncNow?.();
  }, [onSyncNow]);

  const [uploadStatus, setUploadStatus] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const handleUpload = async () => {
    if (!file || !refId.trim()) return;
    setUploadStatus(null);
    const parsedAmt = amount.trim() ? Number(amount) : 0;
    if (
      amount.trim() &&
      (Number.isNaN(parsedAmt) ||
        parsedAmt < APP_CONFIG.WALLET.MIN_DEPOSIT_ETB ||
        parsedAmt > APP_CONFIG.WALLET.MAX_DEPOSIT_ETB)
    ) {
      setUploadStatus({
        type: "error",
        text: t("depositAmountRangeError", {
          min: APP_CONFIG.WALLET.MIN_DEPOSIT_ETB,
          max: APP_CONFIG.WALLET.MAX_DEPOSIT_ETB.toLocaleString(),
        }),
      });
      return;
    }
    setIsUploading(true);
    try {
      const res = await fetch("/api/payment-proofs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.telegram_id || user.id,
          username: user.username,
          provider: provider === "cbe_birr" ? "CBE Birr" : "Telebirr",
          refId: refId.trim(),
          amount: !Number.isNaN(parsedAmt) && parsedAmt > 0 ? parsedAmt : 0,
          notes: notes.trim(),
          receiptFilename: file.name,
        }),
      });
      const data = await safeReadJson<{ error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || "Submission failed");
      }
      const submittedRef = refId.trim();
      setFile(null);
      setRefId("");
      setAmount("");
      setNotes("");
      setUploadStatus({ type: "success", text: `${t("done")} (${submittedRef})` });
      await onSyncNow?.();
    } catch (err) {
      setUploadStatus({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to submit payment proof",
      });
    } finally {
      setIsUploading(false);
    }
  };

  const handleSendMessage = async () => {
    if (!input.trim() || isTyping) return;

    const userMsg = input.trim();
    setInput("");
    const historySnapshot = messages;
    setMessages((prev) => [...prev, { role: "user", text: userMsg }]);
    setIsTyping(true);

    try {
      const aiText = await askCustomerAssistant({
        message: userMsg,
        history: historySnapshot,
        lang,
        userContext: {
          username: user.username,
          referralId: getUserReferralId(user),
          balance: user.balance,
          bonusBalance: user.bonus_balance,
          hasDeposited: user.has_deposited,
          gamesWonAfterDeposit: user.games_won_after_deposit,
          gamesPlayed: user.games_played,
          gamesWon: user.games_won,
        },
      });
      setMessages((prev) => [...prev, { role: "model", text: aiText }]);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      setMessages((prev) => [
        ...prev,
        {
          role: "model",
          text: `${t("aiErrorPrefix")} ${msg}`,
        },
      ]);
    } finally {
      setIsTyping(false);
    }
  };

  return (
    <div className="p-5 pb-24 h-full flex flex-col">
      <div className="bg-white border border-hb-border p-1.5 rounded-2xl mb-6 flex shrink-0">
        <button
          onClick={() => setActiveTab("upload")}
          className={`flex-1 py-3 rounded-xl text-[11px] font-black uppercase transition-all ${activeTab === "upload" ? "bg-hb-blue text-white shadow-sm" : "text-hb-muted hover:text-hb-navy"}`}
        >
          <i className="fas fa-upload mr-2"></i> {t("uploadProofTab")}
        </button>
        <button
          onClick={() => setActiveTab("chat")}
          className={`flex-1 py-3 rounded-xl text-[11px] font-black uppercase transition-all ${activeTab === "chat" ? "bg-hb-blue text-white shadow-sm" : "text-hb-muted hover:text-hb-navy"}`}
        >
          <i className="fas fa-robot mr-2"></i> {t("aiSupportTab")}
        </button>
      </div>

      {activeTab === "upload" && (
        <div className="flex-1 overflow-y-auto animate-in fade-in slide-in-from-bottom-2">
          <div className="bg-gradient-to-br from-hb-surface to-[#121212] p-8 rounded-[2rem] border border-hb-border text-white shadow-xl mb-6 relative overflow-hidden">
            <div className="relative z-10">
              <div className="flex items-center gap-3 mb-2">
                <h2 className="text-xl font-black italic uppercase">
                  {t("paymentVerification")}
                </h2>
              </div>
              <p className="text-[11px] text-hb-muted font-bold leading-relaxed">
                {t("paymentVerificationDesc")}
              </p>
            </div>
            <i className="fas fa-file-invoice-dollar absolute -right-6 -bottom-6 text-hb-gold/10 text-[8rem] rotate-12"></i>
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setProvider("telebirr")}
                className={`h-14 rounded-2xl border-2 transition-all flex items-center justify-center cursor-pointer ${
                  provider === "telebirr"
                    ? "bg-[#121212] border-hb-gold ring-2 ring-hb-gold/30"
                    : "bg-hb-surface border-hb-border opacity-70 hover:opacity-100"
                }`}
              >
                <span className="text-lg font-black tracking-tight italic">
                  <span className="text-sky-400">tele</span>
                  <span className="text-emerald-400">birr</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => setProvider("cbe_birr")}
                className={`h-14 rounded-2xl border-2 transition-all flex items-center justify-center cursor-pointer ${
                  provider === "cbe_birr"
                    ? "bg-[#121212] border-hb-gold ring-2 ring-hb-gold/30"
                    : "bg-hb-surface border-hb-border opacity-70 hover:opacity-100"
                }`}
              >
                <span className="text-base font-black tracking-tight uppercase">
                  <span className="text-fuchsia-400">CBE</span>{" "}
                  <span className="text-amber-300">Birr</span>
                </span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[10px] font-black uppercase text-hb-muted tracking-widest mb-1.5 block ml-1">
                  {t("transactionRefId")}
                </label>
                <input
                  type="text"
                  value={refId}
                  onChange={(e) => setRefId(e.target.value)}
                  placeholder="1234567890"
                  className="w-full input-human"
                />
              </div>
              <div>
                <label className="text-[10px] font-black uppercase text-hb-muted tracking-widest mb-1.5 block ml-1">
                  {t("depositAmountLabel")}
                </label>
                <input
                  type="number"
                  min={APP_CONFIG.WALLET.MIN_DEPOSIT_ETB}
                  max={APP_CONFIG.WALLET.MAX_DEPOSIT_ETB}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="100 - 5000"
                  className="w-full input-human"
                />
              </div>
            </div>

            <div>
              <label className="text-[10px] font-black uppercase text-hb-muted tracking-widest mb-1.5 block ml-1">
                {t("uploadReceipt")}
              </label>
              <div className="relative w-full h-32 border-2 border-dashed border-hb-border rounded-2xl bg-white/50 hover:bg-white transition-colors flex flex-col items-center justify-center cursor-pointer group">
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.pdf,.doc,.txt"
                  onChange={handleFileChange}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
                {file ? (
                  <div className="flex flex-col items-center text-hb-blue">
                    <i className="fas fa-check-circle text-2xl mb-2"></i>
                    <span className="text-xs font-bold">{file.name}</span>
                    <span className="text-[9px] font-black uppercase opacity-60">
                      {(file.size / 1024).toFixed(1)} KB
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-col items-center text-hb-muted group-hover:text-hb-blue">
                    <i className="fas fa-cloud-upload-alt text-2xl mb-2"></i>
                    <span className="text-xs font-bold">
                      {t("tapToUploadProof")}
                    </span>
                    <span className="text-[8px] font-black uppercase opacity-60 mt-1">
                      PDF, PNG, JPG
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="text-[10px] font-black uppercase text-hb-muted tracking-widest mb-1.5 block ml-1">
                {t("additionalNotes")}
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t("describeIssuePlaceholder")}
                className="w-full bg-white text-hb-navy border border-hb-border rounded-2xl p-4 text-sm font-medium outline-none focus:border-hb-blue min-h-[100px] resize-none"
              />
            </div>

            {uploadStatus && (
              <div
                className={`p-3 rounded-xl text-xs font-bold border ${
                  uploadStatus.type === "success"
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                    : "bg-red-500/10 border-red-500/30 text-red-400"
                }`}
              >
                {uploadStatus.text}
              </div>
            )}

            <button
              onClick={handleUpload}
              disabled={isUploading || !file || !refId}
              className="w-full h-14 bg-hb-gold text-hb-blueblack font-black uppercase rounded-xl shadow-lg active:scale-95 transition-all flex items-center justify-center gap-2 hover:brightness-110 disabled:opacity-50"
            >
              {isUploading ? (
                <i className="fas fa-spinner fa-spin"></i>
              ) : (
                <i className="fas fa-paper-plane"></i>
              )}
              {isUploading ? t("uploading") : t("submitVerification")}
            </button>

            {/* Live Admin-Synced Submitted Proofs Status */}
            <div className="pt-4 space-y-3">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-[11px] font-black text-hb-muted uppercase tracking-widest">
                  {t("submittedProofsTitle")}
                </h3>
                <span className="text-[9px] font-black uppercase text-emerald-400">
                  ● {t("liveSyncedTag")}
                </span>
              </div>
              {syncedProofs.length === 0 ? (
                <div className="p-4 rounded-2xl border border-dashed border-hb-border text-center text-[11px] text-hb-muted">
                  {t("noProofsSubmitted")}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {syncedProofs.map((proof) => {
                    const badgeClass =
                      proof.status === "approved"
                        ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                        : proof.status === "rejected"
                          ? "bg-red-500/15 text-red-400 border-red-500/30"
                          : "bg-amber-500/15 text-amber-400 border-amber-500/30";
                    const statusText =
                      proof.status === "approved"
                        ? t("approvedStatus")
                        : proof.status === "rejected"
                          ? t("rejectedStatus")
                          : t("pendingStatus");
                    return (
                      <div
                        key={proof.id}
                        className="bg-hb-surface border border-hb-border rounded-2xl p-3.5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs font-black text-white uppercase">
                              {proof.provider}
                            </span>
                            <span className="text-[11px] font-mono text-hb-gold truncate">
                              {proof.ref_id}
                            </span>
                          </div>
                          <span
                            className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-md border ${badgeClass}`}
                          >
                            {statusText}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-hb-muted">
                          <span>
                            {proof.amount > 0
                              ? `${proof.amount.toLocaleString()} ${t("etb")}`
                              : "—"}
                          </span>
                          <span>
                            {new Date(proof.created_at).toLocaleString()}
                          </span>
                        </div>
                        {proof.notes && (
                          <div className="text-[10px] text-white/80 font-medium pt-0.5">
                            {proof.notes}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pt-2">
              <SupportChannels variant="dark" lang={lang} />
            </div>
          </div>
        </div>
      )}

      {activeTab === "chat" && (
        <div className="flex-1 flex flex-col bg-slate-50 border border-hb-border rounded-[2rem] overflow-hidden shadow-inner animate-in fade-in slide-in-from-right-2">
          <div className="bg-white p-4 border-b border-hb-border flex items-center gap-3 shadow-sm">
            <div className="w-10 h-10 rounded-full bg-hb-gold flex items-center justify-center text-hb-blueblack border-2 border-white shadow-md">
              <i className="fas fa-robot text-lg"></i>
            </div>
            <div>
              <div className="text-sm font-black text-hb-navy">
                {t("supportTeam")}
              </div>
              <div className="text-[9px] font-bold text-green-500 uppercase flex items-center gap-1">
                <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse"></span>{" "}
                {t("online")}
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[80%] p-3.5 rounded-2xl text-xs font-bold leading-relaxed shadow-sm whitespace-pre-wrap 
                     ${msg.role === "user" ? "bg-hb-blue text-white rounded-br-none" : "bg-white text-hb-brand-grey border border-hb-border rounded-bl-none"}`}
                >
                  {msg.text}
                </div>
              </div>
            ))}
            {isTyping && (
              <div className="flex justify-start">
                <div className="bg-white p-3 rounded-2xl rounded-bl-none border border-hb-border flex gap-1">
                  <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce"></span>
                  <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce delay-75"></span>
                  <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce delay-150"></span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <div className="p-3 bg-white border-t border-hb-border flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void handleSendMessage()}
              placeholder={t("askAboutPayments")}
              className="flex-1 h-10 bg-slate-100 text-hb-navy border border-slate-200 rounded-full px-4 text-xs font-bold outline-none focus:border-hb-blue"
            />
            <button
              onClick={() => void handleSendMessage()}
              disabled={isTyping || !input.trim()}
              className="w-10 h-10 bg-hb-blue text-white rounded-full flex items-center justify-center shadow-md active:scale-90 transition-transform disabled:opacity-40"
            >
              <i className="fas fa-paper-plane text-xs"></i>
            </button>
          </div>

          <div className="p-3 bg-white border-t border-hb-border">
            <SupportChannels variant="light" lang={lang} compact />
          </div>
        </div>
      )}
    </div>
  );
};

export default PaymentProofView;
