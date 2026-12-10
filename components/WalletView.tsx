import React, { useState, useEffect } from "react";
import { Language, User, Transaction } from "../types";
import {
  APP_CONFIG,
  getWithdrawalWindowInfo,
  type WithdrawalWindowInfo,
} from "../config";
import { getUserReferralId, buildInviteLink } from "../lib/utils";
import { safeReadJson } from "../lib/safeJson";
import { createTranslator } from "../services/i18n";

interface WalletViewProps {
  user: User;
  setUser: React.Dispatch<React.SetStateAction<User>>;
  lang: Language;
  syncedTransactions?: Transaction[];
  syncedWithdrawalWindow?: WithdrawalWindowInfo | null;
  onSyncNow?: () => Promise<void> | void;
}

type PaymentMethod = "telebirr" | "cbe";

interface MethodButtonProps {
  id: PaymentMethod;
  selected: boolean;
  onClick: (id: PaymentMethod) => void;
}

const DepositGuide: React.FC<{ method: PaymentMethod; lang: Language }> = ({
  method,
  lang,
}) => {
  const t = createTranslator(lang);
  const ussdCodes: Record<PaymentMethod, string> = {
    telebirr: "*127#",
    cbe: "*847#",
  };

  const appNames: Record<PaymentMethod, string> = {
    telebirr: "Telebirr Super App",
    cbe: "CBE Birr App",
  };

  const methodName = method === "cbe" ? "CBE Birr" : "Telebirr";

  return (
    <div className="space-y-4 mb-6 text-left">
      <div className="flex items-center gap-3 mb-2">
        <div className="w-8 h-8 rounded-full bg-hb-gold/20 flex items-center justify-center text-hb-gold font-black text-xs border border-hb-gold/30 shrink-0">
          1
        </div>
        <p className="text-[12px] font-bold text-white uppercase tracking-wider">
          {t("stepChooseWallet", { method: methodName })}
        </p>
      </div>

      <div className="flex items-center gap-3 mb-2">
        <div className="w-8 h-8 rounded-full bg-hb-gold/20 flex items-center justify-center text-hb-gold font-black text-xs border border-hb-gold/30 shrink-0">
          2
        </div>
        <p className="text-[12px] font-bold text-white uppercase tracking-wider">
          {t("stepCopyNumber")}
        </p>
      </div>

      <div className="flex items-center gap-3 mb-2">
        <div className="w-8 h-8 rounded-full bg-hb-gold/20 flex items-center justify-center text-hb-gold font-black text-xs border border-hb-gold/30 shrink-0">
          3
        </div>
        <div className="flex flex-col">
          <p className="text-[12px] font-bold text-white uppercase tracking-wider">
            {t("stepPayUssd", { code: ussdCodes[method] })}
          </p>
          <p className="text-[10px] text-hb-gold font-black uppercase tracking-widest italic mt-0.5">
            {t("orApp", { app: appNames[method] })}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3 mb-2">
        <div className="w-8 h-8 rounded-full bg-hb-gold/20 flex items-center justify-center text-hb-gold font-black text-xs border border-hb-gold/30 shrink-0">
          4
        </div>
        <p className="text-[12px] font-bold text-white uppercase tracking-wider">
          {t("stepSubmitRef")}
        </p>
      </div>
    </div>
  );
};

const MethodButton: React.FC<MethodButtonProps> = ({
  id,
  selected,
  onClick,
}) => {
  const isSelectedStyle = selected
    ? "border-hb-gold ring-2 ring-hb-gold/40 bg-[#121212] shadow-[0_6px_20px_rgba(255,215,0,0.18)]"
    : "border-hb-border bg-[#121212] hover:border-hb-muted opacity-70 hover:opacity-100";

  return (
    <button
      type="button"
      onClick={() => onClick(id)}
      className={`relative h-16 rounded-2xl border-2 transition-all active:scale-95 flex items-center justify-center px-4 overflow-hidden cursor-pointer ${isSelectedStyle}`}
    >
      {id === "telebirr" ? (
        <span className="text-[19px] font-black tracking-tight italic select-none">
          <span className="text-sky-400">tele</span>
          <span className="text-emerald-400">birr</span>
        </span>
      ) : (
        <span className="text-[18px] font-black tracking-tight uppercase select-none">
          <span className="text-fuchsia-400">CBE</span>{" "}
          <span className="text-amber-300">Birr</span>
        </span>
      )}
      {selected && (
        <div className="absolute top-1.5 right-1.5 w-4 h-4 bg-hb-gold rounded-full flex items-center justify-center shadow-md">
          <i className="fas fa-check text-[8px] text-hb-blueblack"></i>
        </div>
      )}
    </button>
  );
};

