"use client";
import RecruitmentPath from "@/components/brand/recruitment-path";

import Link from "next/link";
import Mascot from "@/components/brand/mascot";
import { useState } from "react";
export default function AuthForm({ mode }: { mode: "register" | "login" }) {
  const [role, setRole] = useState("student");
  const [show, setShow] = useState(false);
  const [inviteShow, setInviteShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const register = mode === "register";
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    const f = new FormData(event.currentTarget);
    const password = String(f.get("password"));
    if (register && password !== f.get("confirmPassword")) {
      setError("两次输入的密码不一致。");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: f.get("name"),
          email: f.get("email"),
          password,
          confirmPassword: f.get("confirmPassword"),
          role,
          inviteCode: role === "admin" ? f.get("inviteCode") : "",
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error || "操作失败，请稍后重试。");
        setBusy(false);
        return;
      }
      window.location.assign(
        result.redirect === "/admin" ? "/admin" : "/student",
      );
    } catch {
      setError("网络连接暂时不可用，请稍后重试。");
      setBusy(false);
    }
  }
  return (
    <div className="auth-page">
      <header className="auth-header">
        <Link href="/" className="brand">
          <span>家+</span>
          <div>
            <b>津彩 · 家+团队</b>
            <small>一起，把想法变成可能。</small>
          </div>
        </Link>
        <div className="inline"><span className="auth-header-note">每一种潜力，都值得被看见。</span><Link className="btn" href={register ? "/login" : "/register"}>{register ? "已有账号 · 登录" : "加入我们 ↗"}</Link></div>
      </header>
      <main className="auth-main">
      <section className="auth-brand">
        <Mascot kind="flower" className="auth-mascot left" />
        <Mascot kind="blob" className="auth-mascot right" />
        <p className="eyebrow">A PLACE TO START, TOGETHER</p>
        <h1>
          从一个想法，
          <br />
          到一群同行的人。
        </h1>
        <p>
          带着你的好奇与热爱，
          <br />
          在真实的项目里，一起探索、尝试、成长。
        </p>
        <div className="inline auth-directions">
          <span className="badge orange">ETSY · 创意出海</span>
          <span className="badge blue">Amazon · 跨境探索</span>
          <span className="badge purple">AIGC · 灵感实践</span>
        </div>
      </section>
      <section className="auth-card panel pad">
        <h2>{register ? "报名津彩与家+" : "欢迎回来"}</h2>
        <RecruitmentPath compact />
        <p className="muted">
          {register
            ? "建立账号，开启属于你的下一段经历。"
            : "登录后，继续你的社团旅程。"}
        </p>
        {register && (
          <div className="auth-segment" aria-label="注册身份">
            {[
              ["student", "我是学生"],
              ["admin", "我是管理员"],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={role === value}
                disabled={busy}
                className={role === value ? "active" : ""}
                onClick={() => {
                  setRole(value);
                  setError("");
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <form onSubmit={submit} className="stack spaced">
          <fieldset disabled={busy} className="stack auth-fields">
            {register && (
              <label>
                姓名
                <input
                  name="name"
                  autoComplete="name"
                  required
                  maxLength={60}
                  placeholder="你的姓名"
                />
              </label>
            )}
            <label>
              邮箱
              <input
                name="email"
                type="email"
                autoComplete="email"
                maxLength={254}
                required
                placeholder="you@example.com"
              />
            </label>
            <label>
              密码
              <div className="password-field">
                <input
                  name="password"
                  type={show ? "text" : "password"}
                  required
                  minLength={10}
                  maxLength={128}
                  autoComplete={register ? "new-password" : "current-password"}
                  placeholder="至少 10 个字符"
                />
                <button
                  type="button"
                  aria-label={show ? "隐藏密码" : "显示密码"}
                  onClick={() => setShow(!show)}
                >
                  {show ? "隐藏" : "显示"}
                </button>
              </div>
            </label>
            {register && (
              <label>
                确认密码
                <input
                  name="confirmPassword"
                  type={show ? "text" : "password"}
                  required
                  minLength={10}
                  maxLength={128}
                  autoComplete="new-password"
                  placeholder="再次输入密码"
                />
              </label>
            )}
            {register && role === "admin" && (
              <label>
                管理员邀请码
                <div className="password-field">
                  <input
                    name="inviteCode"
                    type={inviteShow ? "text" : "password"}
                    autoComplete="off"
                    required
                    maxLength={256}
                    placeholder="向社团负责人获取邀请码"
                  />
                  <button
                    type="button"
                    aria-label={inviteShow ? "隐藏邀请码" : "显示邀请码"}
                    onClick={() => setInviteShow(!inviteShow)}
                  >
                    {inviteShow ? "隐藏" : "显示"}
                  </button>
                </div>
                <small>仅用于管理员注册，由服务器验证。</small>
              </label>
            )}
            <button className="btn primary">
              {busy ? "正在处理…" : register ? "创建账号" : "登录"}
            </button>
          </fieldset>
          {error && (
            <p className="alert-text" role="alert">
              {error}
            </p>
          )}
        </form>
        <p className="auth-switch">
          {register ? "已有账号？" : "还没有账号？"}{" "}
          <Link href={register ? "/login" : "/register"}>
            {register ? "去登录" : "创建账号"} →
          </Link>
        </p>
        <p className="field-note">
          报名、进度与任务，在你的账号中持续记录。
        </p>
      </section>
      </main>
      <footer className="auth-footer"><span>津彩 · 家+团队 · 一起，把想法变成可能。</span><span>CREATE. EXPLORE. GROW.</span></footer>
    </div>
  );
}
