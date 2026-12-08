"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  Copy,
  Download,
  KeyRound,
  ShieldAlert,
} from "lucide-react";
import { McLogo } from "@/components/BrandAndAvatar";
import {
  apiFetch,
  formatAccountCodeInput,
  getDeviceId,
  setSessionToken,
} from "@/lib/client-utils";
import type { InviteCodeMeta, PublicUser } from "@/lib/types";

interface IssuedAccountState {
  user: PublicUser;
  sessionToken: string;
  inviteCodeMeta: InviteCodeMeta | null;
  code: string;
}

export function AuthScreen({
  initialTab = "register",
  initialLoginUsername = "",
  notice = null,
  onAuthComplete,
}: {
  initialTab?: "register" | "login";
  initialLoginUsername?: string;
  notice?: string | null;
  onAuthComplete: (payload: {
    user: PublicUser;
    sessionToken: string;
    inviteCodeMeta?: InviteCodeMeta | null;
    migratedFromLegacy?: boolean;
  }) => void;
}) {
  const [tab, setTab] = useState<"register" | "login">(initialTab);
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [invalidUsernameHint, setInvalidUsernameHint] = useState(false);
  const [deviceAccountCount, setDeviceAccountCount] = useState<number | null>(null);
  const [issued, setIssued] = useState<IssuedAccountState | null>(null);
  const [copied, setCopied] = useState(false);
  const [manualCopyHint, setManualCopyHint] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [loginUsername, setLoginUsername] = useState(initialLoginUsername);
  const [loginCode, setLoginCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const codeInputRef = useRef<HTMLInputElement | null>(null);
  const downloadingRef = useRef(false);

  function sanitizeUsername(raw: string, showHint = false): string {
    const stripped = raw.replace(/^@+/, "");
    if (showHint) {
      setInvalidUsernameHint(/[^a-zA-Z0-9_]/.test(stripped));
    }
    return stripped.replace(/[^a-zA-Z0-9_]/g, "").toLowerCase();
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const deviceId = getDeviceId();
      const res = await apiFetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName, username, deviceId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 403) setDeviceAccountCount(2);
        setError(data.error ?? "Не удалось создать аккаунт");
        return;
      }
      setDeviceAccountCount((prev) => Math.min(2, (prev ?? 0) + 1));
      if (!data.sessionToken || !data.user || !data.oneTimeInviteCode) {
        setError("Неполный ответ сервера. Попробуйте ещё раз.");
        return;
      }
      setSessionToken(data.sessionToken);
      setCopied(false);
      setManualCopyHint(false);
      setDownloaded(false);
      setIssued({
        user: data.user,
        sessionToken: data.sessionToken,
        inviteCodeMeta: data.inviteCodeMeta ?? null,
        code: data.oneTimeInviteCode,
      });
    } catch {
      setError("Ошибка сети. Попробуйте ещё раз.");
    } finally {
      setLoading(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: loginUsername, code: loginCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Неверный юзернейм или код");
        return;
      }
      setSessionToken(data.sessionToken);
      onAuthComplete({
        user: data.user,
        sessionToken: data.sessionToken,
        inviteCodeMeta: data.inviteCodeMeta ?? null,
        migratedFromLegacy: Boolean(data.migratedFromLegacy),
      });
    } catch {
      setError("Ошибка сети. Попробуйте ещё раз.");
    } finally {
      setLoading(false);
    }
  }

  function execCopyFallback(): boolean {
    const el = codeInputRef.current;
    if (!el) return false;
    try {
      el.focus();
      el.select();
      el.setSelectionRange(0, el.value.length);
      return document.execCommand("copy");
    } catch {
      return false;
    }
  }

  async function handleCopyCode() {
    if (!issued) return;
    setManualCopyHint(false);
    let ok = false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(issued.code);
        ok = true;
      } catch {
        ok = execCopyFallback();
      }
    } else {
      ok = execCopyFallback();
    }
    if (ok) {
      setCopied(true);
    } else {
      try {
        codeInputRef.current?.focus();
        codeInputRef.current?.select();
      } catch {
        // ignore
      }
      setManualCopyHint(true);
    }
  }

  function handleDownloadTxt() {
    if (!issued) return;
    downloadingRef.current = true;
    try {
      const text = `MC: MadCompany — данные для входа

Ник:          ${issued.user.displayName}
Юзернейм:     @${issued.user.username}
Код аккаунта: ${issued.code}

Сохраните этот файл. Повторно получить код невозможно.`;
      const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `mc-${issued.user.username}.txt`;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      window.setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        downloadingRef.current = false;
      }, 400);
      setDownloaded(true);
    } catch {
      downloadingRef.current = false;
    }
  }

  useEffect(() => {
    if (!issued) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (downloadingRef.current) return;
      e.preventDefault();
      e.returnValue =
        "Сохраните ваш код аккаунта — после обновления увидеть его снова будет нельзя!";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [issued]);

  useEffect(() => {
    let active = true;
    try {
      const deviceId = getDeviceId();
      apiFetch(`/api/auth/status?deviceId=${encodeURIComponent(deviceId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (active && d) setDeviceAccountCount(Number(d.deviceAccountCount ?? 0));
        })
        .catch(() => {});
    } catch {
      // ignore
    }
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen h-screen w-full mc-theme-obsidian text-[#F2F4F7] flex items-center justify-center p-4 sm:p-6 relative overflow-y-auto">
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(ellipse 65% 45% at 50% 12%, rgba(200,255,0,0.12) 0%, transparent 60%), radial-gradient(circle at 82% 88%, rgba(139,124,255,0.1) 0%, transparent 50%), radial-gradient(circle at 18% 82%, rgba(34,229,139,0.07) 0%, transparent 45%)",
        }}
      />

      <div className="w-full max-w-[430px] relative z-10 mc-animate-in my-auto">
        <div className="flex flex-col items-center text-center mb-7">
          <McLogo size={48} />
          <h1 className="mc-font-display text-xl sm:text-2xl font-semibold tracking-tight text-white mt-3.5">
            MC: MadCompany
          </h1>
          <p className="text-xs text-white/45 mt-1">Переписки, каналы и звонки</p>
        </div>

        {issued ? (
          <div className="rounded-3xl bg-[#11151C] border border-[#C8FF00]/40 p-6 sm:p-7 shadow-[0_24px_80px_rgba(0,0,0,0.65)] relative overflow-hidden mc-animate-in">
            <div
              className="absolute inset-x-0 top-0 h-1"
              style={{
                background:
                  "linear-gradient(90deg, transparent, #C8FF00, #22E58B, transparent)",
              }}
            />
            <div className="flex items-center justify-between gap-2 mb-4">
              <span className="text-xs font-mono text-white/65 truncate">
                {issued.user.displayName} · @{issued.user.username}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FF4D5E]/15 border border-[#FF4D5E]/35 text-[#FF8591] text-[10px] font-semibold uppercase tracking-wide shrink-0">
                <ShieldAlert className="w-3 h-3" />
                Показ 1 раз
              </span>
            </div>

            <h2 className="mc-font-display text-lg font-semibold text-white">
              Ваш код аккаунта
            </h2>
            <p className="text-xs text-white/60 mt-1.5 leading-relaxed">
              Скопируйте и сохраните этот код. При обновлении приложения он
              понадобится вместе с{" "}
              <span className="font-mono text-white">@{issued.user.username}</span>,
              чтобы вернуть аккаунт.{" "}
              <strong className="text-white">Больше получить его нельзя.</strong>
            </p>

            <div className="mt-5 p-3.5 rounded-2xl bg-[#080A0D] border border-[#C8FF00]/45">
              <input
                ref={codeInputRef}
                type="text"
                readOnly
                value={issued.code}
                data-testid="issued-account-code"
                onFocus={(e) => e.currentTarget.select()}
                onClick={(e) => e.currentTarget.select()}
                aria-label="Код аккаунта"
                className="w-full bg-transparent text-center font-mono text-xl sm:text-2xl font-bold tracking-[0.12em] text-[#C8FF00] outline-none select-all tabular-nums"
              />
            </div>

            {manualCopyHint && (
              <p className="mt-2 text-center text-[11px] text-[#C8FF00]">
                Код выделен — нажмите ⌘C / Ctrl+C, чтобы скопировать
              </p>
            )}

            <div className="flex items-center gap-2.5 mt-4">
              <button
                type="button"
                onClick={() => void handleCopyCode()}
                className={`flex-1 py-3 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer border ${
                  copied
                    ? "bg-[#22E58B]/15 border-[#22E58B]/50 text-[#22E58B]"
                    : "bg-[#1A202C] hover:bg-[#232B3A] border-white/12 text-white"
                }`}
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4" />
                    Код скопирован
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    Скопировать код
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownloadTxt}
                title="Скачать .txt файл с кодом"
                className={`py-3 px-3.5 rounded-xl text-sm font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer border ${
                  downloaded
                    ? "bg-[#C8FF00]/15 border-[#C8FF00]/45 text-[#C8FF00]"
                    : "bg-[#151A24] hover:bg-[#1E2533] border-white/10 text-white/75"
                }`}
              >
                <Download className="w-4 h-4" />
                <span className="text-xs">.txt</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                const payload = issued;
                setSessionToken(payload.sessionToken);
                setIssued(null);
                onAuthComplete({
                  user: payload.user,
                  sessionToken: payload.sessionToken,
                  inviteCodeMeta: payload.inviteCodeMeta,
                });
              }}
              className={`mt-4 w-full py-3.5 px-5 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer ${
                copied || downloaded
                  ? "bg-[#C8FF00] hover:bg-[#D8FF42] text-[#0A0C0F] shadow-[0_8px_28px_rgba(200,255,0,0.28)]"
                  : "bg-[#C8FF00]/90 hover:bg-[#C8FF00] text-[#0A0C0F]"
              }`}
            >
              {copied || downloaded
                ? "Перейти в мессенджер"
                : "Я сохранил(а) код — перейти в мессенджер"}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <>
            {notice && (
              <div className="mb-4 p-3 rounded-2xl bg-[#C8FF00]/10 border border-[#C8FF00]/30 text-xs text-[#E8FF8A] text-center">
                {notice}
              </div>
            )}

            <div className="grid grid-cols-2 p-1 rounded-2xl bg-[#11151C] border border-white/[0.08] mb-4">
              <button
                type="button"
                onClick={() => {
                  setTab("register");
                  setError(null);
                }}
                className={`py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                  tab === "register"
                    ? "bg-[#C8FF00] text-[#0A0C0F] shadow-[0_4px_18px_rgba(200,255,0,0.22)]"
                    : "text-white/55 hover:text-white"
                }`}
              >
                Регистрация
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab("login");
                  setError(null);
                }}
                className={`py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                  tab === "login"
                    ? "bg-[#1F2633] text-white ring-1 ring-white/12"
                    : "text-white/55 hover:text-white"
                }`}
              >
                Вход
              </button>
            </div>

            <div className="rounded-3xl mc-glass border border-white/[0.11] p-6 sm:p-7">
              {tab === "register" ? (
                <form onSubmit={handleRegister} className="space-y-4">
                  <div>
                    <label
                      htmlFor="reg-nick"
                      className="block text-xs font-medium text-white/75 mb-1.5"
                    >
                      Ник
                    </label>
                    <input
                      id="reg-nick"
                      type="text"
                      required
                      autoFocus
                      minLength={2}
                      maxLength={60}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Ваше имя"
                      className="w-full px-4 py-3.5 rounded-xl bg-[#171C25] border border-white/[0.09] focus:border-[#C8FF00]/75 focus:ring-2 focus:ring-[#C8FF00]/15 text-sm text-white placeholder:text-white/30 outline-none transition-all"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="reg-username"
                      className="block text-xs font-medium text-white/75 mb-1.5"
                    >
                      Юзернейм
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#C8FF00] text-sm font-mono select-none">
                        @
                      </span>
                      <input
                        id="reg-username"
                        type="text"
                        required
                        minLength={3}
                        maxLength={28}
                        value={username}
                        onChange={(e) =>
                          setUsername(sanitizeUsername(e.target.value, true))
                        }
                        placeholder="username"
                        spellCheck={false}
                        autoComplete="username"
                        className="w-full pl-8 pr-4 py-3.5 rounded-xl bg-[#171C25] border border-white/[0.09] focus:border-[#C8FF00]/75 focus:ring-2 focus:ring-[#C8FF00]/15 text-sm font-mono text-white placeholder:text-white/30 outline-none transition-all"
                      />
                    </div>
                    <p
                      className={`text-[11px] mt-1.5 ${
                        invalidUsernameHint ? "text-[#C8FF00]" : "text-white/35"
                      }`}
                    >
                      Латиница (a–z), цифры и _ (от 3 символов)
                    </p>
                  </div>

                  <div
                    className={`rounded-xl px-3.5 py-2.5 text-xs border ${
                      deviceAccountCount !== null && deviceAccountCount >= 2
                        ? "bg-[#FF4D5E]/10 border-[#FF4D5E]/25 text-[#FF9AA4]"
                        : "bg-[#C8FF00]/[0.05] border-[#C8FF00]/20 text-white/60"
                    }`}
                  >
                    На этом устройстве: {deviceAccountCount ?? "…"} / 2 аккаунта.
                    {deviceAccountCount !== null && deviceAccountCount >= 2 && (
                      <button
                        type="button"
                        onClick={() => {
                          setTab("login");
                          setError(null);
                        }}
                        className="ml-1.5 font-semibold text-[#C8FF00] hover:underline cursor-pointer"
                      >
                        Войти по коду →
                      </button>
                    )}
                  </div>

                  {error && (
                    <div className="flex items-start gap-2 p-3 rounded-xl bg-[#FF4D5E]/12 border border-[#FF4D5E]/35 text-[#FF8591] text-xs">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#FF4D5E]" />
                      <span>{error}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={
                      loading ||
                      (deviceAccountCount !== null && deviceAccountCount >= 2)
                    }
                    className="w-full py-3.5 px-5 rounded-xl bg-[#C8FF00] hover:bg-[#D8FF42] active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed text-[#0A0C0F] font-semibold text-sm flex items-center justify-center gap-2 shadow-[0_8px_28px_rgba(200,255,0,0.22)] transition-all cursor-pointer"
                  >
                    {loading ? (
                      <>
                        <span className="w-4 h-4 border-2 border-[#0A0C0F]/30 border-t-[#0A0C0F] rounded-full animate-spin" />
                        Создание...
                      </>
                    ) : deviceAccountCount !== null && deviceAccountCount >= 2 ? (
                      <>Лимит 2 аккаунта исчерпан</>
                    ) : (
                      <>
                        Далее
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label
                      htmlFor="login-username"
                      className="block text-xs font-medium text-white/75 mb-1.5"
                    >
                      Юзернейм
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#C8FF00] text-sm font-mono select-none">
                        @
                      </span>
                      <input
                        id="login-username"
                        type="text"
                        required
                        autoFocus={!initialLoginUsername}
                        minLength={3}
                        maxLength={28}
                        value={loginUsername}
                        onChange={(e) =>
                          setLoginUsername(sanitizeUsername(e.target.value))
                        }
                        placeholder="username"
                        spellCheck={false}
                        autoComplete="username"
                        className="w-full pl-8 pr-4 py-3.5 rounded-xl bg-[#171C25] border border-white/[0.09] focus:border-[#C8FF00]/75 focus:ring-2 focus:ring-[#C8FF00]/15 text-sm font-mono text-white placeholder:text-white/30 outline-none transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="login-code"
                      className="block text-xs font-medium text-white/75 mb-1.5"
                    >
                      Код аккаунта
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-[#C8FF00] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-code"
                        type="text"
                        required
                        autoFocus={Boolean(initialLoginUsername)}
                        value={loginCode}
                        onChange={(e) =>
                          setLoginCode(formatAccountCodeInput(e.target.value))
                        }
                        placeholder="MC-XXXX-XXXX-XXXX"
                        maxLength={17}
                        autoComplete="off"
                        spellCheck={false}
                        className="w-full pl-10 pr-4 py-3.5 rounded-xl bg-[#0A0C0F] border border-[#C8FF00]/35 focus:border-[#C8FF00] focus:ring-2 focus:ring-[#C8FF00]/20 text-sm font-mono tracking-[0.12em] text-[#C8FF00] placeholder:text-white/25 outline-none transition-all uppercase"
                      />
                    </div>
                  </div>

                  {error && (
                    <div className="flex items-start gap-2 p-3 rounded-xl bg-[#FF4D5E]/12 border border-[#FF4D5E]/35 text-[#FF8591] text-xs">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#FF4D5E]" />
                      <span>{error}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3.5 px-5 rounded-xl bg-[#C8FF00] hover:bg-[#D8FF42] active:scale-[0.99] disabled:opacity-50 text-[#0A0C0F] font-semibold text-sm flex items-center justify-center gap-2 shadow-[0_8px_28px_rgba(200,255,0,0.22)] transition-all cursor-pointer"
                  >
                    {loading ? (
                      <>
                        <span className="w-4 h-4 border-2 border-[#0A0C0F]/30 border-t-[#0A0C0F] rounded-full animate-spin" />
                        Вход...
                      </>
                    ) : (
                      <>
                        Войти
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>

                  <p className="text-center text-[11px] text-white/40 pt-1">
                    Потеряли код?{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setTab("register");
                        setError(null);
                      }}
                      className="text-[#C8FF00] hover:underline cursor-pointer"
                    >
                      Создать новый аккаунт
                    </button>
                  </p>
                </form>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