const WalletView: React.FC<WalletViewProps> = ({
  user,
  setUser,
  lang,
  syncedTransactions = [],
  syncedWithdrawalWindow = null,
  onSyncNow,
}) => {
  const t = createTranslator(lang);
  const [activeTab, setActiveTab] = useState<
    "deposit" | "withdraw" | "transfer" | "bonus"
  >("deposit");
  const [amount, setAmount] = useState("");
  const [refId, setRefId] = useState("");
  const [selectedMethod, setSelectedMethod] =
    useState<PaymentMethod>("telebirr");
  const [recipientUsername, setRecipientUsername] = useState("");
  const [verifiedRecipient, setVerifiedRecipient] = useState<{
    username: string;
    maskedPhone: string;
    verified: boolean;
  } | null>(null);
  const [verifyingRecipient, setVerifyingRecipient] = useState(false);
  const [recipientLookupError, setRecipientLookupError] = useState<string | null>(null);
  const [accountNumber, setAccountNumber] = useState("");
  const [accountHolder, setAccountHolder] = useState("");
  const [loading, setLoading] = useState(false);
  const [inviteCodeInput, setInviteCodeInput] = useState("");
  const [applyingInvite, setApplyingInvite] = useState(false);
  const [withdrawMethod, setWithdrawMethod] = useState<PaymentMethod>("telebirr");
  const [walletNotice, setWalletNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [localOptimisticTxs, setLocalOptimisticTxs] = useState<Transaction[]>([]);
  const [windowNow, setWindowNow] = useState<Date>(() => new Date());
  const [fetchedWindow, setFetchedWindow] = useState<WithdrawalWindowInfo | null>(null);

  const showWalletNotice = (type: "success" | "error", text: string) => {
    setWalletNotice({ type, text });
  };

  useEffect(() => {
    void onSyncNow?.();
  }, [onSyncNow]);

  useEffect(() => {
    let active = true;
    const loadWindowStatus = async () => {
      try {
        const res = await fetch("/api/wallet/withdrawal-window");
        if (!res.ok) return;
        const data = await safeReadJson<{ withdrawalWindow?: WithdrawalWindowInfo }>(res);
        if (active && data.withdrawalWindow) {
          setFetchedWindow(data.withdrawalWindow);
        }
      } catch {
        // Ignore transient network errors
      }
    };
    void loadWindowStatus();
    const tickTimer = window.setInterval(() => {
      setWindowNow(new Date());
    }, 10000);
    const syncTimer = window.setInterval(() => {
      void loadWindowStatus();
    }, 20000);
    return () => {
      active = false;
      clearInterval(tickTimer);
      clearInterval(syncTimer);
    };
  }, [activeTab]);

  useEffect(() => {
    setAmount("");
    setRefId("");
    setRecipientUsername("");
    setVerifiedRecipient(null);
    setRecipientLookupError(null);
    setAccountNumber(user.phone || user.mobile || "");
    setAccountHolder(user.username || "");
  }, [activeTab, user.phone, user.mobile, user.username]);

  // Authoritative server transactions take priority; strictly filter out admin adjustments & internal entries
  // The player history only ever shows genuine player deposits, withdrawals, transfers, and invite/referral bonuses
  const isPlayerFacingTransaction = React.useCallback((tx: Transaction): boolean => {
    if (!tx) return false;
    const meta = (tx.metadata || {}) as Record<string, unknown>;

    // Hide if flagged as admin adjustment or internal only
    if (meta.adminAdjusted || meta.internalOnly) return false;

    // Hide if provider includes Admin
    const provider = String(
      tx.payment_provider || meta.provider || meta.method || meta.bank || "",
    ).toLowerCase();
    if (provider.includes("admin")) return false;

    // Hide if type is admin_adjustment
    const txType = String(tx.type || "").toLowerCase();
    if (txType === "admin_adjustment" || txType.includes("admin")) return false;

    // Hide if reason mentions admin manual adjustment
    const reason = String(meta.reason || tx.reconciliation_note || "").toLowerCase();
    if (
      reason.includes("admin adjustment") ||
      reason.includes("admin manual") ||
      reason.includes("admin bonus")
    ) {
      return false;
    }

    // Only permit genuine player transaction categories
    const allowed = new Set([
      "deposit",
      "withdraw",
      "withdrawal",
      "transfer",
      "bonus",
      "referral_bonus",
      "game_reward",
    ]);
    return allowed.has(txType);
  }, []);

  useEffect(() => {
    setLocalOptimisticTxs([]);
  }, [syncedTransactions]);

  const mergedTransactions: Transaction[] = React.useMemo(() => {
    const rawList = (() => {
      if (syncedTransactions.length === 0) return localOptimisticTxs;
      const serverIds = new Set(syncedTransactions.map((tx) => tx.id));
      const serverRefs = new Set(
        syncedTransactions
          .map((tx) => (tx.external_ref || tx.metadata?.refId || "").trim().toLowerCase())
          .filter(Boolean),
      );
      const remainingOptimistic = localOptimisticTxs.filter((opt) => {
        if (serverIds.has(opt.id)) return false;
        const optRef = (opt.external_ref || opt.metadata?.refId || "").trim().toLowerCase();
        if (optRef && serverRefs.has(optRef)) return false;
        return true;
      });
      return [...remainingOptimistic, ...syncedTransactions];
    })();

    return rawList.filter(isPlayerFacingTransaction);
  }, [syncedTransactions, localOptimisticTxs, isPlayerFacingTransaction]);

  const depositHistory = React.useMemo(
    () => mergedTransactions.filter((tx) => tx.type === "deposit"),
    [mergedTransactions],
  );
  const withdrawHistory = React.useMemo(
    () =>
      mergedTransactions.filter(
        (tx) => tx.type === "withdraw" || tx.type === "withdrawal",
      ),
    [mergedTransactions],
  );
  const transferHistory = React.useMemo(
    () => mergedTransactions.filter((tx) => tx.type === "transfer"),
    [mergedTransactions],
  );
  const bonusHistory = React.useMemo(() => {
    const bonuses = mergedTransactions.filter(
      (tx) =>
        tx.type === "bonus" ||
        tx.type === "referral_bonus" ||
        tx.type === "game_reward",
    );
    if (bonuses.length > 0) return bonuses;
    return [
      {
        id: "init_bonus",
        type: "bonus" as const,
        amount: APP_CONFIG.BONUS.NEW_USER_ETB,
        status: "completed" as const,
        created_at: new Date().toISOString(),
        metadata: { reason: "New User Welcome Bonus (25 ETB)" },
      },
    ];
  }, [mergedTransactions]);

  const handleVerifyRecipient = async () => {
    const trimmed = recipientUsername.trim();
    if (!trimmed) {
      setRecipientLookupError(t("usernameOrPhone"));
      setVerifiedRecipient(null);
      return;
    }

    setVerifyingRecipient(true);
    setRecipientLookupError(null);
    try {
      const res = await fetch("/api/transactions/lookup-recipient", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: trimmed,
          senderId: user.telegram_id,
        }),
      });
      const data = await safeReadJson<{
        error?: string;
        recipient?: {
          username: string;
          maskedPhone: string;
          verified: boolean;
        };
      }>(res);
      if (!res.ok) {
        setVerifiedRecipient(null);
        setRecipientLookupError(data.error || "Recipient not found");
        return;
      }
      setVerifiedRecipient(data.recipient || null);
    } catch {
      setVerifiedRecipient(null);
      setRecipientLookupError("Connection error");
    } finally {
      setVerifyingRecipient(false);
    }
  };

  const getDepositNumbers = () => {
    return APP_CONFIG.WALLET.DEPOSIT_PHONES.STANDARD;
  };

  const handleCopy = (num: string) => {
    navigator.clipboard.writeText(num);
    showWalletNotice("success", `${num} — ${t("copied")}`);
  };

  const activeScheduleSource = syncedWithdrawalWindow || fetchedWindow;
  const withdrawalWindow = getWithdrawalWindowInfo(windowNow, activeScheduleSource);

  const isWithdrawActive = () => withdrawalWindow.isOpen;

  const handleTransaction = async (
    type: "deposit" | "withdraw" | "transfer",
  ) => {
    setWalletNotice(null);
    const val = parseFloat(amount);
    if (!val || isNaN(val)) return showWalletNotice("error", t("required"));

    if (type === "deposit") {
      if (val < 30) return showWalletNotice("error", t("depositAmountMin"));
      if (!refId.trim()) return showWalletNotice("error", t("transactionId"));
    }

    if (type === "withdraw") {
      if (!isWithdrawActive()) {
        return showWalletNotice(
          "error",
          withdrawalWindow.mode === "closed"
            ? t("withdrawClosedAlways")
            : t("withdrawWindowClosed", {
                closedStart: withdrawalWindow.closedStartLabel,
                closedEnd: withdrawalWindow.closedEndLabel,
              }),
        );
      }
      if (val < APP_CONFIG.WALLET.MIN_WITHDRAWAL_ETB)
        return showWalletNotice("error", t("amountToWithdraw", { min: APP_CONFIG.WALLET.MIN_WITHDRAWAL_ETB }));
      if (!accountNumber || !accountHolder)
        return showWalletNotice("error", t("required"));
      if (!user.has_deposited) {
        return showWalletNotice("error", `${t("bonusWithdrawalRuleTitle")}: ${t("ruleStep1")} & ${t("ruleStep2")}`);
      }
      if ((user.games_won_after_deposit || 0) < APP_CONFIG.BONUS.MIN_WINS_AFTER_DEPOSIT) {
        return showWalletNotice("error", `${t("ruleStep2")} (${user.games_won_after_deposit || 0}/${APP_CONFIG.BONUS.MIN_WINS_AFTER_DEPOSIT})`);
      }
      if (user.balance < val) return showWalletNotice("error", t("insufficientFunds"));
    }

    if (type === "transfer") {
      if (val < 100) return showWalletNotice("error", t("transferSubtitle"));
      if (!recipientUsername.trim())
        return showWalletNotice("error", t("usernameOrPhone"));
      if (user.balance < val * 1.05) return showWalletNotice("error", t("insufficientFunds"));
    }

    setLoading(true);

    try {
      const providerName =
        type === "deposit"
          ? selectedMethod === "cbe"
            ? "CBE Birr"
            : "Telebirr"
          : type === "withdraw"
            ? withdrawMethod === "cbe"
              ? "CBE Birr"
              : "Telebirr"
            : "Platform Wallet";

      const response = await fetch("/api/transactions/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.telegram_id,
          amount: val,
          type,
          paymentProvider: providerName,
          externalRef: type === "deposit" ? refId.trim() : undefined,
          accountNumber: type === "withdraw" ? accountNumber.trim() : undefined,
          accountHolder: type === "withdraw" ? accountHolder.trim() : undefined,
          recipientUsername: recipientUsername.trim(),
          recipientIdentifier: recipientUsername.trim(),
          status: "pending",
        }),
      });

      const result = await safeReadJson<{
        error?: string;
        transaction?: { id?: string | number };
        recipientUsername?: string;
        recipientPhone?: string;
        balance?: number;
        feeAmount?: number;
        totalDeducted?: number;
        newBalance?: number;
      }>(response);
      if (!response.ok) throw new Error(result.error || "Transaction failed");

      const serverTxId = result.transaction?.id
        ? String(result.transaction.id)
        : Math.random().toString(36).slice(2, 11);

      if (type === "deposit") {
        setLocalOptimisticTxs((prev) => [
          {
            id: serverTxId,
            type,
            amount: val,
            status: "pending",
            payment_provider: providerName,
            external_ref: refId.trim(),
            created_at: new Date().toISOString(),
            metadata: { method: selectedMethod, provider: providerName, refId: refId.trim() },
          },
          ...prev,
        ]);
        showWalletNotice("success", `${t("pendingStatus")} — ${t("verifying")} (${refId.trim()})`);
      } else if (type === "withdraw") {
        setLocalOptimisticTxs((prev) => [
          {
            id: serverTxId,
            type: "withdrawal",
            amount: val,
            status: "pending",
            payment_provider: providerName,
            created_at: new Date().toISOString(),
            metadata: {
              bank: providerName,
              accountNumber: accountNumber.trim() || user.phone || user.mobile,
              accountHolder: accountHolder.trim(),
            },
          },
          ...prev,
        ]);
        setUser((prev) => ({
          ...prev,
          balance: typeof result.balance === "number" ? result.balance : prev.balance - val,
        }));
        showWalletNotice("success", `${t("pendingStatus")} — ${val} ${t("etb")} (${providerName})`);
      } else if (type === "transfer") {
        const fee = val * APP_CONFIG.WALLET.TRANSFER_FEE_PERCENT;
        const totalDeduction = val + fee;
        const resolvedUsername = result.recipientUsername || recipientUsername.trim();
        const resolvedPhone = result.recipientPhone;

        setLocalOptimisticTxs((prev) => [
          {
            id: serverTxId,
            type,
            amount: val,
            status: "pending",
            payment_provider: "Platform Wallet",
            created_at: new Date().toISOString(),
            recipient_username: resolvedUsername,
            metadata: resolvedPhone ? { recipientPhone: resolvedPhone } : undefined,
          },
          ...prev,
        ]);
        setUser((prev) => ({
          ...prev,
          balance:
            typeof result.balance === "number"
              ? result.balance
              : prev.balance - totalDeduction,
        }));
        setVerifiedRecipient(null);
        setRecipientLookupError(null);
        showWalletNotice(
          "success",
          `${t("pendingStatus")} — ${val} ${t("etb")} -> @${resolvedUsername}`,
        );
      }

      void onSyncNow?.();
    } catch (e: unknown) {
      console.error(e);
      const message = e instanceof Error ? e.message : String(e);
      showWalletNotice("error", message || "Transaction failed");
    }

    setAmount("");
    setRefId("");
    setRecipientUsername("");
    setAccountNumber("");
    setAccountHolder("");
    setLoading(false);
  };

  const transferValue = parseFloat(amount) || 0;
  const transferFee = transferValue * APP_CONFIG.WALLET.TRANSFER_FEE_PERCENT;
  const totalTransferDeduction = transferValue + transferFee;

  const typeLabelMap: Record<string, string> = {
    deposit: t("deposit"),
    withdraw: t("withdraw"),
    withdrawal: t("withdraw"),
    transfer: t("transfer"),
    bonus: t("bonus"),
    referral_bonus: t("bonus"),
    game_reward: t("bonus"),
  };

  const renderHistory = (history: Transaction[], typeKey: string) => {
    const localizedType = typeLabelMap[typeKey] || typeKey;
    if (history.length === 0) {
      return (
        <div className="mt-8 flex flex-col items-center justify-center py-10 opacity-30 border-2 border-dashed border-hb-border rounded-3xl">
          <i className="fas fa-history text-3xl mb-3"></i>
          <p className="text-[11px] font-bold uppercase tracking-widest">
            {t("noHistoryYet", { type: localizedType })}
          </p>
        </div>
      );
    }

    return (
      <div className="mt-8 space-y-4 animate-in fade-in slide-in-from-bottom-2 duration-500">
        <div className="flex items-center justify-between px-2">
          <div className="flex items-center gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-hb-gold animate-pulse"></div>
            <h3 className="text-[11px] font-black text-hb-muted uppercase tracking-[0.2em]">
              {t("recentHistory", { type: localizedType })}
            </h3>
          </div>
          <div className="h-[1px] flex-1 bg-gradient-to-r from-hb-border/50 to-transparent ml-4"></div>
        </div>
        <div className="space-y-3">
          {history.map((tx) => {
            const isPositive =
              tx.type === "deposit" ||
              tx.type === "bonus" ||
              tx.type === "referral_bonus" ||
              tx.type === "game_reward";
            const isNeutral = tx.type === "transfer";
            const isWithdraw = tx.type === "withdraw" || tx.type === "withdrawal";
            const statusColors: Record<string, string> = {
              pending: "bg-orange-500/10 text-orange-500 border-orange-500/10",
              completed:
                "bg-emerald-500/10 text-emerald-500 border-emerald-500/10",
              failed: "bg-red-500/10 text-red-500 border-red-500/10",
            };
            const statusIcons: Record<string, string> = {
              pending: "fa-hourglass-half",
              completed: "fa-check-double",
              failed: "fa-exclamation-triangle",
            };
            const providerLabel =
              tx.payment_provider || tx.metadata?.provider || tx.metadata?.bank || tx.metadata?.method;
            const refLabel = tx.external_ref || tx.metadata?.refId;

            return (
              <div key={tx.id} className="group relative overflow-hidden">
                <div className="bg-[#1A1A1A] border border-hb-border/80 p-4 rounded-2xl flex items-center justify-between transition-all duration-300 hover:border-hb-gold/40 hover:bg-[#202020] active:scale-[0.99] shadow-sm">
                  <div className="flex items-center gap-4 relative z-10 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center text-[18px] shadow-sm transition-transform duration-300 group-hover:scale-110 shrink-0 ${
                        isPositive
                          ? "bg-emerald-500/10 text-emerald-500"
                          : isNeutral
                            ? "bg-hb-blue/10 text-hb-blue"
                            : "bg-red-500/10 text-red-500"
                      }`}
                    >
                      <i
                        className={`fas ${
                          tx.type === "deposit"
                            ? "fa-arrow-trend-up"
                            : isWithdraw
                              ? "fa-arrow-trend-down"
                              : isPositive
                                ? "fa-gift"
                                : "fa-right-left"
                        }`}
                      ></i>
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                        <span className="text-[14px] font-bold text-white tracking-tight">
                          {tx.type === "bonus" ||
                          tx.type === "referral_bonus" ||
                          tx.type === "game_reward"
                            ? tx.metadata?.reason || t("bonus")
                            : typeLabelMap[tx.type] || tx.type}
                        </span>
                        <span
                          className={`text-[8px] px-1.5 py-0.5 rounded-md border font-black uppercase flex items-center gap-1 leading-none ${statusColors[tx.status] || statusColors.pending}`}
                        >
                          <i
                            className={`fas ${statusIcons[tx.status] || statusIcons.pending} text-[7px]`}
                          ></i>
                          {tx.status === "completed"
                            ? t("done")
                            : tx.status === "failed"
                              ? t("failedStatus")
                              : t("pendingStatus")}
                        </span>
                      </div>
                      <div className="text-[11px] text-hb-muted font-medium flex items-center gap-1.5 flex-wrap">
                        <span className="opacity-80">
                          {new Date(tx.created_at).toLocaleDateString(
                            undefined,
                            { month: "short", day: "numeric" },
                          )}
                        </span>
                        <span className="w-1 h-1 rounded-full bg-hb-border"></span>
                        <span className="opacity-80">
                          {new Date(tx.created_at).toLocaleTimeString(
                            undefined,
                            { hour: "2-digit", minute: "2-digit" },
                          )}
                        </span>
                        {providerLabel && (
                          <>
                            <span className="w-1 h-1 rounded-full bg-hb-border"></span>
                            <span className="text-hb-gold/80 font-bold uppercase text-[10px]">
                              {providerLabel}
                            </span>
                          </>
                        )}
                        {tx.recipient_username && (
                          <>
                            <span className="w-1 h-1 rounded-full bg-hb-border"></span>
                            <span className="text-hb-gold/60">
                              @{tx.recipient_username}
                            </span>
                          </>
                        )}
                      </div>
                      {refLabel && (
                        <div className="text-[9px] text-hb-muted/70 mt-0.5 font-mono truncate">
                          Ref: {refLabel}
                        </div>
                      )}
                      {tx.type === "transfer" && tx.metadata?.recipientPhone && (
                        <div className="text-[9px] text-hb-muted/60 mt-0.5 font-mono">
                          {t("verified")}: {tx.metadata.recipientPhone}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="text-right relative z-10 shrink-0 pl-2">
                    <div
                      className={`text-[17px] font-black tracking-tight ${isPositive ? "text-emerald-500" : "text-white"}`}
                    >
                      {isPositive ? "+" : "-"}
                      {tx.amount.toLocaleString()}
                    </div>
                    <div className="text-[9px] font-bold text-hb-muted uppercase tracking-wider opacity-60">
                      {t("etb")}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="p-5">
      {(() => {
        const referralId = getUserReferralId(user);
        const inviteLink = buildInviteLink(referralId);
        return (
          <div className="bg-hb-gold rounded-[24px] p-6 mb-6 shadow-lg shadow-hb-gold/10 relative overflow-hidden group">
            <div className="relative z-10">
              <div className="flex items-center justify-between gap-2 mb-1">
                <h3 className="text-hb-blueblack font-black text-lg italic tracking-tighter uppercase">
                  {t("referAndEarnBonus")}
                </h3>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(referralId);
                    alert(`ID ${referralId} — ${t("copied")}`);
                  }}
                  className="bg-hb-blueblack text-hb-gold px-3 py-1 rounded-lg text-[10px] font-black font-mono tracking-widest active:scale-95 transition-transform"
                >
                  ID: {referralId}
                </button>
              </div>
              <p className="text-hb-blueblack/75 text-[10px] font-bold uppercase tracking-widest mb-4">
                {t("inviteFriendsGetBonus", {
                  amount: APP_CONFIG.BONUS.INVITE_BONUS_ETB,
                })}
              </p>

              <div className="flex gap-2">
                <div className="flex-1 bg-hb-blueblack/5 border border-hb-blueblack/10 rounded-xl px-4 flex items-center overflow-hidden h-12">
                  <span className="text-hb-blueblack/70 text-[9px] font-mono font-bold truncate">
                    {inviteLink}
                  </span>
                </div>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(inviteLink);
                    alert(t("copied"));
                  }}
                  className="bg-hb-blueblack text-white px-4 h-12 rounded-xl text-[10px] font-black uppercase tracking-widest active:scale-95 transition-transform"
                >
                  {t("copy")}
                </button>
              </div>
            </div>
            <i className="fas fa-gift absolute -right-4 -bottom-4 text-hb-blueblack/10 text-[6rem] rotate-12 group-hover:rotate-0 transition-transform duration-500"></i>
          </div>
        );
      })()}

      <div className="bg-gradient-to-br from-[#1A1A1A] to-black border border-hb-border p-8 rounded-[24px] text-white mb-6 shadow-xl relative overflow-hidden">
        <div className="relative z-10">
          <p className="text-[11px] font-bold uppercase opacity-60 mb-1.5 tracking-widest text-hb-muted">
            {t("availableBalance")}
          </p>
          <h2 className="text-[32px] font-black mb-4 text-hb-gold drop-shadow-sm leading-none">
            {user.balance.toLocaleString()}{" "}
            <span className="text-[16px] opacity-70 font-bold text-white">
              {t("etb")}
            </span>
          </h2>
          <div className="flex flex-wrap gap-2">
            <div className="px-3 py-1 bg-hb-gold/10 rounded-lg text-[10px] font-bold uppercase border border-hb-gold/20 text-hb-gold">
              {t("securedVault")}
            </div>
            <div className="px-3 py-1 bg-white/5 rounded-lg text-[10px] font-bold uppercase border border-white/5 text-hb-muted">
              {t("verifiedPlayer")}
            </div>
          </div>
        </div>
        <i className="fas fa-wallet absolute -right-6 -bottom-6 text-hb-gold/10 text-[9rem] -rotate-12"></i>
      </div>

      {walletNotice && (
        <div
          className={`mb-5 px-4 py-3 rounded-2xl border text-xs font-bold flex items-center justify-between gap-2 ${
            walletNotice.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
              : "bg-red-500/10 border-red-500/30 text-red-400"
          }`}
        >
          <span>{walletNotice.text}</span>
          <button
            type="button"
            onClick={() => setWalletNotice(null)}
            className="opacity-70 hover:opacity-100 px-1"
          >
            <i className="fas fa-times"></i>
          </button>
        </div>
      )}

      <div className="flex bg-hb-surface border border-hb-border p-1.5 rounded-2xl mb-8 overflow-x-auto gap-1 no-scrollbar">
        {(["deposit", "withdraw", "transfer", "bonus"] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`flex-1 min-w-[80px] py-3 rounded-xl text-[10px] font-black uppercase transition-all ${activeTab === tab ? "bg-hb-gold text-hb-blueblack shadow-md" : "text-hb-muted hover:text-white"}`}
          >
            {t(tab)}
          </button>
        ))}
      </div>

      {activeTab === "deposit" && (
        <div className="space-y-6">
          <div className="flex flex-col gap-2.5">
            <span className="text-[10px] font-black uppercase text-hb-muted tracking-widest ml-1">
              {t("paymentProvider")}
            </span>

            <div className="grid grid-cols-2 gap-3">
              <MethodButton
                id="telebirr"
                selected={selectedMethod === "telebirr"}
                onClick={setSelectedMethod}
              />
              <MethodButton
                id="cbe"
                selected={selectedMethod === "cbe"}
                onClick={setSelectedMethod}
              />
            </div>
          </div>

          <div className="bg-hb-surface p-7 rounded-[24px] border border-hb-border shadow-sm space-y-6">
            <div className="text-center space-y-3">
              <div className="flex items-center justify-center gap-2 mb-4">
                <h3 className="font-black text-white text-[18px] uppercase tracking-tight italic">
                  {t("depositSteps")}
                </h3>
              </div>

              <DepositGuide method={selectedMethod} lang={lang} />

              <div className="bg-hb-gold/5 border border-hb-gold/10 p-4 rounded-2xl space-y-3">
                <p className="text-[10px] text-hb-gold font-black uppercase tracking-[0.2em] mb-1">
                  {t("copyPayoutNumber")}
                </p>
                {getDepositNumbers().map((num) => (
                  <div
                    key={num}
                    className="bg-black/40 border border-white/5 py-4 px-6 rounded-2xl flex items-center justify-between group hover:border-hb-gold/30 transition-colors"
                  >
                    <div className="text-left">
                      <span className="text-[19px] font-black text-hb-gold tracking-widest font-mono block leading-none">
                        {num}
                      </span>
                    </div>
                    <button
                      onClick={() => handleCopy(num)}
                      className="flex items-center gap-2 px-4 py-2 bg-hb-gold text-hb-blueblack rounded-xl font-black text-[10px] uppercase tracking-widest active:scale-95 transition-all shadow-lg hover:brightness-110"
                    >
                      <i className="fas fa-copy"></i>
                      {t("copy")}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-4 pt-4 border-t border-hb-border/50">
              <h3 className="font-bold text-white text-[16px] uppercase tracking-tight text-center">
                {t("verifyPayment")}
              </h3>
              <div className="space-y-1.5">
                <label className="text-[12px] font-bold text-hb-muted ml-1 uppercase tracking-tighter italic">
                  {t("depositAmountMin")}
                </label>
                <input
                  type="number"
                  placeholder="500"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full input-human shadow-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[12px] font-bold text-hb-muted ml-1 uppercase tracking-tighter italic">
                  {t("transactionId")}
                </label>
                <input
                  type="text"
                  placeholder="Ref / ID"
                  value={refId}
                  onChange={(e) => setRefId(e.target.value)}
                  className="w-full input-human shadow-sm"
                />
              </div>

              <button
                onClick={() => handleTransaction("deposit")}
                disabled={loading}
                className="w-full h-[54px] bg-hb-gold text-hb-blueblack font-bold rounded-xl text-[14px] uppercase shadow-lg active:scale-[0.98] mt-4 flex items-center justify-center gap-2 transition-all hover:brightness-110 disabled:opacity-50"
              >
                {loading ? (
                  <i className="fas fa-spinner fa-spin"></i>
                ) : (
                  <i className="fas fa-check-circle"></i>
                )}
                {loading ? t("verifying") : t("submitDeposit")}
              </button>
            </div>
          </div>

          {renderHistory(depositHistory, "deposit")}
        </div>
      )}

      {activeTab === "withdraw" && (
        <div className="space-y-6">
          <div className="flex flex-col gap-2.5">
            <span className="text-[10px] font-black uppercase text-hb-muted tracking-widest ml-1">
              {t("paymentProvider")}
            </span>

            <div className="grid grid-cols-2 gap-3">
              <MethodButton
                id="telebirr"
                selected={withdrawMethod === "telebirr"}
                onClick={setWithdrawMethod}
              />
              <MethodButton
                id="cbe"
                selected={withdrawMethod === "cbe"}
                onClick={setWithdrawMethod}
              />
            </div>
          </div>

          <div className="bg-hb-surface p-7 rounded-[24px] border border-hb-border shadow-sm space-y-6">
            <div className="text-center">
              <h3 className="font-bold text-white text-[18px] mb-1 italic uppercase tracking-tighter">
                {t("withdrawVia", {
                  method: withdrawMethod === "cbe" ? "CBE Birr" : "Telebirr",
                })}
              </h3>
              <p className="text-[12px] text-hb-muted font-medium">
                {withdrawalWindow.mode === "closed"
                  ? t("withdrawClosedAlways")
                  : t("windowHours", {
                      start: withdrawalWindow.startLabel,
                      end: withdrawalWindow.endLabel,
                    })}
              </p>
            </div>

            {!isWithdrawActive() && (
              <div className="p-3.5 bg-red-500/10 border border-red-500/30 rounded-2xl text-center space-y-1">
                <div className="text-[11px] font-black uppercase tracking-wider text-red-400 flex items-center justify-center gap-1.5">
                  <i className="fas fa-lock"></i>
                  <span>{t("withdrawClosedButton")}</span>
                </div>
                <p className="text-[11px] text-red-300 font-semibold leading-snug">
                  {withdrawalWindow.mode === "closed"
                    ? t("withdrawClosedAlways")
                    : t("withdrawWindowClosed", {
                        closedStart: withdrawalWindow.closedStartLabel,
                        closedEnd: withdrawalWindow.closedEndLabel,
                      })}
                </p>
                <p className="text-[10px] text-red-400/80 font-mono">
                  {withdrawalWindow.currentTimeLabel}
                </p>
              </div>
            )}

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[12px] font-bold text-hb-muted ml-1 uppercase tracking-tighter italic">
                  {t("amountToWithdraw", { min: APP_CONFIG.WALLET.MIN_WITHDRAWAL_ETB })}
                </label>
                {!isWithdrawActive() ? (
                  <div
                    aria-disabled="true"
                    className="w-full min-h-[54px] px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-[12px] font-bold flex items-center justify-between gap-2 cursor-not-allowed select-none"
                  >
                    <span className="leading-snug">
                      {withdrawalWindow.mode === "closed"
                        ? t("withdrawBoxClosedAlways")
                        : t("withdrawBoxClosedSchedule", {
                            closedStart: withdrawalWindow.closedStartLabel,
                            closedEnd: withdrawalWindow.closedEndLabel,
                          })}
                    </span>
                    <i className="fas fa-lock text-red-400 text-xs shrink-0"></i>
                  </div>
                ) : (
                  <input
                    type="number"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00 ETB"
                    className="w-full input-human shadow-sm"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-[12px] font-bold text-hb-muted ml-1 uppercase tracking-tighter italic">
                  {t("payoutMobileSynced")}
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={user.phone || user.mobile || ""}
                    placeholder={t("notSetTapToAdd")}
                    readOnly
                    className="w-full input-human opacity-70 bg-white/5 border-dashed cursor-not-allowed"
                  />
                  <div className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center gap-1.5 bg-hb-gold/10 px-2 py-1 rounded-md border border-hb-gold/20">
                    <i className="fas fa-lock text-hb-gold text-[10px]"></i>
                    <span className="text-[9px] font-black text-hb-gold uppercase tracking-widest">
                      {user.phone || user.mobile ? t("verified") : t("required")}
                    </span>
                  </div>
                </div>
                <p className="text-[9px] text-hb-muted/60 mt-1 ml-1 uppercase font-bold tracking-widest italic">
                  {user.phone || user.mobile
                    ? t("withdrawRegisteredOnly")
                    : t("addPhoneInProfileHint")}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-[12px] font-bold text-hb-muted ml-1 uppercase tracking-tighter italic">
                  {t("accountName")}
                </label>
                <input
                  type="text"
                  value={user.username || ""}
                  readOnly
                  className="w-full input-human opacity-70 bg-white/5 border-dashed cursor-not-allowed"
                />
              </div>

              <button
                onClick={() => handleTransaction("withdraw")}
                disabled={!isWithdrawActive() || loading}
                className={`w-full h-[54px] font-bold rounded-xl text-[14px] uppercase shadow-lg active:scale-[0.98] transition-all mt-4 flex items-center justify-center gap-2 ${
                  !isWithdrawActive()
                    ? "bg-red-500/15 text-red-400 border border-red-500/30 cursor-not-allowed"
                    : "bg-hb-gold text-hb-blueblack disabled:opacity-40"
                }`}
              >
                {loading ? (
                  <i className="fas fa-spinner fa-spin"></i>
                ) : !isWithdrawActive() ? (
                  <i className="fas fa-lock"></i>
                ) : (
                  <i className="fas fa-arrow-down-to-bracket"></i>
                )}
                {loading
                  ? t("processing")
                  : !isWithdrawActive()
                    ? t("withdrawClosedButton")
                    : !user.has_deposited ||
                        (user.games_won_after_deposit || 0) <
                          APP_CONFIG.BONUS.MIN_WINS_AFTER_DEPOSIT
                      ? t("lockedDepositAndWin2")
                      : t("withdrawToMethod", {
                          method: withdrawMethod === "cbe" ? "CBE Birr" : "Telebirr",
                        })}
              </button>

              <div className="mt-4 p-4 bg-[#121212] rounded-2xl border border-hb-border/50 space-y-2.5">
                <p className="text-[10px] text-hb-muted font-black uppercase tracking-widest text-center">
                  {t("bonusWithdrawalRuleTitle")}
                </p>
                <div className="flex flex-col gap-2">
                  <div
                    className={`flex items-center justify-between px-3 py-2 rounded-lg border ${
                      user.has_deposited
                        ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                        : "bg-hb-gold/5 border-hb-gold/15 text-hb-gold"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <i
                        className={`fas ${
                          user.has_deposited ? "fa-check-circle" : "fa-wallet"
                        } text-[10px]`}
                      ></i>
                      <p className="text-[10px] font-bold">{t("ruleStep1")}</p>
                    </div>
                    <span className="text-[9px] font-black uppercase">
                      {user.has_deposited ? t("done") : t("required")}
                    </span>
                  </div>
                  <div
                    className={`flex items-center justify-between px-3 py-2 rounded-lg border ${
                      user.has_deposited &&
                      (user.games_won_after_deposit || 0) >=
                        APP_CONFIG.BONUS.MIN_WINS_AFTER_DEPOSIT
                        ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                        : "bg-hb-gold/5 border-hb-gold/15 text-hb-gold"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <i
                        className={`fas ${
                          user.has_deposited &&
                          (user.games_won_after_deposit || 0) >=
                            APP_CONFIG.BONUS.MIN_WINS_AFTER_DEPOSIT
                            ? "fa-check-circle"
                            : "fa-trophy"
                        } text-[10px]`}
                      ></i>
                      <p className="text-[10px] font-bold">{t("ruleStep2")}</p>
                    </div>
                    <span className="text-[9px] font-black uppercase tabular-nums">
                      {Math.min(
                        user.games_won_after_deposit || 0,
                        APP_CONFIG.BONUS.MIN_WINS_AFTER_DEPOSIT,
                      )}
                      /{APP_CONFIG.BONUS.MIN_WINS_AFTER_DEPOSIT}
                    </span>
                  </div>
                </div>
              </div>

              {!isWithdrawActive() && (
                <div className="mt-4 p-3 bg-red-500/10 border border-red-500/20 rounded-xl">
                  <p className="text-[10px] text-red-500 font-bold text-center italic leading-tight">
                    {withdrawalWindow.mode === "closed"
                      ? t("withdrawClosedAlways")
                      : t("withdrawWindowClosed", {
                          closedStart: withdrawalWindow.closedStartLabel,
                          closedEnd: withdrawalWindow.closedEndLabel,
                        })}
                  </p>
                </div>
              )}
            </div>

            {renderHistory(withdrawHistory, "withdraw")}
          </div>
        </div>
      )}

      {activeTab === "transfer" && (
        <div className="bg-hb-surface p-7 rounded-[24px] border border-hb-border shadow-sm space-y-6">
          <div className="text-center">
            <h3 className="font-bold text-white text-[18px] mb-1 italic">
              {t("sendMoney")}
            </h3>
            <p className="text-[12px] text-hb-muted font-medium">
              {t("transferSubtitle")}
            </p>
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between ml-1">
                <label className="text-[13px] font-bold text-hb-muted">
                  {t("usernameOrPhone")}
                </label>
                <span className="text-[9px] font-black uppercase text-hb-gold/80 tracking-widest">
                  +251 / 09...
                </span>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={recipientUsername}
                  onChange={(e) => {
                    setRecipientUsername(e.target.value);
                    if (verifiedRecipient) setVerifiedRecipient(null);
                    if (recipientLookupError) setRecipientLookupError(null);
                  }}
                  placeholder="BingoKing / 0922334455"
                  className="flex-1 input-human"
                />
                <button
                  type="button"
                  onClick={handleVerifyRecipient}
                  disabled={verifyingRecipient || !recipientUsername.trim()}
                  className="px-4 h-[50px] bg-hb-gold/15 border border-hb-gold/30 text-hb-gold rounded-xl text-[11px] font-black uppercase tracking-wider hover:bg-hb-gold hover:text-hb-blueblack transition-all disabled:opacity-40"
                >
                  {verifyingRecipient ? (
                    <i className="fas fa-spinner fa-spin"></i>
                  ) : (
                    t("verifyBtn")
                  )}
                </button>
              </div>
              {verifiedRecipient && (
                <div className="mt-2 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3.5 py-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <i className="fas fa-check-circle text-emerald-500 text-xs"></i>
                    <span className="text-[11px] font-black text-white">
                      @{verifiedRecipient.username}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono font-bold text-emerald-400">
                    {t("verified")} • {verifiedRecipient.maskedPhone}
                  </span>
                </div>
              )}
              {recipientLookupError && (
                <div className="mt-2 bg-red-500/10 border border-red-500/25 rounded-xl px-3.5 py-2 flex items-center gap-2">
                  <i className="fas fa-exclamation-circle text-red-500 text-xs"></i>
                  <span className="text-[11px] font-bold text-red-400">
                    {recipientLookupError}
                  </span>
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <label className="text-[13px] font-bold text-hb-muted ml-1">
                {t("amountToSend")}
              </label>
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00 ETB"
                className="w-full input-human"
              />
            </div>

            {transferValue > 0 && (
              <div className="bg-[#121212] p-4 rounded-xl border border-hb-border text-[12px] animate-in fade-in slide-in-from-top-1">
                <div className="flex justify-between mb-2">
                  <span className="text-hb-muted font-bold">
                    {t("transferAmount")}
                  </span>
                  <span className="font-bold text-white">
                    {transferValue.toFixed(2)} {t("etb")}
                  </span>
                </div>
                <div className="flex justify-between mb-2 text-hb-gold">
                  <span className="font-bold">{t("fee5Percent")}</span>
                  <span className="font-bold">
                    +{transferFee.toFixed(2)} {t("etb")}
                  </span>
                </div>
                <div className="flex justify-between pt-3 border-t border-hb-border/50 font-black text-white text-[14px]">
                  <span>{t("totalDeductible")}</span>
                  <span>
                    {totalTransferDeduction.toFixed(2)} {t("etb")}
                  </span>
                </div>
              </div>
            )}

            <button
              onClick={() => handleTransaction("transfer")}
              disabled={user.balance < totalTransferDeduction || loading}
              className="w-full h-[54px] bg-hb-gold text-hb-blueblack font-bold rounded-xl text-[14px] uppercase shadow-lg active:scale-[0.98] transition-all mt-4 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {loading && <i className="fas fa-spinner fa-spin"></i>}
              {user.balance < totalTransferDeduction
                ? t("insufficientFunds")
                : t("sendMoney")}
            </button>
          </div>

          {renderHistory(transferHistory, "transfer")}
        </div>
      )}

      {activeTab === "bonus" && (
        <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-5">
          <div className="bg-hb-surface p-7 rounded-[24px] border border-hb-border shadow-sm flex items-center justify-between">
            <div>
              <h3 className="text-white font-black text-sm italic uppercase tracking-widest">
                {t("bonusWallet")}
              </h3>
              <p className="text-hb-muted text-[10px] font-bold">
                {t("bonusWalletSub", {
                  newAmt: APP_CONFIG.BONUS.NEW_USER_ETB,
                  invAmt: APP_CONFIG.BONUS.INVITE_BONUS_ETB,
                })}
              </p>
            </div>
            <div className="text-right">
              <div className="flex items-center gap-1.5 justify-end">
                <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></div>
                <span className="text-[10px] font-black uppercase text-emerald-500 tracking-widest">
                  {t("bonusBalance")}
                </span>
              </div>
              <span className="text-xl font-black text-hb-gold italic">
                {(user.bonus_balance || 0).toLocaleString()} {t("etb")}
              </span>
            </div>
          </div>

          {!user.referrer_id && (
            <div className="bg-hb-surface p-6 rounded-[24px] border border-hb-gold/30 shadow-sm space-y-3">
              <div>
                <h4 className="text-xs font-black uppercase text-hb-gold tracking-wider">
                  {t("enterInviteCodeTitle")}
                </h4>
                <p className="text-[11px] text-hb-muted font-medium mt-0.5">
                  {t("enterInviteCodeDesc", {
                    amount: APP_CONFIG.BONUS.INVITE_BONUS_ETB,
                  })}
                </p>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={5}
                  value={inviteCodeInput}
                  onChange={(e) =>
                    setInviteCodeInput(e.target.value.replace(/\D/g, ""))
                  }
                  placeholder="59382"
                  className="flex-1 input-human font-mono tracking-widest"
                />
                <button
                  type="button"
                  disabled={applyingInvite || inviteCodeInput.trim().length !== 5}
                  onClick={async () => {
                    setApplyingInvite(true);
                    try {
                      const res = await fetch("/api/referrals/apply", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          userId: user.telegram_id || user.id,
                          referralCode: inviteCodeInput.trim(),
                        }),
                      });
                      const data = await safeReadJson<{
                        error?: string;
                        bonus_balance?: number;
                        referrer_id?: number;
                        referrerUsername?: string;
                      }>(res);
                      if (!res.ok) {
                        showWalletNotice("error", data.error || "Could not apply invitation code");
                        return;
                      }
                      setUser((prev) => ({
                        ...prev,
                        bonus_balance:
                          typeof data.bonus_balance === "number"
                            ? data.bonus_balance
                            : prev.bonus_balance +
                              APP_CONFIG.BONUS.INVITE_BONUS_ETB,
                        referrer_id: data.referrer_id,
                      }));
                      setLocalOptimisticTxs((prev) => [
                        {
                          id: `invite_${Date.now()}`,
                          type: "bonus",
                          amount: APP_CONFIG.BONUS.INVITE_BONUS_ETB,
                          status: "completed",
                          created_at: new Date().toISOString(),
                          metadata: {
                            reason: `${t("bonus")} (${data.referrerUsername || inviteCodeInput.trim()})`,
                          },
                        },
                        ...prev,
                      ]);
                      setInviteCodeInput("");
                      showWalletNotice("success", `+${APP_CONFIG.BONUS.INVITE_BONUS_ETB} ${t("etb")}!`);
                      void onSyncNow?.();
                    } catch {
                      showWalletNotice("error", "Failed to apply invitation code.");
                    } finally {
                      setApplyingInvite(false);
                    }
                  }}
                  className="px-5 h-[50px] bg-hb-gold text-hb-blueblack rounded-xl font-black text-[11px] uppercase tracking-wider active:scale-95 transition-all disabled:opacity-40"
                >
                  {applyingInvite
                    ? "..."
                    : t("claimInviteBtn", {
                        amount: APP_CONFIG.BONUS.INVITE_BONUS_ETB,
                      })}
                </button>
              </div>
            </div>
          )}

          {renderHistory(bonusHistory, "bonus")}
        </div>
      )}
    </div>
  );
};

export default WalletView;
